import re
from typing import Any


def _to_paise(val_str: str) -> int:
    return int(round(float(val_str) * 100))


def _match_member_in_text(text: str, members: list[dict], current_user_id: str) -> list[str]:
    """Return ordered, deduplicated member IDs mentioned in `text`."""
    found: list[str] = []
    lower = text.lower()

    # Check pronouns referring to the logged-in user
    if re.search(r"\b(i|me|myself)\b", lower):
        found.append(current_user_id)

    for m in members:
        full_name = m["name"].strip().lower()
        first_name = full_name.split()[0] if full_name else ""
        # Match full name or first name on word boundaries
        if full_name and re.search(rf"\b{re.escape(full_name)}\b", lower):
            if m["id"] not in found:
                found.append(m["id"])
        elif first_name and len(first_name) >= 2 and re.search(rf"\b{re.escape(first_name)}\b", lower):
            if m["id"] not in found:
                found.append(m["id"])

    return found


def _name_pattern(members: list[dict]) -> list[tuple[str, str]]:
    """Return list of (escaped_regex_token, member_id), longest names first."""
    pairs: list[tuple[str, str]] = []
    for m in members:
        full = m["name"].strip().lower()
        first = full.split()[0] if full else ""
        if full:
            pairs.append((re.escape(full), m["id"]))
        if first and first != full and len(first) >= 2:
            pairs.append((re.escape(first), m["id"]))
    pairs.sort(key=lambda x: len(x[0]), reverse=True)
    return pairs


def _name_list(lower: str, lead: str, name_tokens: list[tuple[str, str]]) -> str | None:
    """Text of a name list after `lead`, e.g. "bob, charlie and me".

    Commas are allowed inside the list. A name that starts a new clause
    ("..., bob had extra 60") is not part of it.
    """
    names = "|".join([token for token, _ in name_tokens] + ["myself", "me", "i"])
    new_clause = r"(?!\s*(?:had|got|ate|ordered|paid|spent|covered|extra|plus|owes|gets|pays|[:=₹\d]))"
    one = rf"(?>{names})\b{new_clause}"
    m = re.search(rf"\b(?:{lead})\s+({one}(?:\s*(?:,\s*and|,|and|&)\s*{one})*)", lower)
    return m.group(1) if m else None


def parse_quick_expense(text: str, members: list[dict], current_user_id: str) -> dict[str, Any]:
    # "1,800" -> "1800" (a comma between two digits is a thousands separator)
    raw = re.sub(r"(?<=\d),(?=\d)", "", text.strip())
    if not raw:
        raise ValueError("Please type an expense sentence to parse.")

    lower = raw.lower()
    member_by_id = {m["id"]: m["name"] for m in members}
    all_ids = [m["id"] for m in members]
    name_tokens = _name_pattern(members)
    notes: list[str] = []

    # 1. Detect payer ("<name> paid", "paid by <name>", or default to current_user)
    paid_by = current_user_id
    if re.search(r"\b(i|me)\s+(paid|spent|covered)\b", lower):
        paid_by = current_user_id
    else:
        for token, uid in name_tokens:
            if re.search(rf"\b{token}\s+(paid|spent|covered)\b", lower) or re.search(
                rf"\bpaid\s+by\s+{token}\b", lower
            ):
                paid_by = uid
                break

    # 2. Detect total amount (prefer number right after paid/spent/₹/rs, else first non-% number)
    total_paise = 0
    amt_match = re.search(
        r"\b(?:paid|spent|covered)\s+(?:₹|rs\.?|inr)?\s*(\d+(?:\.\d{1,2})?)\b", lower
    )
    if not amt_match:
        amt_match = re.search(r"(?:₹|rs\.?|inr)\s*(\d+(?:\.\d{1,2})?)\b", lower)
    if not amt_match:
        # Fallback: first number not immediately followed by %
        amt_match = re.search(r"\b(\d+(?:\.\d{1,2})?)\b(?!\s*%)", lower)

    if not amt_match:
        raise ValueError("Could not find an amount. Try something like: 'Paid 540 for dinner split with testing2'")

    total_paise = _to_paise(amt_match.group(1))
    if total_paise <= 0:
        raise ValueError("Total amount must be greater than 0.")

    # 3. Detect description ("for <item>" up to delimiter/keyword)
    desc_match = re.search(
        r"\bfor\s+([a-zA-Z0-9\s&'-]+?)(?=,|\bsplit\b|\bwith\b|\bbetween\b|\bamong\b|\bexcluding\b|\bwithout\b|\bequally\b|\bextra\b|$)",
        raw,
        flags=re.IGNORECASE,
    )
    if desc_match and desc_match.group(1).strip():
        description = desc_match.group(1).strip().title()
    else:
        # Fallback: strip names before numbers ("testing2" ends in a digit), then filler words
        names = "|".join(token for token, _ in name_tokens)
        cleaned = re.sub(rf"\b(?:{names})\b", "", raw, flags=re.IGNORECASE)
        cleaned = re.sub(r"(?:₹|rs\.?|inr)?\s*\d+(?:\.\d{1,2})?%?", "", cleaned, flags=re.IGNORECASE)
        cleaned = re.sub(
            r"\b(i|me|myself|paid|spent|covered|for|split|equally|equal|with|and|between|among|excluding|without|had|got|extra|plus|by|everyone|all)\b",
            "",
            cleaned,
            flags=re.IGNORECASE,
        )
        cleaned = re.sub(r"[,:;.\-]+", " ", cleaned).strip()
        description = cleaned.title() if cleaned else "Quick Expense"

    # 4. Determine Split Type & Splits
# 4A. Check for PERCENTAGE splits: supports "<name/my> 30%" AND "30% <name/my share>"
    # plus automatic inference of the remaining % for other members
    pct_entities = name_tokens + [
        (r"my\s+share", current_user_id),
        (r"mine", current_user_id),
        (r"my", current_user_id),
        (r"me", current_user_id),
        (r"i", current_user_id),
    ]

    pct_splits: dict[str, float] = {}
    working_lower = lower

    # Pass 1: "<entity> [is/gets/pays/share] <num>%" (e.g. "testing1 60%", "my share is 30%")
    for token, uid in pct_entities:
        pattern = rf"\b{token}\s*(?:share\s*)?(?:is|are|:|=|gets|pays|owes|for)?\s*(\d+(?:\.\d+)?)\s*%"
        m = re.search(pattern, working_lower)
        if m and uid not in pct_splits:
            pct_splits[uid] = float(m.group(1))
            # Remove matched span so Pass 2 doesn't reuse the same number for the next name
            working_lower = working_lower[:m.start()] + " " + working_lower[m.end():]

    # Pass 2: "<num>% [for/to/is] <entity>" (e.g. "30% my share", "30% for testing2")
    for token, uid in pct_entities:
        pattern = rf"(\d+(?:\.\d+)?)\s*%\s*(?:is|for|to|of)?\s*{token}\b"
        m = re.search(pattern, working_lower)
        if m and uid not in pct_splits:
            pct_splits[uid] = float(m.group(1))
            working_lower = working_lower[:m.start()] + " " + working_lower[m.end():]

    if pct_splits:
        total_pct = sum(pct_splits.values())
        if total_pct > 100.01:
            raise ValueError(f"Percentages add up to {total_pct:.1f}%, which exceeds 100%.")

        if total_pct < 99.9:
            remaining_members = [uid for uid in all_ids if uid not in pct_splits]
            if not remaining_members:
                raise ValueError(f"Percentages only add up to {total_pct:.1f}%, not 100%.")

            rem_pct = round(100.0 - total_pct, 4)
            each_pct = round(rem_pct / len(remaining_members), 4)
            allocated = 0.0
            for idx, uid in enumerate(remaining_members):
                if idx == len(remaining_members) - 1:
                    pct_splits[uid] = round(rem_pct - allocated, 4)
                else:
                    pct_splits[uid] = each_pct
                    allocated += each_pct

            rem_names = ", ".join(member_by_id[u] for u in remaining_members)
            notes.append(f"Inferred remaining {rem_pct:.1f}% for {rem_names}.")
        else:
            notes.append("Detected percentage split summing to 100%.")

        # Preview using Largest Remainder Method
        raw_shares = []
        pct_sum = sum(pct_splits.values())
        for uid, pct in pct_splits.items():
            exact_val = total_paise * pct / pct_sum
            floor_val = int(exact_val)
            raw_shares.append([uid, floor_val, exact_val - floor_val])
        leftover = total_paise - sum(x[1] for x in raw_shares)
        raw_shares.sort(key=lambda x: x[2], reverse=True)
        for i in range(leftover):
            raw_shares[i][1] += 1

        preview = [{"user_id": uid, "owed_amount_paise": amt} for uid, amt, _ in raw_shares if amt > 0]
        return {
            "description": description,
            "paid_by": paid_by,
            "total_amount_paise": total_paise,
            "split_type": "PERCENTAGE",
            "participant_ids": list(pct_splits.keys()),
            "exact_splits": None,
            "percentage_splits": pct_splits,
            "preview_splits": preview,
            "notes": notes,
        }
    # 4B. Check for EXTRA / OFFSET splits: "<name> had extra 60" or "extra 60 for <name>"
    extras: dict[str, int] = {}
    for token, uid in name_tokens:
        m1 = re.search(
            rf"\b{token}\s+(?:had|got|ate|ordered)?\s*(?:an\s+)?(?:extra|plus|\+)\s*(?:₹|rs\.?)?\s*(\d+(?:\.\d{{1,2}})?)\b",
            lower,
        )
        m2 = re.search(
            rf"\b(?:extra|plus)\s*(?:₹|rs\.?)?\s*(\d+(?:\.\d{{1,2}})?)\s*(?:for|to|by)\s+{token}\b",
            lower,
        )
        match = m1 or m2
        if match and uid not in extras:
            extras[uid] = _to_paise(match.group(1))

    # Determine participants for Equal or Extra-offset splits
    participants: list[str] = []
    excl_match = re.search(r"\b(?:excluding|without|except)\s+([^,]+)", lower)
    if excl_match:
        clause = _name_list(lower, "excluding|without|except", name_tokens) or excl_match.group(1)
        excluded = _match_member_in_text(clause, members, current_user_id)
        if not excluded:
            raise ValueError("Could not match the excluded name to a group member.")
        participants = [uid for uid in all_ids if uid not in excluded]
        notes.append(f"Excluded {', '.join(member_by_id[u] for u in excluded)}.")
    elif re.search(r"\b(everyone|all)\b", lower):
        participants = list(all_ids)
    else:
        split_clause = re.search(r"\b(?:split\s+(?:equally\s+)?(?:with|between|among)|with|between|among)\s+([^,]+)", lower)
        if split_clause:
            clause = _name_list(
                lower, r"split\s+(?:equally\s+)?(?:with|between|among)|with|between|among", name_tokens
            ) or split_clause.group(1)
            mentioned = _match_member_in_text(clause, members, current_user_id)
            # "split with Rohan" implies payer + Rohan
            participants = list(dict.fromkeys([paid_by] + mentioned))
        else:
            participants = list(all_ids)

    # Ensure anyone with an extra charge is included in participants
    for uid in extras:
        if uid not in participants:
            participants.append(uid)

    if not participants:
        participants = list(all_ids)

    if extras:
        extra_total = sum(extras.values())
        if extra_total >= total_paise:
            raise ValueError("Extra amounts exceed or equal the total expense amount.")

        remaining = total_paise - extra_total
        base = remaining // len(participants)
        rem = remaining % len(participants)

        exact_splits: dict[str, int] = {}
        for i, uid in enumerate(participants):
            exact_splits[uid] = base + (1 if i < rem else 0) + extras.get(uid, 0)

        extra_desc = ", ".join(f"{member_by_id[u]} (+₹{amt/100:.2f})" for u, amt in extras.items())
        notes.append(f"Applied extra charges: {extra_desc}; split remaining ₹{remaining/100:.2f} equally.")
        return {
            "description": description,
            "paid_by": paid_by,
            "total_amount_paise": total_paise,
            "split_type": "EXACT",
            "participant_ids": participants,
            "exact_splits": exact_splits,
            "percentage_splits": None,
            "preview_splits": [{"user_id": u, "owed_amount_paise": a} for u, a in exact_splits.items()],
            "notes": notes,
        }

    # 4C. Check for explicit EXACT amounts: "testing1 300 testing2 200"
    # Remove the "<name> paid <amount>" segment first so we don't confuse total with a share
    stripped_for_exact = re.sub(
        r"\b\w+\s+(?:paid|spent|covered)\s+(?:₹|rs\.?|inr)?\s*\d+(?:\.\d{1,2})?\b",
        "",
        lower,
    )
    exact_found: dict[str, int] = {}
    for token, uid in name_tokens:
        m = re.search(rf"\b{token}\s*(?::|=|owes|gets|pays)?\s*(?:₹|rs\.?)?\s*(\d+(?:\.\d{{1,2}})?)\b(?!\s*%)", stripped_for_exact)
        if m and uid not in exact_found:
            exact_found[uid] = _to_paise(m.group(1))

    if len(exact_found) >= 2 and sum(exact_found.values()) == total_paise:
        notes.append("Detected exact per-person split amounts.")
        return {
            "description": description,
            "paid_by": paid_by,
            "total_amount_paise": total_paise,
            "split_type": "EXACT",
            "participant_ids": list(exact_found.keys()),
            "exact_splits": exact_found,
            "percentage_splits": None,
            "preview_splits": [{"user_id": u, "owed_amount_paise": a} for u, a in exact_found.items()],
            "notes": notes,
        }

    # 4D. Default: EQUAL split with deterministic remainder
    base = total_paise // len(participants)
    rem = total_paise % len(participants)
    preview = [
        {"user_id": uid, "owed_amount_paise": base + (1 if i < rem else 0)}
        for i, uid in enumerate(participants)
    ]
    notes.append(f"Split equally among {len(participants)} {'member' if len(participants) == 1 else 'members'}.")

    return {
        "description": description,
        "paid_by": paid_by,
        "total_amount_paise": total_paise,
        "split_type": "EQUAL",
        "participant_ids": participants,
        "exact_splits": None,
        "percentage_splits": None,
        "preview_splits": preview,
        "notes": notes,
    }