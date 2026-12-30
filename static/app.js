/* =========================================================
 * 1. CONFIG & HELPERS
 * ========================================================= */

const API_PATHS = {
    register: "/register",
    login: "/login",
    me: "/me",
    groups: "/groups",
    joinGroup: "/groups/join",
    members: (id) => `/groups/${id}/members`,
    expenses: (id) => `/groups/${id}/expenses`,
    balances: (id) => `/groups/${id}/balances`,
    settleUp: (id) => `/groups/${id}/settle-up`,
    payments: (id) => `/groups/${id}/payments`,
    sendInvite: (id) => `/groups/${id}/invites`,
    incomingInvites: "/invites/incoming",
    acceptInvite: (id) => `/invites/${id}/accept`,
    declineInvite: (id) => `/invites/${id}/decline`,
};

const STORAGE_KEYS = {
    token: "splitup_token",
    user: "splitup_user",
};

// Strictly convert a non-negative rupees string (e.g. "166.68") to integer paise (16668) without floats.
// Returns null for negative, malformed, or >2 decimal inputs.
function rupeesToPaise(value) {
    const cleaned = String(value ?? "").trim();
    if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
    const [wholeStr, fracStr = ""] = cleaned.split(".");
    const rupees = parseInt(wholeStr, 10);
    const paise = parseInt(fracStr.padEnd(2, "0"), 10);
    if (Number.isNaN(rupees) || Number.isNaN(paise)) return null;
    return rupees * 100 + paise;
}

// Strictly convert a non-negative percentage string (e.g. "33.33") to integer basis points (3333).
// Returns null for negative, >100, malformed, or >2 decimal inputs.
function percentToBasisPoints(value) {
    const cleaned = String(value ?? "").trim();
    if (!cleaned) return 0;
    if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
    const [wholeStr, fracStr = ""] = cleaned.split(".");
    const bps = parseInt(wholeStr, 10) * 100 + parseInt(fracStr.padEnd(2, "0"), 10);
    if (Number.isNaN(bps) || bps < 0 || bps > 10000) return null;
    return bps;
}

// Format integer paise (e.g. 16668) into rupee display string ("₹166.68").
function formatRupees(paise) {
    const amount = Math.abs(Number(paise || 0));
    const rupees = Math.floor(amount / 100);
    const rem = String(amount % 100).padStart(2, "0");
    return `₹${rupees}.${rem}`;
}

// Save JWT token and basic user info in localStorage.
function saveSession(token, user) {
    if (token) localStorage.setItem(STORAGE_KEYS.token, token);
    if (user) localStorage.setItem(STORAGE_KEYS.user, JSON.stringify(user));
}

// Clear saved session and send user back to the welcome screen.
function clearSessionAndRedirect() {
    localStorage.removeItem(STORAGE_KEYS.token);
    localStorage.removeItem(STORAGE_KEYS.user);
    if (document.body.dataset.page !== "welcome") {
        window.location.replace("index.html");
    }
}

// Read saved user object from localStorage, or null if missing.
function getStoredUser() {
    try {
        return JSON.parse(localStorage.getItem(STORAGE_KEYS.user) || "null");
    } catch {
        return null;
    }
}

let bannerTimerId = null;

// Show an inline message banner (never uses alert()).
function showBanner(message, type = "ok") {
    const el = document.getElementById("banner");
    if (!el) return;
    if (bannerTimerId) {
        clearTimeout(bannerTimerId);
        bannerTimerId = null;
    }
    el.textContent = message;
    el.className = `banner show ${type}`;
    if (type === "ok") {
        bannerTimerId = setTimeout(() => {
            el.className = "banner";
            bannerTimerId = null;
        }, 3000);
    }
}

// Toggle loading text and disabled state on a button while a request runs.
function setButtonLoading(btn, isLoading, loadingText = "Saving...") {
    if (!btn) return;
    if (isLoading) {
        btn.dataset.originalText = btn.textContent;
        btn.textContent = loadingText;
        btn.disabled = true;
    } else {
        btn.textContent = btn.dataset.originalText || btn.textContent;
        btn.disabled = false;
    }
}

// Open or close a modal bottom sheet by its element id.
function setModalOpen(id, open) {
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.toggle("hidden", !open);
}

// Bind close buttons and backdrop clicks for all modals on the current page.
function bindModalClosers() {
    document.querySelectorAll("[data-close]").forEach((btn) => {
        btn.addEventListener("click", () => setModalOpen(btn.dataset.close, false));
    });
    document.querySelectorAll(".modal-backdrop").forEach((backdrop) => {
        backdrop.addEventListener("click", (e) => {
            if (e.target === backdrop) backdrop.classList.add("hidden");
        });
    });
}

// Copy text to clipboard with a friendly banner confirmation.
async function copyText(text, successMsg = "Copied ✓") {
    try {
        await navigator.clipboard.writeText(text);
        showBanner(successMsg, "ok");
    } catch {
        showBanner("Could not copy. Please select and copy manually.", "err");
    }
}

/* =========================================================
 * 2. API HELPER
 * ========================================================= */

// Wrapper around fetch() that attaches the Bearer token and handles 401/errors cleanly.
async function apiFetch(path, options = {}) {
    const token = localStorage.getItem(STORAGE_KEYS.token);
    const headers = {
        "Content-Type": "application/json",
        ...(options.headers || {}),
    };
    if (token) headers.Authorization = `Bearer ${token}`;

    const response = await fetch(path, { ...options, headers });
    if (response.status === 401 && path !== API_PATHS.login) {
        clearSessionAndRedirect();
        throw new Error("Session expired. Please log in again.");
    }

    const rawText = await response.text();
    let data = null;
    try {
        data = rawText ? JSON.parse(rawText) : null;
    } catch {
        data = rawText;
    }

    if (!response.ok) {
        let detail = `Request failed (${response.status})`;
        if (data && typeof data.detail === "string") {
            detail = data.detail;
        } else if (data && Array.isArray(data.detail) && data.detail.length > 0 && data.detail[0]?.msg) {
            detail = String(data.detail[0].msg).replace(/^Value error,\s*/i, "");
        }
        throw new Error(detail);
    }

    return data;
}

/* =========================================================
 * 3. AUTH (index.html)
 * ========================================================= */

// Initialize welcome page signup/login tabs and form submission.
function initWelcomePage() {
    if (localStorage.getItem(STORAGE_KEYS.token)) {
        window.location.replace("home.html");
        return;
    }

    let mode = "signup";
    const tabSignup = document.getElementById("tabSignup");
    const tabLogin = document.getElementById("tabLogin");
    const nameWrap = document.getElementById("nameWrap");
    const emailWrap = document.getElementById("emailWrap");
    const submitBtn = document.getElementById("authSubmitBtn");
    const form = document.getElementById("authForm");

    function setMode(nextMode) {
        mode = nextMode;
        const isSignup = mode === "signup";
        tabSignup.classList.toggle("active", isSignup);
        tabLogin.classList.toggle("active", !isSignup);
        tabSignup.setAttribute("aria-selected", String(isSignup));
        tabLogin.setAttribute("aria-selected", String(!isSignup));
        nameWrap.classList.toggle("hidden", !isSignup);
        emailWrap.classList.toggle("hidden", !isSignup);
        submitBtn.textContent = isSignup ? "Create account" : "Log in";
    }

    tabSignup.addEventListener("click", () => setMode("signup"));
    tabLogin.addEventListener("click", () => setMode("login"));

    form.addEventListener("submit", async (e) => {
        e.preventDefault();
        const name = document.getElementById("nameInput").value.trim();
        const username = document.getElementById("usernameInput").value.trim();
        const email = document.getElementById("emailInput").value.trim();
        const password = document.getElementById("passwordInput").value;

        if (mode === "signup") {
            if (!name) return showBanner("Please enter your name.", "err");
            if (!/^[A-Za-z0-9_]{3,32}$/.test(username)) {
                return showBanner("Username must be 3-32 letters, numbers, or underscores.", "err");
            }
            if (!password || password.length < 6) {
                return showBanner("Password must be at least 6 characters.", "err");
            }
        } else {
            if (!username) return showBanner("Please enter your username.", "err");
            if (!password) return showBanner("Please enter your password.", "err");
        }

        setButtonLoading(submitBtn, true, mode === "signup" ? "Creating..." : "Logging in...");
        try {
            if (mode === "signup") {
                const payload = { name, username, password };
                if (email) payload.email = email;
                await apiFetch(API_PATHS.register, {
                    method: "POST",
                    body: JSON.stringify(payload),
                });
            }

            const loginData = await apiFetch(API_PATHS.login, {
                method: "POST",
                body: JSON.stringify({ username, password }),
            });

            const token = loginData.access_token || loginData.token;
            saveSession(token, null);

            const me = await apiFetch(API_PATHS.me);
            saveSession(token, me);
            window.location.href = "home.html";
        } catch (err) {
            showBanner(err.message, "err");
        } finally {
            setButtonLoading(submitBtn, false);
        }
    });
}

/* =========================================================
 * 4. GROUPS & INVITES (home.html)
 * ========================================================= */

// Initialize home page with user greeting, incoming invites, group list, and modals.
function initHomePage() {
    if (!localStorage.getItem(STORAGE_KEYS.token)) {
        clearSessionAndRedirect();
        return;
    }

    bindModalClosers();
    refreshCurrentUser();

    document.getElementById("logoutBtn").addEventListener("click", clearSessionAndRedirect);
    document.getElementById("openCreateGroupBtn").addEventListener("click", () => setModalOpen("createGroupModal", true));
    document.getElementById("openJoinGroupBtn").addEventListener("click", () => setModalOpen("joinGroupModal", true));

    document.getElementById("createGroupForm").addEventListener("submit", handleCreateGroup);
    document.getElementById("joinGroupForm").addEventListener("submit", handleJoinGroup);

    loadIncomingInvites();
    loadGroups();
}

// Refresh user profile from /me so greeting and username stay current.
async function refreshCurrentUser() {
    const stored = getStoredUser();
    const greeting = document.getElementById("greeting");
    const sub = document.getElementById("usernameSub");
    greeting.textContent = stored && stored.name ? `Hi, ${stored.name}!` : "Hi!";
    if (stored && stored.username) sub.textContent = `@${stored.username}`;

    try {
        const me = await apiFetch(API_PATHS.me);
        saveSession(localStorage.getItem(STORAGE_KEYS.token), me);
        greeting.textContent = me && me.name ? `Hi, ${me.name}!` : "Hi!";
        if (me && me.username) sub.textContent = `@${me.username}`;
    } catch {
        // 401 already redirects; keep stored greeting for transient errors.
    }
}

// Fetch and render pending group invites for the current user.
async function loadIncomingInvites() {
    const listEl = document.getElementById("invitesList");
    const emptyEl = document.getElementById("invitesEmpty");
    listEl.textContent = "";

    try {
        const invites = await apiFetch(API_PATHS.incomingInvites);
        if (!invites || !invites.length) {
            emptyEl.classList.remove("hidden");
            return;
        }
        emptyEl.classList.add("hidden");

        invites.forEach((inv) => {
            const card = document.createElement("div");
            card.className = "settle-item";

            const title = document.createElement("div");
            title.style.fontWeight = "700";
            title.textContent = inv.group_name;

            const meta = document.createElement("div");
            meta.className = "muted small";
            meta.style.marginBottom = "8px";
            meta.textContent = `Invited by @${inv.invited_by_username}`;

            const actions = document.createElement("div");
            actions.className = "row row-equal";

            const acceptBtn = document.createElement("button");
            acceptBtn.type = "button";
            acceptBtn.className = "btn btn-sm";
            acceptBtn.textContent = "Accept";
            acceptBtn.addEventListener("click", () => handleInviteAction(inv.id, "accept", acceptBtn));

            const declineBtn = document.createElement("button");
            declineBtn.type = "button";
            declineBtn.className = "btn btn-outline btn-sm";
            declineBtn.textContent = "Decline";
            declineBtn.addEventListener("click", () => handleInviteAction(inv.id, "decline", declineBtn));

            actions.appendChild(acceptBtn);
            actions.appendChild(declineBtn);
            card.appendChild(title);
            card.appendChild(meta);
            card.appendChild(actions);
            listEl.appendChild(card);
        });
    } catch (err) {
        showBanner(err.message, "err");
    }
}

// Accept or decline an incoming group invite and refresh both invites and groups.
async function handleInviteAction(inviteId, action, btn) {
    setButtonLoading(btn, true, action === "accept" ? "Accepting..." : "Declining...");
    try {
        const path = action === "accept" ? API_PATHS.acceptInvite(inviteId) : API_PATHS.declineInvite(inviteId);
        await apiFetch(path, { method: "POST" });
        showBanner(action === "accept" ? "Joined group ✓" : "Invite declined ✓", "ok");
        await Promise.all([loadIncomingInvites(), loadGroups()]);
    } catch (err) {
        showBanner(err.message, "err");
    } finally {
        setButtonLoading(btn, false);
    }
}

// Fetch and render the user's groups with their net balance in each group.
async function loadGroups() {
    const listEl = document.getElementById("groupsList");
    const emptyEl = document.getElementById("groupsEmpty");
    listEl.textContent = "";

    try {
        const groups = await apiFetch(API_PATHS.groups);
        if (!groups || !groups.length) {
            emptyEl.classList.remove("hidden");
            return;
        }
        emptyEl.classList.add("hidden");

        const me = getStoredUser();
        const balancesByGroup = await Promise.all(
            groups.map(async (g) => {
                try {
                    const rows = await apiFetch(API_PATHS.balances(g.id));
                    const mine = Array.isArray(rows)
                        ? rows.find((r) => Number(r.user_id) === Number(me?.id))
                        : null;
                    return Number(mine?.net_paise ?? 0);
                } catch {
                    return null;
                }
            })
        );

        groups.forEach((group, idx) => {
            const card = document.createElement("button");
            card.type = "button";
            card.className = "group-card";

            const left = document.createElement("div");
            left.style.minWidth = "0";
            const nameEl = document.createElement("div");
            nameEl.className = "group-name";
            nameEl.textContent = group.name;
            left.appendChild(nameEl);

            const right = document.createElement("div");
            right.style.flexShrink = "0";
            const net = balancesByGroup[idx];
            if (net === null) {
                right.className = "bal-zero";
                right.textContent = "—";
            } else if (net > 0) {
                right.className = "bal-pos";
                right.textContent = `You get ${formatRupees(net)}`;
            } else if (net < 0) {
                right.className = "bal-neg";
                right.textContent = `You owe ${formatRupees(net)}`;
            } else {
                right.className = "bal-zero";
                right.textContent = "Settled";
            }

            card.appendChild(left);
            card.appendChild(right);
            card.addEventListener("click", () => {
                window.location.href = `group.html?id=${encodeURIComponent(group.id)}`;
            });
            listEl.appendChild(card);
        });
    } catch (err) {
        showBanner(err.message, "err");
    }
}

// Create a new group and refresh the list.
async function handleCreateGroup(e) {
    e.preventDefault();
    const input = document.getElementById("groupNameInput");
    const btn = document.getElementById("createGroupSubmit");
    const name = input.value.trim();

    if (!name) return showBanner("Please enter a group name.", "err");

    setButtonLoading(btn, true, "Creating...");
    try {
        await apiFetch(API_PATHS.groups, { method: "POST", body: JSON.stringify({ name }) });
        input.value = "";
        setModalOpen("createGroupModal", false);
        showBanner("Saved ✓", "ok");
        await loadGroups();
    } catch (err) {
        showBanner(err.message, "err");
    } finally {
        setButtonLoading(btn, false);
    }
}

// Join an existing group using its invite code.
async function handleJoinGroup(e) {
    e.preventDefault();
    const input = document.getElementById("inviteCodeInput");
    const btn = document.getElementById("joinGroupSubmit");
    const invite_code = input.value.trim();

    if (!invite_code) return showBanner("Please enter an invite code.", "err");

    setButtonLoading(btn, true, "Joining...");
    try {
        await apiFetch(API_PATHS.joinGroup, { method: "POST", body: JSON.stringify({ invite_code }) });
        input.value = "";
        setModalOpen("joinGroupModal", false);
        showBanner("Saved ✓", "ok");
        await loadGroups();
    } catch (err) {
        showBanner(err.message, "err");
    } finally {
        setButtonLoading(btn, false);
    }
}

/* =========================================================
 * 5. GROUP PAGE, INVITES & EXPENSES (group.html)
 * ========================================================= */

let activeGroupId = null;
let groupMembers = [];
let settleLinesForCopy = [];

// Initialize group page from ?id=... query parameter.
function initGroupPage() {
    if (!localStorage.getItem(STORAGE_KEYS.token)) {
        clearSessionAndRedirect();
        return;
    }

    const params = new URLSearchParams(window.location.search);
    activeGroupId = params.get("id");
    if (!activeGroupId) {
        window.location.replace("home.html");
        return;
    }

    bindModalClosers();

    document.getElementById("openExpenseBtn").addEventListener("click", () => setModalOpen("expenseModal", true));
    document.getElementById("inviteForm").addEventListener("submit", handleSendInvite);
    document.getElementById("copyCodeBtn").addEventListener("click", () => {
        const code = document.getElementById("groupCode").textContent;
        copyText(code, "Invite code copied ✓");
    });
    document.getElementById("copySummaryBtn").addEventListener("click", () => {
        if (!settleLinesForCopy.length) return showBanner("No pending balances to copy.", "err");
        copyText(settleLinesForCopy.join("\n"), "WhatsApp summary copied ✓");
    });

    document.getElementById("toggleMoreOptions").addEventListener("click", () => {
        document.getElementById("moreOptionsBox").classList.toggle("hidden");
    });
    document.getElementById("expSplitTypeSelect").addEventListener("change", renderCustomSplitRows);
    document.getElementById("expenseForm").addEventListener("submit", handleSaveExpense);

    loadGroupData();
}

// Send a group invite to a user by username (shows "User does not exist" on 404).
async function handleSendInvite(e) {
    e.preventDefault();
    const input = document.getElementById("inviteUsernameInput");
    const btn = document.getElementById("inviteSubmitBtn");
    const username = input.value.trim();

    if (!username) return showBanner("Please enter a username.", "err");

    setButtonLoading(btn, true, "Sending...");
    try {
        await apiFetch(API_PATHS.sendInvite(activeGroupId), {
            method: "POST",
            body: JSON.stringify({ username }),
        });
        input.value = "";
        showBanner(`Invite sent to @${username.toLowerCase()} ✓`, "ok");
    } catch (err) {
        showBanner(err.message, "err");
    } finally {
        setButtonLoading(btn, false);
    }
}

// Load group meta, members, expenses, and backend heap settle-up plan.
async function loadGroupData() {
    try {
        const [groups, members, expenses, transfers] = await Promise.all([
            apiFetch(API_PATHS.groups),
            apiFetch(API_PATHS.members(activeGroupId)),
            apiFetch(API_PATHS.expenses(activeGroupId)),
            apiFetch(API_PATHS.settleUp(activeGroupId)),
        ]);

        const currentGroup = (groups || []).find((g) => String(g.id) === String(activeGroupId));
        document.getElementById("groupTitle").textContent = currentGroup?.name || "Group";
        document.getElementById("groupCode").textContent = currentGroup?.invite_code || "----";

        groupMembers = members || [];
        populatePaidBySelect();
        renderCustomSplitRows();
        renderSettleList(transfers || []);
        renderExpensesList(expenses || []);
    } catch (err) {
        showBanner(err.message, "err");
    }
}

// Look up a member's readable name by user id.
function getMemberName(userId) {
    const match = groupMembers.find((m) => Number(m.user_id ?? m.id) === Number(userId));
    return match ? (match.name || match.username || `User ${userId}`) : `User ${userId}`;
}

// Fill the "Paid by" dropdown, defaulting to the logged-in user.
function populatePaidBySelect() {
    const sel = document.getElementById("expPaidBySelect");
    const me = getStoredUser();
    sel.textContent = "";

    groupMembers.forEach((m) => {
        const id = m.user_id ?? m.id;
        const opt = document.createElement("option");
        opt.value = String(id);
        const label = m.name || m.username || `User ${id}`;
        opt.textContent = me && Number(id) === Number(me.id) ? `${label} (Me)` : label;
        sel.appendChild(opt);
    });

    if (me && me.id) sel.value = String(me.id);
}

// Render the "Who pays whom" section with WhatsApp summary lines and Record Payment buttons.
function renderSettleList(transfers) {
    const listEl = document.getElementById("settleList");
    const emptyEl = document.getElementById("settleEmpty");
    listEl.textContent = "";
    settleLinesForCopy = [];

    if (!transfers.length) {
        emptyEl.classList.remove("hidden");
        return;
    }
    emptyEl.classList.add("hidden");

    transfers.forEach((t) => {
        const fromName = getMemberName(t.from_user);
        const toName = getMemberName(t.to_user);
        const amountText = formatRupees(t.amount_paise);
        const lineText = `${fromName} → ${toName} ${amountText}`;
        settleLinesForCopy.push(lineText);

        const item = document.createElement("div");
        item.className = "settle-item";

        const line = document.createElement("div");
        line.className = "settle-line";
        const who = document.createElement("span");
        who.textContent = `${fromName} → ${toName}`;
        const amt = document.createElement("span");
        amt.className = "bal-neg";
        amt.textContent = amountText;
        line.appendChild(who);
        line.appendChild(amt);

        const payBtn = document.createElement("button");
        payBtn.type = "button";
        payBtn.className = "btn btn-secondary btn-sm";
        payBtn.style.width = "100%";
        payBtn.textContent = "Record payment";
        payBtn.addEventListener("click", () => handleRecordPayment(t, payBtn));

        item.appendChild(line);
        item.appendChild(payBtn);
        listEl.appendChild(item);
    });
}

// Record a payment for a settlement line and refresh the group page.
async function handleRecordPayment(transfer, btn) {
    setButtonLoading(btn, true, "Recording...");
    try {
        await apiFetch(API_PATHS.payments(activeGroupId), {
            method: "POST",
            body: JSON.stringify({
                from_user: transfer.from_user,
                to_user: transfer.to_user,
                amount_paise: transfer.amount_paise,
            }),
        });
        showBanner("Saved ✓", "ok");
        await loadGroupData();
    } catch (err) {
        showBanner(err.message, "err");
    } finally {
        setButtonLoading(btn, false);
    }
}

// Render past expenses safely using textContent.
function renderExpensesList(expenses) {
    const listEl = document.getElementById("expensesList");
    const emptyEl = document.getElementById("expensesEmpty");
    listEl.textContent = "";

    if (!expenses.length) {
        emptyEl.classList.remove("hidden");
        return;
    }
    emptyEl.classList.add("hidden");

    expenses.forEach((exp) => {
        const row = document.createElement("div");
        row.className = "expense-item";

        const left = document.createElement("div");
        const desc = document.createElement("div");
        desc.style.fontWeight = "600";
        desc.textContent = exp.description;
        const meta = document.createElement("div");
        meta.className = "muted small";
        meta.textContent = `Paid by ${getMemberName(exp.paid_by)}`;
        left.appendChild(desc);
        left.appendChild(meta);

        const amt = document.createElement("div");
        amt.style.fontWeight = "700";
        amt.textContent = formatRupees(exp.amount_paise);

        row.appendChild(left);
        row.appendChild(amt);
        listEl.appendChild(row);
    });
}

// Build inputs for Exact (₹) or Percent (%) split modes under "More options".
function renderCustomSplitRows() {
    const type = document.getElementById("expSplitTypeSelect").value;
    const container = document.getElementById("customSplitRows");
    const hint = document.getElementById("splitHint");
    container.textContent = "";
    hint.textContent = "";

    if (type === "equal") return;

    hint.textContent = type === "exact"
        ? "Exact ₹ amounts must add up to the total."
        : "Percentages must add up to 100%.";

    groupMembers.forEach((m) => {
        const id = m.user_id ?? m.id;
        const row = document.createElement("div");
        row.className = "split-row";

        const label = document.createElement("span");
        label.textContent = m.name || m.username || `User ${id}`;

        const input = document.createElement("input");
        input.type = "number";
        input.min = "0";
        input.step = "0.01";
        input.inputMode = "decimal";
        input.placeholder = type === "exact" ? "₹ 0.00" : "%";
        input.dataset.userId = String(id);
        input.className = "custom-split-input";

        row.appendChild(label);
        row.appendChild(input);
        container.appendChild(row);
    });
}

// Validate and submit a new expense to the backend.
async function handleSaveExpense(e) {
    e.preventDefault();
    const descInput = document.getElementById("expDescInput");
    const amtInput = document.getElementById("expAmountInput");
    const paidBySel = document.getElementById("expPaidBySelect");
    const splitType = document.getElementById("expSplitTypeSelect").value;
    const btn = document.getElementById("expenseSubmitBtn");

    const description = descInput.value.trim();
    const amount_paise = rupeesToPaise(amtInput.value);

    if (!description) return showBanner("Please enter an expense description.", "err");
    if (amount_paise === null || amount_paise <= 0) {
        return showBanner("Enter a positive amount with up to 2 decimal places.", "err");
    }

    const payload = {
        description,
        amount_paise,
        paid_by: Number(paidBySel.value),
        split_type: splitType === "equal" ? "equal" : "custom",
    };

    if (splitType === "exact") {
        const inputs = [...document.querySelectorAll(".custom-split-input")];
        const splits = [];
        for (const el of inputs) {
            const share = el.value.trim() === "" ? 0 : rupeesToPaise(el.value);
            if (share === null) {
                return showBanner("Exact shares must be non-negative with up to 2 decimal places.", "err");
            }
            splits.push({ user_id: Number(el.dataset.userId), share_paise: share });
        }
        const sum = splits.reduce((acc, s) => acc + s.share_paise, 0);
        if (sum !== amount_paise) {
            return showBanner(`Exact amounts must total ${formatRupees(amount_paise)}.`, "err");
        }
        payload.splits = splits;
    } else if (splitType === "percent") {
        const inputs = [...document.querySelectorAll(".custom-split-input")];
        const percents = [];
        for (const el of inputs) {
            const bps = percentToBasisPoints(el.value);
            if (bps === null) {
                return showBanner("Percentages must be between 0 and 100 with up to 2 decimals.", "err");
            }
            percents.push({ user_id: Number(el.dataset.userId), bps });
        }
        const bpsSum = percents.reduce((acc, p) => acc + p.bps, 0);
        if (bpsSum !== 10000) {
            return showBanner("Percentages must total exactly 100%.", "err");
        }
        // Integer-only math using basis points (100% = 10000 bps).
        // Any leftover paisa goes to the first members in order (matches divmod rule).
        const baseShares = percents.map((p) => ({
            user_id: p.user_id,
            share_paise: Math.floor((amount_paise * p.bps) / 10000),
            active: p.bps > 0,
        }));
        let remainder = amount_paise - baseShares.reduce((acc, s) => acc + s.share_paise, 0);
        for (let i = 0; i < baseShares.length && remainder > 0; i += 1) {
            if (baseShares[i].active) {
                baseShares[i].share_paise += 1;
                remainder -= 1;
            }
        }
        payload.splits = baseShares.map(({ user_id, share_paise }) => ({ user_id, share_paise }));
    }

    setButtonLoading(btn, true, "Saving...");
    try {
        await apiFetch(API_PATHS.expenses(activeGroupId), {
            method: "POST",
            body: JSON.stringify(payload),
        });
        descInput.value = "";
        amtInput.value = "";
        document.getElementById("expSplitTypeSelect").value = "equal";
        document.getElementById("moreOptionsBox").classList.add("hidden");
        renderCustomSplitRows();
        setModalOpen("expenseModal", false);
        showBanner("Saved ✓", "ok");
        await loadGroupData();
    } catch (err) {
        showBanner(err.message, "err");
    } finally {
        setButtonLoading(btn, false);
    }
}

/* =========================================================
 * 6. BOOTSTRAP
 * ========================================================= */

// Route to the initializer for the current HTML page.
document.addEventListener("DOMContentLoaded", () => {
    const page = document.body.dataset.page;
    if (page === "welcome") initWelcomePage();
    if (page === "home") initHomePage();
    if (page === "group") initGroupPage();
});