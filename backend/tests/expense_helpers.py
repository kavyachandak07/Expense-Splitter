"""Short ways to fill in the Add Expense form, shared by the tests that need expenses."""

# Accounts are created in this order, so these are their ids.
AMAN, RIYA, KARAN = 1, 2, 3
OUTSIDER = 4

EVERYONE = {"type": "equal", "user_ids": [AMAN, RIYA, KARAN]}


def expense_form(**changes):
    """A valid form: Aman paid ₹300 for dinner, split equally. Change any field by name."""
    form = {
        "description": "Canteen dinner",
        "amount_paise": 30000,
        "paid_by_id": AMAN,
        "split": EVERYONE,
    }
    return form | changes


def exact(**shares):
    return {"type": "exact", "shares": [share(n, share_paise=v) for n, v in shares.items()]}


def percent(**shares):
    return {"type": "percent", "shares": [share(n, percent_bp=v) for n, v in shares.items()]}


def share(name, **value):
    return {"user_id": {"aman": AMAN, "riya": RIYA, "karan": KARAN}[name], **value}


def add(client, headers, **changes):
    return client.post("/groups/1/expenses", json=expense_form(**changes), headers=headers)


def shares_in(expense):
    return {split["user_id"]: split["share_paise"] for split in expense["splits"]}
