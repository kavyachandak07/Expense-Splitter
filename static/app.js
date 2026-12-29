// Send a request to our server. Returns the reply, or throws its error message.
async function api(path, data) {
  const options = data
    ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) }
    : {};
  const response = await fetch(path, options);
  const reply = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(typeof reply.detail === "string" ? reply.detail : "Something went wrong");
    error.status = response.status;
    throw error;
  }
  return reply;
}

const message = document.getElementById("message");

// Show either the login forms (user is null) or the logged-in view.
function show(user) {
  message.textContent = "";
  document.getElementById("logged-out").hidden = Boolean(user);
  document.getElementById("logged-in").hidden = !user;
  // textContent, not innerHTML: a name is shown as text and never run as code.
  document.getElementById("user-name").textContent = user ? user.name : "";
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

document.getElementById("logout").addEventListener("click", async () => {
  try {
    await api("/api/logout", {});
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
start();
