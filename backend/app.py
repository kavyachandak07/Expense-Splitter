import sqlite3
from flask import Flask, jsonify, request
from flask_cors import CORS
from werkzeug.security import generate_password_hash, check_password_hash

from database import get_db_connection, init_db

app = Flask(__name__)
CORS(app)

# Ensure tables exist whenever the Flask server starts
init_db()


@app.route("/api/health")
def health_check():
    return jsonify({
        "status": "ok",
        "message": "Expense Splitter backend is running!"
    })


@app.route("/api/signup", methods=["POST"])
def signup():
    data = request.get_json() or {}

    name = data.get("name", "").strip()
    email = data.get("email", "").strip().lower()
    password = data.get("password", "")

    if not name or not email or not password:
        return jsonify({"error": "Name, email, and password are required"}), 400

    password_hash = generate_password_hash(password)

    conn = get_db_connection()
    try:
        cursor = conn.execute(
            "INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)",
            (name, email, password_hash)
        )
        conn.commit()
        user_id = cursor.lastrowid
    except sqlite3.IntegrityError:
        return jsonify({"error": "An account with this email already exists"}), 409
    finally:
        conn.close()

    return jsonify({
        "message": "User created successfully",
        "user": {
            "id": user_id,
            "name": name,
            "email": email
        }
    }), 201

@app.route("/api/login", methods=["POST"])
def login():
    data = request.get_json() or {}

    email = data.get("email", "").strip().lower()
    password = data.get("password", "")

    if not email or not password:
        return jsonify({"error": "Email and password are required"}), 400

    conn = get_db_connection()
    try:
        user = conn.execute(
            "SELECT id, name, email, password_hash FROM users WHERE email = ?",
            (email,)
        ).fetchone()
    finally:
        conn.close()

    if user is None or not check_password_hash(user["password_hash"], password):
        return jsonify({"error": "Invalid email or password"}), 401

    return jsonify({
        "message": "Login successful",
        "user": {
            "id": user["id"],
            "name": user["name"],
            "email": user["email"]
        }
    }), 200



@app.route("/api/groups", methods=["POST"])
def create_group():
    data = request.get_json() or {}

    name = data.get("name", "").strip()
    created_by = data.get("created_by")

    if not name or not created_by:
        return jsonify({"error": "Group name and created_by user ID are required"}), 400

    conn = get_db_connection()
    try:
        # 1. Create the group
        cursor = conn.execute(
            "INSERT INTO groups (name, created_by) VALUES (?, ?)",
            (name, created_by)
        )
        group_id = cursor.lastrowid

        # 2. Automatically add the creator as the first member of the group
        conn.execute(
            "INSERT INTO group_members (group_id, user_id) VALUES (?, ?)",
            (group_id, created_by)
        )
        conn.commit()
    except sqlite3.IntegrityError:
        return jsonify({"error": "Invalid user ID"}), 400
    finally:
        conn.close()

    return jsonify({
        "message": "Group created successfully",
        "group": {
            "id": group_id,
            "name": name,
            "created_by": created_by
        }
    }), 201


@app.route("/api/groups", methods=["GET"])
def get_groups():
    user_id = request.args.get("user_id")

    if not user_id:
        return jsonify({"error": "user_id query parameter is required"}), 400

    conn = get_db_connection()
    try:
        rows = conn.execute(
            """
            SELECT g.id, g.name, g.created_by, g.created_at
            FROM groups g
            JOIN group_members gm ON g.id = gm.group_id
            WHERE gm.user_id = ?
            ORDER BY g.created_at DESC
            """,
            (user_id,)
        ).fetchall()
    finally:
        conn.close()

    groups = [dict(row) for row in rows]
    return jsonify({"groups": groups}), 200


@app.route("/api/groups/<int:group_id>/members", methods=["POST"])
def add_group_member(group_id):
    data = request.get_json() or {}
    email = data.get("email", "").strip().lower()

    if not email:
        return jsonify({"error": "Email is required"}), 400

    conn = get_db_connection()
    try:
        # 1. Check that the group exists
        group = conn.execute(
            "SELECT id FROM groups WHERE id = ?",
            (group_id,)
        ).fetchone()
        if group is None:
            return jsonify({"error": "Group not found"}), 404

        # 2. Find the user by email
        user = conn.execute(
            "SELECT id, name, email FROM users WHERE email = ?",
            (email,)
        ).fetchone()
        if user is None:
            return jsonify({"error": "No account found with this email"}), 404

        # 3. Add the user to the group
        conn.execute(
            "INSERT INTO group_members (group_id, user_id) VALUES (?, ?)",
            (group_id, user["id"])
        )
        conn.commit()
    except sqlite3.IntegrityError:
        return jsonify({"error": "User is already a member of this group"}), 409
    finally:
        conn.close()

    return jsonify({
        "message": "Member added successfully",
        "member": {
            "id": user["id"],
            "name": user["name"],
            "email": user["email"]
        }
    }), 201


@app.route("/api/groups/<int:group_id>/members", methods=["GET"])
def get_group_members(group_id):
    conn = get_db_connection()
    try:
        rows = conn.execute(
            """
            SELECT u.id, u.name, u.email
            FROM users u
            JOIN group_members gm ON u.id = gm.user_id
            WHERE gm.group_id = ?
            ORDER BY u.name ASC
            """,
            (group_id,)
        ).fetchall()
    finally:
        conn.close()

    members = [dict(row) for row in rows]
    return jsonify({"members": members}), 200

def calculate_splits(amount_paise, split_type, data, member_ids):
    """Validate and compute (user_id, share_paise) pairs that sum exactly to amount_paise."""
    if split_type == "equal":
        participants = data.get("participants", [])
        if not isinstance(participants, list) or len(participants) == 0:
            return None, "Equal split requires a non-empty list of participants"
        if len(set(participants)) != len(participants):
            return None, "Duplicate participants are not allowed"
        if not all(uid in member_ids for uid in participants):
            return None, "All participants must be members of the group"

        base = amount_paise // len(participants)
        remainder = amount_paise % len(participants)
        splits = [
            (uid, base + (1 if i < remainder else 0))
            for i, uid in enumerate(participants)
        ]
        return splits, None

    raw_splits = data.get("splits", [])
    if not isinstance(raw_splits, list) or len(raw_splits) == 0:
        return None, f"{split_type} split requires a non-empty 'splits' list"

    seen_users = set()
    if split_type == "exact":
        splits = []
        total = 0
        for item in raw_splits:
            uid = item.get("user_id")
            share = item.get("amount_paise")
            if uid not in member_ids or uid in seen_users:
                return None, "Each split must reference a unique group member"
            if not isinstance(share, int) or isinstance(share, bool) or share < 0:
                return None, "Each exact split amount_paise must be a non-negative integer"
            seen_users.add(uid)
            splits.append((uid, share))
            total += share

        if total != amount_paise:
            return None, f"Exact splits sum to {total} paise, but total expense is {amount_paise} paise"
        return splits, None

    if split_type == "percentage":
        percentages = []
        total_pct = 0.0
        for item in raw_splits:
            uid = item.get("user_id")
            pct = item.get("percentage")
            if uid not in member_ids or uid in seen_users:
                return None, "Each split must reference a unique group member"
            if not isinstance(pct, (int, float)) or isinstance(pct, bool) or pct < 0:
                return None, "Each percentage must be a non-negative number"
            seen_users.add(uid)
            percentages.append((uid, pct))
            total_pct += pct

        if abs(total_pct - 100) > 1e-6:
            return None, f"Percentages must add up to 100 (got {total_pct})"

        splits = []
        allocated = 0
        for i, (uid, pct) in enumerate(percentages):
            if i == len(percentages) - 1:
                share = amount_paise - allocated
            else:
                share = round(amount_paise * pct / 100)
                allocated += share
            splits.append((uid, share))
        return splits, None

    return None, "split_type must be 'equal', 'exact', or 'percentage'"


@app.route("/api/groups/<int:group_id>/expenses", methods=["POST"])
def add_expense(group_id):
    data = request.get_json() or {}

    description = data.get("description", "").strip()
    amount_paise = data.get("amount_paise")
    paid_by = data.get("paid_by")
    split_type = data.get("split_type", "").strip().lower()

    if not description:
        return jsonify({"error": "Description is required"}), 400
    if not isinstance(amount_paise, int) or isinstance(amount_paise, bool) or amount_paise <= 0:
        return jsonify({"error": "amount_paise must be a positive integer"}), 400

    conn = get_db_connection()
    try:
        # Fetch all valid member IDs for this group
        member_rows = conn.execute(
            "SELECT user_id FROM group_members WHERE group_id = ?",
            (group_id,)
        ).fetchall()
        member_ids = {row["user_id"] for row in member_rows}

        if not member_ids:
            return jsonify({"error": "Group not found or has no members"}), 404
        if paid_by not in member_ids:
            return jsonify({"error": "Payer must be a member of the group"}), 400

        splits, error = calculate_splits(amount_paise, split_type, data, member_ids)
        if error:
            return jsonify({"error": error}), 400

        # 1. Insert the expense
        cursor = conn.execute(
            """
            INSERT INTO expenses (group_id, paid_by, description, amount_paise, split_type)
            VALUES (?, ?, ?, ?, ?)
            """,
            (group_id, paid_by, description, amount_paise, split_type)
        )
        expense_id = cursor.lastrowid

        # 2. Insert each member's share into expense_splits
        for uid, share_paise in splits:
            conn.execute(
                """
                INSERT INTO expense_splits (expense_id, user_id, amount_paise)
                VALUES (?, ?, ?)
                """,
                (expense_id, uid, share_paise)
            )
        conn.commit()
    finally:
        conn.close()

    return jsonify({
        "message": "Expense added successfully",
        "expense": {
            "id": expense_id,
            "group_id": group_id,
            "paid_by": paid_by,
            "description": description,
            "amount_paise": amount_paise,
            "split_type": split_type,
            "splits": [{"user_id": uid, "amount_paise": share} for uid, share in splits]
        }
    }), 201


@app.route("/api/groups/<int:group_id>/expenses", methods=["GET"])
def get_expenses(group_id):
    conn = get_db_connection()
    try:
        expense_rows = conn.execute(
            """
            SELECT e.id, e.group_id, e.paid_by, u.name AS paid_by_name,
                   e.description, e.amount_paise, e.split_type, e.created_at
            FROM expenses e
            JOIN users u ON e.paid_by = u.id
            WHERE e.group_id = ?
            ORDER BY e.created_at DESC, e.id DESC
            """,
            (group_id,)
        ).fetchall()

        expenses = []
        for row in expense_rows:
            split_rows = conn.execute(
                """
                SELECT es.user_id, u.name AS user_name, es.amount_paise
                FROM expense_splits es
                JOIN users u ON es.user_id = u.id
                WHERE es.expense_id = ?
                ORDER BY u.name ASC
                """,
                (row["id"],)
            ).fetchall()

            expense = dict(row)
            expense["splits"] = [dict(s) for s in split_rows]
            expenses.append(expense)
    finally:
        conn.close()

    return jsonify({"expenses": expenses}), 200

def simplify_debts(balances):
    """Compute minimum transfers needed to settle all non-zero net balances."""
    debtors = [
        {"user_id": b["user_id"], "name": b["name"], "amount": -b["net_paise"]}
        for b in balances if b["net_paise"] < 0
    ]
    creditors = [
        {"user_id": b["user_id"], "name": b["name"], "amount": b["net_paise"]}
        for b in balances if b["net_paise"] > 0
    ]

    debtors.sort(key=lambda x: x["amount"], reverse=True)
    creditors.sort(key=lambda x: x["amount"], reverse=True)

    suggestions = []
    i, j = 0, 0
    while i < len(debtors) and j < len(creditors):
        debtor = debtors[i]
        creditor = creditors[j]
        transfer = min(debtor["amount"], creditor["amount"])

        suggestions.append({
            "from_user_id": debtor["user_id"],
            "from_name": debtor["name"],
            "to_user_id": creditor["user_id"],
            "to_name": creditor["name"],
            "amount_paise": transfer
        })

        debtor["amount"] -= transfer
        creditor["amount"] -= transfer

        if debtor["amount"] == 0:
            i += 1
        if creditor["amount"] == 0:
            j += 1

    return suggestions


@app.route("/api/groups/<int:group_id>/balances", methods=["GET"])
def get_group_balances(group_id):
    conn = get_db_connection()
    try:
        members = conn.execute(
            """
            SELECT u.id, u.name, u.email
            FROM users u
            JOIN group_members gm ON u.id = gm.user_id
            WHERE gm.group_id = ?
            ORDER BY u.name ASC
            """,
            (group_id,)
        ).fetchall()

        if not members:
            return jsonify({"error": "Group not found or has no members"}), 404

        paid_rows = conn.execute(
            """
            SELECT paid_by, SUM(amount_paise) AS total_paid
            FROM expenses
            WHERE group_id = ?
            GROUP BY paid_by
            """,
            (group_id,)
        ).fetchall()

        owed_rows = conn.execute(
            """
            SELECT es.user_id, SUM(es.amount_paise) AS total_owed
            FROM expense_splits es
            JOIN expenses e ON es.expense_id = e.id
            WHERE e.group_id = ?
            GROUP BY es.user_id
            """,
            (group_id,)
        ).fetchall()

        settled_paid_rows = conn.execute(
            """
            SELECT payer_id, SUM(amount_paise) AS total_settled_paid
            FROM settlements
            WHERE group_id = ?
            GROUP BY payer_id
            """,
            (group_id,)
        ).fetchall()

        settled_received_rows = conn.execute(
            """
            SELECT payee_id, SUM(amount_paise) AS total_settled_received
            FROM settlements
            WHERE group_id = ?
            GROUP BY payee_id
            """,
            (group_id,)
        ).fetchall()
    finally:
        conn.close()

    paid_map = {row["paid_by"]: row["total_paid"] for row in paid_rows}
    owed_map = {row["user_id"]: row["total_owed"] for row in owed_rows}
    settled_paid_map = {row["payer_id"]: row["total_settled_paid"] for row in settled_paid_rows}
    settled_received_map = {row["payee_id"]: row["total_settled_received"] for row in settled_received_rows}

    balances = []
    for m in members:
        paid_paise = paid_map.get(m["id"], 0)
        owed_paise = owed_map.get(m["id"], 0)
        settled_paid = settled_paid_map.get(m["id"], 0)
        settled_received = settled_received_map.get(m["id"], 0)
        net_paise = (paid_paise - owed_paise) + settled_paid - settled_received
        balances.append({
            "user_id": m["id"],
            "name": m["name"],
            "email": m["email"],
            "paid_paise": paid_paise,
            "owed_paise": owed_paise,
            "settled_paid_paise": settled_paid,
            "settled_received_paise": settled_received,
            "net_paise": net_paise
        })

    return jsonify({
        "balances": balances,
        "suggested_settlements": simplify_debts(balances)
    }), 200


@app.route("/api/groups/<int:group_id>/settlements", methods=["POST"])
def add_settlement(group_id):
    data = request.get_json() or {}
    payer_id = data.get("payer_id")
    payee_id = data.get("payee_id")
    amount_paise = data.get("amount_paise")

    if not isinstance(amount_paise, int) or isinstance(amount_paise, bool) or amount_paise <= 0:
        return jsonify({"error": "amount_paise must be a positive integer"}), 400
    if payer_id == payee_id:
        return jsonify({"error": "Payer and payee must be different users"}), 400

    conn = get_db_connection()
    try:
        member_rows = conn.execute(
            "SELECT user_id FROM group_members WHERE group_id = ?",
            (group_id,)
        ).fetchall()
        member_ids = {row["user_id"] for row in member_rows}

        if not member_ids:
            return jsonify({"error": "Group not found or has no members"}), 404
        if payer_id not in member_ids or payee_id not in member_ids:
            return jsonify({"error": "Both payer and payee must be members of the group"}), 400

        cursor = conn.execute(
            """
            INSERT INTO settlements (group_id, payer_id, payee_id, amount_paise)
            VALUES (?, ?, ?, ?)
            """,
            (group_id, payer_id, payee_id, amount_paise)
        )
        settlement_id = cursor.lastrowid
        conn.commit()
    finally:
        conn.close()

    return jsonify({
        "message": "Settlement recorded successfully",
        "settlement": {
            "id": settlement_id,
            "group_id": group_id,
            "payer_id": payer_id,
            "payee_id": payee_id,
            "amount_paise": amount_paise
        }
    }), 201


@app.route("/api/groups/<int:group_id>/settlements", methods=["GET"])
def get_settlements(group_id):
    conn = get_db_connection()
    try:
        rows = conn.execute(
            """
            SELECT s.id, s.group_id, s.payer_id, u1.name AS payer_name,
                   s.payee_id, u2.name AS payee_name, s.amount_paise, s.created_at
            FROM settlements s
            JOIN users u1 ON s.payer_id = u1.id
            JOIN users u2 ON s.payee_id = u2.id
            WHERE s.group_id = ?
            ORDER BY s.created_at DESC, s.id DESC
            """,
            (group_id,)
        ).fetchall()
    finally:
        conn.close()

    return jsonify({"settlements": [dict(row) for row in rows]}), 200


@app.route("/api/expenses/<int:expense_id>", methods=["PUT"])
def update_expense(expense_id):
    data = request.get_json() or {}

    description = data.get("description", "").strip()
    amount_paise = data.get("amount_paise")
    paid_by = data.get("paid_by")
    split_type = data.get("split_type", "").strip().lower()

    if not description:
        return jsonify({"error": "Description is required"}), 400
    if not isinstance(amount_paise, int) or isinstance(amount_paise, bool) or amount_paise <= 0:
        return jsonify({"error": "amount_paise must be a positive integer"}), 400

    conn = get_db_connection()
    try:
        existing = conn.execute(
            "SELECT group_id FROM expenses WHERE id = ?",
            (expense_id,)
        ).fetchone()
        if existing is None:
            return jsonify({"error": "Expense not found"}), 404

        group_id = existing["group_id"]
        member_rows = conn.execute(
            "SELECT user_id FROM group_members WHERE group_id = ?",
            (group_id,)
        ).fetchall()
        member_ids = {row["user_id"] for row in member_rows}

        if paid_by not in member_ids:
            return jsonify({"error": "Payer must be a member of the group"}), 400

        splits, error = calculate_splits(amount_paise, split_type, data, member_ids)
        if error:
            return jsonify({"error": error}), 400

        conn.execute(
            """
            UPDATE expenses
            SET paid_by = ?, description = ?, amount_paise = ?, split_type = ?
            WHERE id = ?
            """,
            (paid_by, description, amount_paise, split_type, expense_id)
        )
        conn.execute("DELETE FROM expense_splits WHERE expense_id = ?", (expense_id,))

        for uid, share_paise in splits:
            conn.execute(
                """
                INSERT INTO expense_splits (expense_id, user_id, amount_paise)
                VALUES (?, ?, ?)
                """,
                (expense_id, uid, share_paise)
            )
        conn.commit()
    finally:
        conn.close()

    return jsonify({
        "message": "Expense updated successfully",
        "expense": {
            "id": expense_id,
            "group_id": group_id,
            "paid_by": paid_by,
            "description": description,
            "amount_paise": amount_paise,
            "split_type": split_type,
            "splits": [{"user_id": uid, "amount_paise": share} for uid, share in splits]
        }
    }), 200


@app.route("/api/expenses/<int:expense_id>", methods=["DELETE"])
def delete_expense(expense_id):
    conn = get_db_connection()
    try:
        cursor = conn.execute("DELETE FROM expenses WHERE id = ?", (expense_id,))
        conn.commit()
        if cursor.rowcount == 0:
            return jsonify({"error": "Expense not found"}), 404
    finally:
        conn.close()

    return jsonify({"message": "Expense deleted successfully"}), 200



if __name__ == "__main__":
    app.run(debug=True, port=5000)