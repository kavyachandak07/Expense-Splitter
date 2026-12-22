
import random

from app.settle import net_balances, settle_up


def test_settle_up_minimises_payments():
    plan = settle_up({
        "A": 5000,
        "B": -2000,
        "C": -3000,
    })

    assert len(plan) == 2
    assert sorted(plan) == [
        ("B", "A", 2000),
        ("C", "A", 3000),
    ]


def test_settle_up_nothing_to_do():
    assert settle_up({"A": 0, "B": 0}) == []


def test_settle_up_random_groups():
    random.seed(7)

    for _ in range(300):
        n = random.randint(2, 8)
        amounts = [
            random.randint(-5000, 5000)
            for _ in range(n - 1)
        ]
        amounts.append(-sum(amounts))

        net = {
            user_id: amount
            for user_id, amount in enumerate(amounts)
        }

        plan = settle_up(net)

        for from_user, to_user, paise in plan:
            net[from_user] += paise
            net[to_user] -= paise

        assert all(balance == 0 for balance in net.values())
        assert len(plan) <= n - 1


def test_net_balances_with_a_payment():
    expenses = [(1, 30000)]
    splits = [
        (1, 10000),
        (2, 10000),
        (3, 10000),
    ]

    assert net_balances(
        [1, 2, 3], expenses, splits, []
    ) == {
        1: 20000,
        2: -10000,
        3: -10000,
    }

    after = net_balances(
        [1, 2, 3],
        expenses,
        splits,
        [(2, 1, 10000)],
    )

    assert after == {
        1: 10000,
        2: 0,
        3: -10000,
    }
