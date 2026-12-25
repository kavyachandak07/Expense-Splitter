from flask_login import UserMixin
from flask_sqlalchemy import SQLAlchemy

db = SQLAlchemy()

group_members = db.Table(
    "group_members",
    db.Column("group_id", db.ForeignKey("groups.id"), primary_key=True),
    db.Column("user_id", db.ForeignKey("users.id"), primary_key=True),
)

class User(UserMixin, db.Model):
    __tablename__ = "users"
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(80), nullable=False)
    email = db.Column(db.String(120), nullable=False, unique=True)
    password_hash = db.Column(db.String(255), nullable=False)

class Group(db.Model):
    __tablename__ = "groups"
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(80), nullable=False)
    members = db.relationship("User", secondary=group_members, backref="groups")
    expenses = db.relationship("Expense", order_by="Expense.id.desc()")

class Expense(db.Model):
    __tablename__ = "expenses"
    id = db.Column(db.Integer, primary_key=True)
    group_id = db.Column(db.ForeignKey("groups.id"), nullable=False)
    paid_by_id = db.Column(db.ForeignKey("users.id"), nullable=False)
    description = db.Column(db.String(200), nullable=False)
    amount_paise = db.Column(db.Integer, nullable=False)
    is_settlement = db.Column(db.Boolean, nullable=False, default=False)
    created_at = db.Column(db.DateTime, server_default=db.func.now())
    paid_by = db.relationship("User")
    splits = db.relationship("Split", cascade="all, delete-orphan")

class Split(db.Model):
    __tablename__ = "splits"
    expense_id = db.Column(db.ForeignKey("expenses.id"), primary_key=True)
    user_id = db.Column(db.ForeignKey("users.id"), primary_key=True)
    share_paise = db.Column(db.Integer, nullable=False)
    user = db.relationship("User")