import os
from pathlib import Path

from dotenv import load_dotenv
from flask import Flask, abort, flash, redirect, render_template, request, url_for
from flask_login import (LoginManager, current_user, login_required,
                         login_user, logout_user)
from flask_migrate import Migrate
from flask_wtf import CSRFProtect
from werkzeug.security import check_password_hash, generate_password_hash

from models import Expense, Group, Split, User, db
from splits import min_transfers, split_paise, to_paise

load_dotenv(Path(__file__).with_name(".env"))
app = Flask(__name__)
app.config["SECRET_KEY"] = os.environ["SECRET_KEY"]
app.config["SQLALCHEMY_DATABASE_URI"] = os.environ.get("DATABASE_URL", "sqlite:///expense.db")

db.init_app(app)
Migrate(app, db)
CSRFProtect(app)
login_manager = LoginManager(app)
login_manager.login_view = "login"

@login_manager.user_loader
def load_user(user_id):
    return db.session.get(User, int(user_id))

@app.template_filter("rupees")
def rupees(paise):
    sign = "-" if paise < 0 else ""
    return f"{sign}₹{abs(paise) / 100:.2f}"

# ---------- Accounts ----------

def find_user(email):
    return db.session.scalar(db.select(User).filter_by(email=email.strip().lower()))

@app.route("/signup", methods=["GET", "POST"])
def signup():
    if request.method == "POST":
        email = request.form["email"].strip().lower()
        if find_user(email):
            flash("That email is already registered.")
        else:
            db.session.add(User(
                name=request.form["name"].strip(),
                email=email,
                password_hash=generate_password_hash(request.form["password"]),
            ))
            db.session.commit()
            return redirect(url_for("login"))
    return render_template("auth.html", signup=True)

@app.route("/login", methods=["GET", "POST"])
def login():
    if request.method == "POST":
        user = find_user(request.form["email"])
        if user and check_password_hash(user.password_hash, request.form["password"]):
            login_user(user)
            return redirect(url_for("home"))
        flash("Wrong email or password.")
    return render_template("auth.html", signup=False)

@app.post("/logout")
@login_required
def logout():
    logout_user()
    return redirect(url_for("login"))

# ---------- Groups ----------

def get_group(group_id):
    """Fetch a group, but only for one of its members."""
    group = db.get_or_404(Group, group_id)
    if current_user not in group.members:
        abort(403)
    return group

@app.route("/", methods=["GET", "POST"])
@login_required
def home():
    if request.method == "POST":
        db.session.add(Group(name=request.form["name"].strip(),
                             members=[current_user]))
        db.session.commit()
        return redirect(url_for("home"))
    return render_template("groups.html")

def get_balances(group):
    """Positive: the person is owed money. Negative: they owe."""
    balances = {m.id: 0 for m in sorted(group.members, key=lambda m: m.id)}
    for expense in group.expenses:
        balances[expense.paid_by_id] += expense.amount_paise
        for split in expense.splits:
            balances[split.user_id] -= split.share_paise
    return balances

@app.get("/groups/<int:group_id>")
@login_required
def group_page(group_id):
    group = get_group(group_id)
    balances = get_balances(group)
    return render_template(
        "group.html", group=group, balances=balances,
        transfers=min_transfers(balances),
        names={m.id: m.name for m in group.members},
    )

@app.post("/groups/<int:group_id>/members")
@login_required
def add_member(group_id):
    group = get_group(group_id)
    user = find_user(request.form["email"])
    if user is None:
        flash("That person needs to sign up first.")
    elif user not in group.members:
        group.members.append(user)
        db.session.commit()
    return redirect(url_for("group_page", group_id=group.id))

# ---------- Expenses ----------

def save_expense(expense, group):
    """Fill an expense from the form. Returns False if the input is wrong."""
    form = request.form
    members = {m.id for m in group.members}
    try:
        paid_by = int(form["paid_by"])
        chosen = [int(u) for u in form.getlist("split_with")]
        if paid_by not in members or not set(chosen) <= members:
            raise ValueError("Choose people from this group")
        total = to_paise(form["amount"])
        values = {u: form.get(f"value_{u}") or "0" for u in chosen}
        shares = split_paise(total, form["mode"], values)
    except (ValueError, ArithmeticError) as error:
        flash(str(error) if isinstance(error, ValueError) else "Check the numbers.")
        return False

    expense.description = form["description"].strip()
    expense.paid_by_id = paid_by
    expense.amount_paise = total
    expense.splits.clear()
    db.session.flush()  # remove the old splits before adding new ones
    expense.splits.extend(Split(user_id=u, share_paise=s) for u, s in shares.items())
    return True

@app.post("/groups/<int:group_id>/expenses")
@login_required
def add_expense(group_id):
    group = get_group(group_id)
    expense = Expense(group_id=group.id)
    with db.session.no_autoflush:
        if save_expense(expense, group):
            db.session.add(expense)
            db.session.commit()
    return redirect(url_for("group_page", group_id=group.id))

def get_expense(group, expense_id):
    expense = db.get_or_404(Expense, expense_id)
    if expense.group_id != group.id:
        abort(404)
    return expense

@app.route("/groups/<int:group_id>/expenses/<int:expense_id>/edit", methods=["GET", "POST"])
@login_required
def edit_expense(group_id, expense_id):
    group = get_group(group_id)
    expense = get_expense(group, expense_id)
    if expense.is_settlement:
        abort(404)
    if request.method == "POST" and save_expense(expense, group):
        db.session.commit()
        return redirect(url_for("group_page", group_id=group.id))
    return render_template("edit.html", group=group, expense=expense)

@app.post("/groups/<int:group_id>/expenses/<int:expense_id>/delete")
@login_required
def delete_expense(group_id, expense_id):
    group = get_group(group_id)
    db.session.delete(get_expense(group, expense_id))
    db.session.commit()
    return redirect(url_for("group_page", group_id=group.id))

@app.post("/groups/<int:group_id>/settle")
@login_required
def settle(group_id):
    group = get_group(group_id)
    payer, receiver, amount = (int(request.form[k]) for k in ("payer", "receiver", "amount"))
    # Only accept a payment that is still suggested (stops double clicks).
    if (payer, receiver, amount) in min_transfers(get_balances(group)):
        db.session.add(Expense(
            group_id=group.id, paid_by_id=payer, description="Settlement",
            amount_paise=amount, is_settlement=True,
            splits=[Split(user_id=receiver, share_paise=amount)],
        ))
        db.session.commit()
    return redirect(url_for("group_page", group_id=group.id))

if __name__ == "__main__":
    app.run(debug=True)