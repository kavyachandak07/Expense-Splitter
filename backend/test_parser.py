from nlp_parser import parse_quick_expense
import pytest

MEMBERS = [{"id": n[0].lower(), "name": n} for n in ("Alice", "Bob", "Charlie", "Dave")]


def shares(text):
    draft = parse_quick_expense(text, MEMBERS, "a")
    out = {s["user_id"]: s["owed_amount_paise"] for s in draft["preview_splits"]}
    assert sum(out.values()) == draft["total_amount_paise"]
    return out


def test_thousands_separator():
    assert sum(shares("Paid 1,800 for dinner").values()) == 180000


def test_comma_separated_names():
    assert set(shares("Bob paid 600 for cab split with Alice, Charlie")) == {"a", "b", "c"}
    assert set(shares("Paid 900 for snacks excluding Bob, Dave")) == {"a", "c"}


def test_name_starting_a_new_clause_is_not_in_the_list():
    assert shares("Paid 1000 for groceries excluding Dave, Bob had extra 100") == {
        "a": 30000, "b": 40000, "c": 30000,
    }
    assert shares("I paid 540 for dinner, split with Bob, Bob had extra 60") == {"a": 24000, "b": 30000}


def test_unknown_excluded_name_is_an_error():
    with pytest.raises(ValueError):
        parse_quick_expense("Paid 300 for chips without Zed", MEMBERS, "a")


def test_percentages_just_under_100_still_sum_to_total():
    assert sum(shares("Paid 10000 for rent, Alice 50% Bob 49.95%").values()) == 1000000


def test_name_ending_in_a_digit_is_removed_from_the_description():
    members = [{"id": f"t{i}", "name": f"testing{i}"} for i in (1, 2, 3)]
    draft = parse_quick_expense("Airport cab 650 paid by testing2", members, "t1")
    assert (draft["description"], draft["paid_by"], draft["total_amount_paise"]) == ("Airport Cab", "t2", 65000)
