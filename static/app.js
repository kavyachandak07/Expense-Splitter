// Send a request to our server. Returns the reply, or throws its error message.
async function api(path, data, method = data ? "POST" : "GET") {
  const options = { method };
  if (data) {
    options.headers = { "Content-Type": "application/json" };
    options.body = JSON.stringify(data);
  }
  const response = await fetch(path, options);
  const reply = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(typeof reply.detail === "string" ? reply.detail : "Something went wrong");
    error.status = response.status;
    throw error;
  }
  return reply;
}

const byId = (id) => document.getElementById(id);
const message = byId("message");
let currentUser = null;

// The page address says what to show: "#group/3" is group 3, nothing is the list.
function groupIdFromAddress() {
  const match = location.hash.match(/^#group\/(\d+)$/);
  return match ? match[1] : null;
}

function listItem(content) {
  const li = document.createElement("li");
  li.append(content); // append() treats strings as plain text, never as code
  return li;
}

async function showPage() {
  const id = groupIdFromAddress();
  byId("home-view").hidden = Boolean(id);
  byId("group-view").hidden = true;
  try {
    if (id) {
      const group = await api("/api/groups/" + id);
      if (id !== groupIdFromAddress()) return; // the user has moved on
      byId("group-name").textContent = group.name;
      byId("invite-code").textContent = group.invite_code;
      byId("member-list").replaceChildren(
        ...group.members.map((m) => listItem(`${m.name} (@${m.username})`)));
      byId("group-view").hidden = false;
      await showMoney(group, currentUser.id);
    } else {
      const groups = await api("/api/groups");
      byId("group-list").replaceChildren(...groups.map((g) => {
        const link = document.createElement("a");
        link.href = "#group/" + g.id;
        link.textContent = g.name;
        return listItem(link);
      }));
      byId("no-groups").hidden = groups.length > 0;
    }
  } catch (error) {
    if (error.status === 401) show(null);
    else message.textContent = error.message;
  }
}

window.addEventListener("hashchange", () => {
  message.textContent = "";
  if (!byId("logged-in").hidden) showPage();
});

// Show either the login forms (user is null) or the logged-in view.
function show(user) {
  currentUser = user;
  message.textContent = "";
  document.getElementById("logged-out").hidden = Boolean(user);
  document.getElementById("logged-in").hidden = !user;
  // textContent, not innerHTML: a name is shown as text and never run as code.
  document.getElementById("user-name").textContent = user ? user.name : "";
  if (user) showPage();
}

// Create or join a group, then open it.
function handleGroupForm(id, path) {
  byId(id).addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.target;
    message.textContent = "";
    try {
      const group = await api(path, Object.fromEntries(new FormData(form)));
      form.reset();
      location.hash = "group/" + group.id;
    } catch (error) {
      message.textContent = error.message;
    }
  });
}

function handleForm(id, path) {
  document.getElementById(id).addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.target;
    try {
      show(await api(path, Object.fromEntries(new FormData(form))));
      form.reset();
    } catch (error) {
      message.textContent = error.message;
    }
  });
}

handleForm("login-form", "/api/login");
handleForm("signup-form", "/api/signup");
handleGroupForm("create-form", "/api/groups");
handleGroupForm("join-form", "/api/groups/join");

document.getElementById("logout").addEventListener("click", async () => {
  try {
    await api("/api/logout", {});
    // Leave nothing from this account on screen for the next person.
    history.replaceState(null, "", location.pathname);
    byId("group-list").replaceChildren();
    byId("member-list").replaceChildren();
    byId("balance-list").replaceChildren();
    byId("expense-list").replaceChildren();
    byId("plan-list").replaceChildren();
    byId("payment-list").replaceChildren();
    show(null);
  } catch (error) {
    message.textContent = error.message;
  }
});

async function start() {
  try {
    show(await api("/api/me"));
  } catch (error) {
    show(null);
    if (error.status !== 401) message.textContent = "Cannot reach the server.";
  }
}
// Start once every script has loaded (expenses.js comes after this one).
window.addEventListener("DOMContentLoaded", start);
