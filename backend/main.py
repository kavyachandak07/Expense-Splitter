import os
import subprocess
from pathlib import Path
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from supabase import create_client, Client
from nlp_parser import parse_quick_expense

load_dotenv()

SUPABASE_URL = os.getenv("SUPABASE_URL")
SUPABASE_KEY = os.getenv("SUPABASE_KEY")

if not SUPABASE_URL or not SUPABASE_KEY:
    raise RuntimeError("Missing SUPABASE_URL or SUPABASE_KEY in backend/.env")

supabase: Client = create_client(SUPABASE_URL, SUPABASE_KEY)

app = FastAPI(title="Expense Splitter API")

# Path to compiled C++20 debt simplification binary
SOLVER_PATH = Path(__file__).resolve().parent / "solver"

# Allow React frontend (localhost:5173) to talk to FastAPI
FRONTEND_URL = os.getenv("FRONTEND_URL", "").rstrip("/")
allowed_origins = ["http://localhost:5173"]
if FRONTEND_URL:
    allowed_origins.append(FRONTEND_URL)

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# --- Request Schemas ---
class SignupRequest(BaseModel):
    name: str
    email: str
    password: str


class LoginRequest(BaseModel):
    email: str
    password: str


class CreateGroupRequest(BaseModel):
    name: str
    created_by: str  # User UUID


class AddMemberRequest(BaseModel):
    email: str


class CreateExpenseRequest(BaseModel):
    description: str
    paid_by: str
    total_amount_paise: int
    split_type: str  # "EQUAL", "EXACT", or "PERCENTAGE"
    participant_ids: list[str] = []
    exact_splits: dict[str, int] | None = None
    percentage_splits: dict[str, float] | None = None


class QuickParseRequest(BaseModel):
    text: str
    current_user_id: str


class SettleRequest(BaseModel):
    from_user_id: str
    to_user_id: str
    amount_paise: int


# --- Helpers ---
def compute_splits(req: CreateExpenseRequest) -> list[dict]:
    total = req.total_amount_paise
    if total <= 0:
        raise HTTPException(status_code=400, detail="Amount must be greater than 0.")

    split_type = req.split_type.upper()

    if split_type == "EQUAL":
        participants = list(dict.fromkeys(req.participant_ids))
        if not participants:
            raise HTTPException(status_code=400, detail="Select at least one participant.")

        base = total // len(participants)
        rem = total % len(participants)
        return [
            {"user_id": uid, "owed_amount_paise": base + (1 if i < rem else 0)}
            for i, uid in enumerate(participants)
        ]

    elif split_type == "EXACT":
        if not req.exact_splits:
            raise HTTPException(status_code=400, detail="Exact splits are required.")
        if any(amt < 0 for amt in req.exact_splits.values()):
            raise HTTPException(status_code=400, detail="Split amounts cannot be negative.")
        if sum(req.exact_splits.values()) != total:
            raise HTTPException(
                status_code=400,
                detail="Exact splits must add up to the total expense amount."
            )
        return [
            {"user_id": uid, "owed_amount_paise": amt}
            for uid, amt in req.exact_splits.items()
            if amt > 0
        ]

    elif split_type == "PERCENTAGE":
        if not req.percentage_splits:
            raise HTTPException(status_code=400, detail="Percentage splits are required.")
        if any(pct < 0 for pct in req.percentage_splits.values()):
            raise HTTPException(status_code=400, detail="Percentages cannot be negative.")
        if abs(sum(req.percentage_splits.values()) - 100.0) > 0.01:
            raise HTTPException(status_code=400, detail="Percentages must add up to 100%.")

        # Largest Remainder Method so integer paise always sum exactly to total.
        # Divide by the actual sum (not 100) so the tolerance above cannot leak into the ledger.
        pct_sum = sum(req.percentage_splits.values())
        raw = []
        for uid, pct in req.percentage_splits.items():
            exact_val = total * pct / pct_sum
            floor_val = int(exact_val)
            raw.append([uid, floor_val, exact_val - floor_val])

        leftover = total - sum(item[1] for item in raw)
        raw.sort(key=lambda x: x[2], reverse=True)
        for i in range(leftover):
            raw[i][1] += 1

        return [
            {"user_id": uid, "owed_amount_paise": amt}
            for uid, amt, _ in raw
            if amt > 0
        ]

    else:
        raise HTTPException(status_code=400, detail="split_type must be EQUAL, EXACT, or PERCENTAGE.")


def require_members(group_id: str, user_ids: set[str]) -> None:
    """Reject any payer or participant who is not in the group, before anything is written."""
    res = supabase.table("group_members").select("user_id").eq("group_id", group_id).execute()
    if user_ids - {row["user_id"] for row in res.data}:
        raise HTTPException(status_code=400, detail="Everyone on an expense must be a member of this group.")


def run_cpp_solver(balances_paise: list[int]) -> tuple[str, list[tuple[int, int, int]]]:
    """Pipes net balances into the compiled C++20 solver via stdin/stdout."""
    if not SOLVER_PATH.exists():
        raise HTTPException(
            status_code=500,
            detail="C++ solver binary not found. Run: g++ -O3 -std=c++20 solver.cpp -o solver"
        )

    n = len(balances_paise)
    stdin_payload = f"{n}\n" + " ".join(str(b) for b in balances_paise) + "\n"

    result = subprocess.run(
        [str(SOLVER_PATH)],
        input=stdin_payload,
        text=True,
        capture_output=True,
        timeout=5,
        check=True,
    )

    lines = [line.strip() for line in result.stdout.strip().splitlines() if line.strip()]
    if len(lines) < 2:
        raise RuntimeError(f"Unexpected solver output: {result.stdout!r}")

    algorithm_used = lines[0]
    num_transfers = int(lines[1])
    transfers: list[tuple[int, int, int]] = []

    for line in lines[2 : 2 + num_transfers]:
        debtor_idx, creditor_idx, amt = map(int, line.split())
        transfers.append((debtor_idx, creditor_idx, amt))

    return algorithm_used, transfers


# --- Routes ---
@app.get("/")
def health_check():
    return {"status": "ok", "message": "Expense Splitter API is running"}


@app.post("/auth/signup")
def signup(req: SignupRequest):
    try:
        clean_email = req.email.strip().lower()
        auth_res = supabase.auth.admin.create_user({
            "email": clean_email,
            "password": req.password,
            "email_confirm": True,
        })
        user_id = auth_res.user.id

        supabase.table("users").insert({
            "id": user_id,
            "name": req.name.strip(),
            "email": clean_email,
        }).execute()

        return {"user_id": user_id, "name": req.name.strip(), "email": clean_email}
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@app.post("/auth/login")
def login(req: LoginRequest):
    try:
        # Use a fresh client so sign_in_with_password never overwrites
        # our global admin (service_role) client
        auth_client = create_client(SUPABASE_URL, SUPABASE_KEY)
        auth_res = auth_client.auth.sign_in_with_password({
            "email": req.email.strip().lower(),
            "password": req.password,
        })
        user_id = auth_res.user.id

        profile = (
            supabase.table("users")
            .select("name, email")
            .eq("id", user_id)
            .single()
            .execute()
        )

        return {
            "user_id": user_id,
            "name": profile.data["name"],
            "email": profile.data["email"],
            "access_token": auth_res.session.access_token,
        }
    except Exception as e:
        print("LOGIN ERROR:", repr(e))
        raise HTTPException(status_code=401, detail="Invalid email or password")


@app.post("/groups")
def create_group(req: CreateGroupRequest):
    try:
        group_res = supabase.table("groups").insert({
            "name": req.name,
            "created_by": req.created_by,
        }).execute()
        group = group_res.data[0]

        supabase.table("group_members").insert({
            "group_id": group["id"],
            "user_id": req.created_by,
        }).execute()

        return group
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@app.get("/groups/{user_id}")
def get_user_groups(user_id: str):
    try:
        res = (
            supabase.table("group_members")
            .select("groups(id, name, created_by, created_at)")
            .eq("user_id", user_id)
            .execute()
        )
        groups = [row["groups"] for row in res.data if row.get("groups")]
        return {"groups": groups}
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@app.post("/groups/{group_id}/members")
def add_group_member(group_id: str, req: AddMemberRequest):
    try:
        user_res = (
            supabase.table("users")
            .select("id, name, email")
            .eq("email", req.email.strip().lower())
            .execute()
        )
        if not user_res.data:
            raise HTTPException(
                status_code=404,
                detail="No user found with that email. Ask them to sign up first."
            )

        member = user_res.data[0]

        existing = (
            supabase.table("group_members")
            .select("user_id")
            .eq("group_id", group_id)
            .eq("user_id", member["id"])
            .execute()
        )
        if existing.data:
            raise HTTPException(status_code=400, detail="User is already in this group.")

        supabase.table("group_members").insert({
            "group_id": group_id,
            "user_id": member["id"],
        }).execute()

        return member
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@app.get("/groups/{group_id}/members")
def get_group_members(group_id: str):
    try:
        res = (
            supabase.table("group_members")
            .select("users(id, name, email, upi_id)")
            .eq("group_id", group_id)
            .execute()
        )
        members = [row["users"] for row in res.data if row.get("users")]
        return {"members": members}
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@app.post("/groups/{group_id}/expenses")
def create_expense(group_id: str, req: CreateExpenseRequest):
    try:
        computed_splits = compute_splits(req)
        require_members(group_id, {req.paid_by} | {s["user_id"] for s in computed_splits})

        exp_res = supabase.table("expenses").insert({
            "group_id": group_id,
            "paid_by": req.paid_by,
            "description": req.description.strip(),
            "total_amount_paise": req.total_amount_paise,
            "split_type": req.split_type.upper(),
            "is_settlement": False,
        }).execute()
        expense = exp_res.data[0]

        split_rows = [
            {
                "expense_id": expense["id"],
                "user_id": s["user_id"],
                "owed_amount_paise": s["owed_amount_paise"],
            }
            for s in computed_splits
        ]
        supabase.table("splits").insert(split_rows).execute()

        expense["splits"] = computed_splits
        return expense
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@app.get("/groups/{group_id}/expenses")
def get_group_expenses(group_id: str):
    try:
        res = (
            supabase.table("expenses")
            .select(
                "id, description, total_amount_paise, split_type, is_settlement, created_at, paid_by, splits(user_id, owed_amount_paise)"
            )
            .eq("group_id", group_id)
            .order("created_at", desc=True)
            .execute()
        )
        return {"expenses": res.data or []}
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@app.post("/groups/{group_id}/expenses/parse")
def parse_expense_text(group_id: str, req: QuickParseRequest):
    try:
        res = (
            supabase.table("group_members")
            .select("users(id, name, email)")
            .eq("group_id", group_id)
            .execute()
        )
        members = [row["users"] for row in res.data if row.get("users")]
        if not members:
            raise HTTPException(status_code=400, detail="No members found in this group.")

        return parse_quick_expense(req.text, members, req.current_user_id)
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@app.get("/groups/{group_id}/balances")
def get_group_balances(group_id: str):
    try:
        # 1. Fetch all group members
        mem_res = (
            supabase.table("group_members")
            .select("users(id, name, email, upi_id)")
            .eq("group_id", group_id)
            .execute()
        )
        members = [row["users"] for row in mem_res.data if row.get("users")]
        if not members:
            return {
                "members": [],
                "ledger_verified": True,
                "ledger_drift_paise": 0,
                "algorithm_used": "ALREADY_SETTLED",
                "raw_edges": [],
                "optimal_transfers": [],
                "stats": {"raw_count": 0, "optimal_count": 0, "saved_count": 0, "reduction_pct": 0},
            }

        member_map = {m["id"]: m for m in members}
        net_balance = {m["id"]: 0 for m in members}

        # Pairwise debt matrix: pairwise[(debtor, creditor)] = amount owed
        pairwise: dict[tuple[str, str], int] = {}

        # 2. Fetch all expenses and splits for this group
        exp_res = (
            supabase.table("expenses")
            .select("id, paid_by, total_amount_paise, is_settlement, splits(user_id, owed_amount_paise)")
            .eq("group_id", group_id)
            .execute()
        )

        for exp in exp_res.data or []:
            payer = exp["paid_by"]
            if payer in net_balance:
                net_balance[payer] += exp["total_amount_paise"]

            for s in exp.get("splits") or []:
                uid = s["user_id"]
                owed = s["owed_amount_paise"]
                if uid in net_balance:
                    net_balance[uid] -= owed

                # Track raw directed IOU edges (excluding self-splits)
                if uid != payer and owed > 0:
                    pairwise[(uid, payer)] = pairwise.get((uid, payer), 0) + owed

        # 3. Build "Before" graph (netting only direct opposing A<->B edges, no transitive simplification)
        raw_edges = []
        seen_pairs: set[tuple[str, str]] = set()
        for (u, v) in list(pairwise.keys()):
            pair_key = (min(u, v), max(u, v))
            if pair_key in seen_pairs:
                continue
            seen_pairs.add(pair_key)

            uv = pairwise.get((u, v), 0)
            vu = pairwise.get((v, u), 0)
            if uv > vu:
                raw_edges.append({
                    "from_user_id": u,
                    "from_name": member_map.get(u, {}).get("name", "Unknown"),
                    "to_user_id": v,
                    "to_name": member_map.get(v, {}).get("name", "Unknown"),
                    "amount_paise": uv - vu,
                })
            elif vu > uv:
                raw_edges.append({
                    "from_user_id": v,
                    "from_name": member_map.get(v, {}).get("name", "Unknown"),
                    "to_user_id": u,
                    "to_name": member_map.get(u, {}).get("name", "Unknown"),
                    "amount_paise": vu - uv,
                })

        # 4. Run C++20 Bitmask DP / Greedy solver for "After" graph
        ordered_ids = [m["id"] for m in members]
        balances_list = [net_balance[uid] for uid in ordered_ids]
        drift_paise = sum(balances_list)

        algorithm_used, raw_transfers = run_cpp_solver(balances_list)

        optimal_transfers = [
            {
                "from_user_id": ordered_ids[d_idx],
                "from_name": member_map[ordered_ids[d_idx]]["name"],
                "to_user_id": ordered_ids[c_idx],
                "to_name": member_map[ordered_ids[c_idx]]["name"],
                "amount_paise": amt,
            }
            for d_idx, c_idx, amt in raw_transfers
        ]

        raw_count = len(raw_edges)
        opt_count = len(optimal_transfers)
        saved_count = max(0, raw_count - opt_count)
        reduction_pct = round((saved_count / raw_count) * 100) if raw_count > 0 else 0

        member_summaries = [
            {
                "user_id": m["id"],
                "name": m["name"],
                "email": m["email"],
                "net_balance_paise": net_balance[m["id"]],
            }
            for m in members
        ]

        return {
            "members": member_summaries,
            "ledger_verified": drift_paise == 0,
            "ledger_drift_paise": drift_paise,
            "algorithm_used": algorithm_used,
            "raw_edges": raw_edges,
            "optimal_transfers": optimal_transfers,
            "stats": {
                "raw_count": raw_count,
                "optimal_count": opt_count,
                "saved_count": saved_count,
                "reduction_pct": reduction_pct,
            },
        }
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@app.post("/groups/{group_id}/settle")
def record_settlement(group_id: str, req: SettleRequest):
    try:
        if req.amount_paise <= 0:
            raise HTTPException(status_code=400, detail="Settlement amount must be greater than 0.")
        if req.from_user_id == req.to_user_id:
            raise HTTPException(status_code=400, detail="Cannot settle with yourself.")
        require_members(group_id, {req.from_user_id, req.to_user_id})

        # A settlement is stored as an expense where debtor pays and creditor is the sole recipient
        exp_res = supabase.table("expenses").insert({
            "group_id": group_id,
            "paid_by": req.from_user_id,
            "description": "Settlement Payment",
            "total_amount_paise": req.amount_paise,
            "split_type": "EXACT",
            "is_settlement": True,
        }).execute()
        expense = exp_res.data[0]

        supabase.table("splits").insert({
            "expense_id": expense["id"],
            "user_id": req.to_user_id,
            "owed_amount_paise": req.amount_paise,
        }).execute()

        return {"status": "settled", "expense_id": expense["id"]}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))

@app.delete("/groups/{group_id}/expenses/{expense_id}")
def delete_expense(group_id: str, expense_id: str):
    try:
        # Confirm the expense belongs to this group before touching any rows
        existing = (
            supabase.table("expenses")
            .select("id")
            .eq("id", expense_id)
            .eq("group_id", group_id)
            .execute()
        )
        if not existing.data:
            raise HTTPException(status_code=404, detail="Expense not found.")

        # Delete child split rows first (safe even if ON DELETE CASCADE isn't set)
        supabase.table("splits").delete().eq("expense_id", expense_id).execute()
        supabase.table("expenses").delete().eq("id", expense_id).eq("group_id", group_id).execute()

        return {"status": "deleted", "expense_id": expense_id}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))

@app.put("/groups/{group_id}/expenses/{expense_id}")
def update_expense(group_id: str, expense_id: str, payload: CreateExpenseRequest):
    try:
        existing = (
            supabase.table("expenses")
            .select("id, is_settlement")
            .eq("id", expense_id)
            .eq("group_id", group_id)
            .execute()
        )
        if not existing.data:
            raise HTTPException(status_code=404, detail="Expense not found.")
        if existing.data[0].get("is_settlement"):
            raise HTTPException(
                status_code=400,
                detail="Settlement records cannot be edited; delete and re-settle instead.",
            )

        computed_splits = compute_splits(payload)
        require_members(group_id, {payload.paid_by} | {s["user_id"] for s in computed_splits})

        updated = (
            supabase.table("expenses")
            .update({
                "description": payload.description.strip(),
                "paid_by": payload.paid_by,
                "total_amount_paise": payload.total_amount_paise,
                "split_type": payload.split_type.upper(),
            })
            .eq("id", expense_id)
            .eq("group_id", group_id)
            .execute()
        )

        supabase.table("splits").delete().eq("expense_id", expense_id).execute()
        split_rows = [
            {
                "expense_id": expense_id,
                "user_id": s["user_id"],
                "owed_amount_paise": s["owed_amount_paise"],
            }
            for s in computed_splits
        ]
        supabase.table("splits").insert(split_rows).execute()

        result = updated.data[0]
        result["splits"] = computed_splits
        return result
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))