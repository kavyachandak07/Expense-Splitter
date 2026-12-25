
// SplitUp frontend: plain JavaScript, no build step.
const app = document.getElementById("app");
const logoutButton = document.getElementById("logout");
let token = localStorage.getItem("token");

// Read an input by its id.
function val(id) {
  return document.getElementById(id).value;
}

// Make text safe to put inside HTML.
function esc(text) {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function toast(message) {
  const box = document.getElementById("toast");
  box.textContent = message;
  box.classList.add("show");
  setTimeout(() => box.classList.remove("show"), 2500);
}

// Talk to the backend.
async function api(path, method = "GET", body) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = "Bearer " + token;

  const response = await fetch("/api" + path, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });

  const data = await response.json().catch(() => ({}));

  if (response.status === 401 && token) logout();

  if (!response.ok) {
    let message = "Something went wrong";
    if (typeof data.detail === "string") message = data.detail;
    else if (Array.isArray(data.detail)) {
      message = "Please check what you typed";
    }
    throw new Error(message);
  }

  return data;
}

function logout() {
  if (token) api("/logout", "POST").catch(() => {});
  token = null;
  localStorage.removeItem("token");
  route();
}

logoutButton.onclick = logout;

document.getElementById("home").onclick = () => {
  location.hash = "";
};

window.addEventListener("hashchange", route);

// ---------------------------------------------------------- login

function showAuth() {
  logoutButton.hidden = true;
  let mode = "login";

  app.innerHTML = `
    <div class="card">
      <h2>Welcome to SplitUp</h2>
      <p class="muted">
        Split room, mess and trip expenses without the awkward maths.
      </p>

      <div class="tabs">
        <button id="tab-login" class="on" type="button">Log in</button>
        <button id="tab-signup" type="button">Sign up</button>
      </div>

      <form id="auth-form">
        <div id="name-box" hidden>
          <label for="name">Name</label>
          <input id="name" autocomplete="name">
        </div>

        <label for="email">Email</label>
        <input id="email" type="email" autocomplete="email" required>

        <label for="password">Password (at least 6 characters)</label>
        <input
          id="password"
          type="password"
          autocomplete="current-password"
          required
        >

        <button id="submit" type="submit">Log in</button>
      </form>
    </div>`;

  function setMode(newMode) {
    mode = newMode;
    document.getElementById("name-box").hidden = mode === "login";

    document.getElementById("tab-login").className =
      mode === "login" ? "on" : "";

    document.getElementById("tab-signup").className =
      mode === "signup" ? "on" : "";

    document.getElementById("submit").textContent =
      mode === "login" ? "Log in" : "Create account";

    document.getElementById("password").autocomplete =
      mode === "login" ? "current-password" : "new-password";

    document.getElementById("name").required = mode === "signup";
  }

  document.getElementById("tab-login").onclick = () => setMode("login");
  document.getElementById("tab-signup").onclick = () => setMode("signup");

  document.getElementById("auth-form").onsubmit = async (event) => {
    event.preventDefault();

    const email = val("email");
    const password = val("password");

    try {
      if (mode === "signup") {
        await api("/signup", "POST", {
          name: val("name"),
          email,
          password,
        });
      }

      const data = await api("/login", "POST", { email, password });
      token = data.token;
      localStorage.setItem("token", token);
      route();
    } catch (error) {
      toast(error.message);
    }
  };
}

// ------------------------------------------------------ group list

async function showGroups() {
  logoutButton.hidden = false;
  const groups = await api("/groups");

  app.innerHTML = `
    <div class="card">
      <h2>Your groups</h2>
      <div id="group-list">
        ${
          groups.length === 0
            ? '<p class="muted">No groups yet. Make one below.</p>'
            : ""
        }

        ${groups.map((g) => `
          <div class="group" data-id="${g.id}">
            <strong>${esc(g.name)}</strong>
            <span class="muted">
              ${g.members} member${g.members === 1 ? "" : "s"}
            </span>
          </div>
        `).join("")}
      </div>
    </div>

    <div class="card">
      <h2>New group</h2>
      <div class="row">
        <input id="group-name" placeholder="Room 214" aria-label="Group name">
        <button id="create" type="button">Create</button>
      </div>
    </div>

    <div class="card">
      <h2>Join a group</h2>
      <div class="row">
        <input
          id="invite-code"
          placeholder="Invite code"
          aria-label="Invite code"
        >
        <button id="join" type="button">Join</button>
      </div>
    </div>`;

  document.querySelectorAll(".group").forEach((box) => {
    box.onclick = () => {
      location.hash = "#/group/" + box.dataset.id;
    };
  });

  document.getElementById("create").onclick = async () => {
    const name = val("group-name").trim();

    if (!name) {
      toast("Enter a group name");
      return;
    }

    try {
      const group = await api("/groups", "POST", { name });
      location.hash = "#/group/" + group.id;
    } catch (error) {
      toast(error.message);
    }
  };

  document.getElementById("join").onclick = async () => {
    const code = val("invite-code").trim();

    if (!code) {
      toast("Enter an invite code");
      return;
    }

    try {
      const group = await api("/groups/join", "POST", { code });
      location.hash = "#/group/" + group.id;
    } catch (error) {
      toast(error.message);
    }
  };
}

// ---------------------------------------------------------- group page

// Money is stored in whole paise to avoid decimal calculations.
function rupees(paise) {
  const amount = Math.abs(paise) / 100;

  return "₹" + amount.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

// Convert a value such as "12.50" into paise.
function toPaise(text) {
  const match = String(text)
    .trim()
    .match(/^(\d+)(?:\.(\d{1,2}))?$/);

  if (!match) return null;

  const whole = parseInt(match[1], 10) * 100;
  const fraction = parseInt((match[2] || "").padEnd(2, "0") || "0", 10);

  return whole + fraction;
}

async function showGroup(groupId) {
  logoutButton.hidden = false;

  const me = await api("/me");
  const group = await api("/groups/" + groupId);
  const expenses = await api("/groups/" + groupId + "/expenses");
  const money = await api("/groups/" + groupId + "/balances");

  const names = {};

  group.members.forEach((m) => {
    names[m.id] = m.name;
  });

  // Display each person's balance.
  const balanceLines = group.members.map((m) => {
    const paise = money.balances[m.id] || 0;

    if (paise > 0) {
      return `
        <div>
          ${esc(m.name)}
          <strong class="pos">is owed ${rupees(paise)}</strong>
        </div>`;
    }

    if (paise < 0) {
      return `
        <div>
          ${esc(m.name)}
          <strong class="neg">owes ${rupees(paise)}</strong>
        </div>`;
    }

    return `
      <div>
        ${esc(m.name)}
        <span class="muted">is settled up</span>
      </div>`;
  });

  // Display the suggested Settle-Up payments.
  const planLines = money.plan.map((step, i) => `
    <div class="row plan">
      <span>
        ${esc(names[step.from])} pays ${esc(names[step.to])}
        <strong>${rupees(step.amount_paise)}</strong>
      </span>
      <button class="ghost pay" data-i="${i}" type="button">
        Mark paid
      </button>
    </div>`);

  // Display existing expenses.
  const expenseLines = expenses.map((e) => `
    <div class="expense">
      <div>
        <strong>${esc(e.description)}</strong> ${rupees(e.amount_paise)}
        <div class="muted">
          ${esc(names[e.paid_by])} paid, split ${esc(e.split_type)}
        </div>
      </div>
      <button class="ghost del" data-id="${e.id}" type="button">
        Delete
      </button>
    </div>`);

  // Inputs used for exact and percentage splits.
  const people = (kind) => group.members.map((m) => `
    <div class="row person">
      <label for="${kind}-${m.id}">${esc(m.name)}</label>
      <input
        id="${kind}-${m.id}"
        inputmode="decimal"
        placeholder="${kind === "pct" ? "%" : "₹"}"
      >
    </div>`).join("");

  app.innerHTML = `
    <div class="card">
      <h2>${esc(group.name)}</h2>
      <p class="muted">
        Invite code: <strong>${esc(group.invite_code)}</strong>
      </p>
    </div>

    <div class="card">
      <h2>Balances</h2>
      ${balanceLines.join("")}
    </div>

    <div class="card">
      <h2>Settle up</h2>
      ${
        planLines.length
          ? planLines.join("")
          : '<p class="muted">Nothing to pay. Everyone is settled.</p>'
      }
      <button class="ghost" id="copy-summary" type="button">
        Copy summary for WhatsApp
      </button>
    </div>

    <div class="card">
      <h2>Add an expense</h2>

      <label for="desc">What was it for?</label>
      <input id="desc" placeholder="Dinner">

      <label for="amount">Amount (₹)</label>
      <input id="amount" inputmode="decimal" placeholder="300">

      <label for="paid-by">Paid by</label>
      <select id="paid-by">
        ${group.members.map((m) => `
          <option value="${m.id}" ${m.id === me.id ? "selected" : ""}>
            ${esc(m.name)}
          </option>
        `).join("")}
      </select>

      <div class="tabs">
        <button id="s-equal" class="on" type="button">Equal</button>
        <button id="s-exact" type="button">Exact</button>
        <button id="s-percent" type="button">Percent</button>
      </div>

      <div id="f-equal">
        <p class="muted">Split equally between:</p>
        ${group.members.map((m) => `
          <label class="check">
            <input type="checkbox" id="eq-${m.id}" checked>
            ${esc(m.name)}
          </label>
        `).join("")}
      </div>

      <div id="f-exact" hidden>
        <p class="muted">
          How much does each person owe? (must add up to the total)
        </p>
        ${people("ex")}
      </div>

      <div id="f-percent" hidden>
        <p class="muted">
          What percent does each person pay? (must add up to 100)
        </p>
        ${people("pct")}
      </div>

      <button id="add-expense" type="button">Add expense</button>
    </div>

    <div class="card">
      <h2>Expenses</h2>
      ${
        expenseLines.length
          ? expenseLines.join("")
          : '<p class="muted">No expenses yet.</p>'
      }
    </div>

    <button class="ghost" id="back" type="button">Back to groups</button>`;

  // Switch tabs without losing what the user has typed.
  let splitType = "equal";

  function pickType(type) {
    splitType = type;

    ["equal", "exact", "percent"].forEach((t) => {
      document.getElementById("s-" + t).className =
        t === type ? "on" : "";

      document.getElementById("f-" + t).hidden = t !== type;
    });
  }

  ["equal", "exact", "percent"].forEach((t) => {
    document.getElementById("s-" + t).onclick = () => pickType(t);
  });

  // Add a new expense.
  document.getElementById("add-expense").onclick = async () => {
    const amount = toPaise(val("amount"));

    if (amount === null || amount <= 0) {
      return toast("Enter the amount like 250 or 99.50");
    }

    const body = {
      description: val("desc"),
      amount_paise: amount,
      paid_by: parseInt(val("paid-by"), 10),
      split_type: splitType,
      participants: [],
      values: null,
    };

    if (splitType === "equal") {
      body.participants = group.members
        .filter((m) => document.getElementById("eq-" + m.id).checked)
        .map((m) => m.id);
    } else {
      const prefix = splitType === "exact" ? "ex-" : "pct-";
      body.values = {};

      for (const m of group.members) {
        const text = val(prefix + m.id);

        if (text.trim() === "") continue;

        const number = toPaise(text);

        if (number === null) {
          return toast("Check the number for " + m.name);
        }

        body.values[m.id] = number;
      }
    }

    try {
      await api("/groups/" + groupId + "/expenses", "POST", body);
      toast("Expense added");
      showGroup(groupId);
    } catch (error) {
      toast(error.message);
    }
  };

  // Delete an expense.
  document.querySelectorAll(".del").forEach((button) => {
    button.onclick = async () => {
      if (!confirm("Delete this expense?")) return;

      try {
        await api("/expenses/" + button.dataset.id, "DELETE");
        showGroup(groupId);
      } catch (error) {
        toast(error.message);
      }
    };
  });

  // Record a payment from the Settle-Up plan.
  document.querySelectorAll(".pay").forEach((button) => {
    button.onclick = async () => {
      const step = money.plan[button.dataset.i];

      try {
        await api("/groups/" + groupId + "/settlements", "POST", {
          from_user: step.from,
          to_user: step.to,
          amount_paise: step.amount_paise,
        });

        toast("Payment recorded");
        showGroup(groupId);
      } catch (error) {
        toast(error.message);
      }
    };
  });

  // Copy the Settle-Up summary for WhatsApp.
  document.getElementById("copy-summary").onclick = async () => {
    const text = summaryText(group.name, names, money.plan);

    try {
      await navigator.clipboard.writeText(text);
      toast("Copied. Paste it in your WhatsApp group");
    } catch (error) {
      toast("Could not copy on this browser");
    }
  };

  document.getElementById("back").onclick = () => {
    location.hash = "";
  };
}

// Create the text copied by the WhatsApp summary button.
function summaryText(groupName, names, plan) {
  if (plan.length === 0) {
    return "SplitUp - " + groupName + "\nEveryone is settled up.";
  }

  const lines = plan.map(
    (step) =>
      names[step.from] +
      " pays " +
      names[step.to] +
      " " +
      rupees(step.amount_paise)
  );

  return "SplitUp - " + groupName + "\nTo settle up:\n" + lines.join("\n");
}

// -------------------------------------------------------------- router

async function route() {
  if (!token) {
    showAuth();
    return;
  }

  try {
    const match = location.hash.match(/^#\/group\/(\d+)$/);

    if (match) {
      await showGroup(match[1]);
    } else {
      await showGroups();
    }
  } catch (error) {
    toast(error.message);
  }
}

route();
