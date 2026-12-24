
const app = document.getElementById("app");
const logoutButton = document.getElementById("logout");
let token = localStorage.getItem("token");

function val(id) {
  return document.getElementById(id).value;
}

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
    else if (Array.isArray(data.detail)) message = "Please check what you typed";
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

// Login and signup screen
function showAuth() {
  logoutButton.hidden = true;
  let mode = "login";

  app.innerHTML = `
    <div class="card">
      <h2>Welcome to SplitUp</h2>
      <p class="muted">Split room, mess and trip expenses without the awkward maths.</p>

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
        <input id="password" type="password" autocomplete="current-password" required>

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

// Group list and group creation/joining
async function showGroups() {
  logoutButton.hidden = false;
  const groups = await api("/groups");

  app.innerHTML = `
    <div class="card">
      <h2>Your groups</h2>
      <div id="group-list">
        ${groups.length === 0
          ? '<p class="muted">No groups yet. Make one below.</p>'
          : ""}
        ${groups.map((g) => `
          <div class="group" data-id="${g.id}">
            <strong>${esc(g.name)}</strong>
            <span class="muted">${g.members} member${g.members === 1 ? "" : "s"}</span>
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
        <input id="invite-code" placeholder="Invite code" aria-label="Invite code">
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

// Group details screen
async function showGroup(groupId) {
  logoutButton.hidden = false;
  const group = await api("/groups/" + groupId);

  app.innerHTML = `
    <div class="card">
      <h2>${esc(group.name)}</h2>
      <p class="muted">Invite code: <strong>${esc(group.invite_code)}</strong></p>
      <p class="muted">Members: ${group.members.map((m) => esc(m.name)).join(", ")}</p>
    </div>

    <div class="card">
      <p class="muted">Expenses and balances will be added in the next step.</p>
    </div>

    <button class="ghost" id="back" type="button">Back to groups</button>`;

  document.getElementById("back").onclick = () => {
    location.hash = "";
  };
}

// Page navigation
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
