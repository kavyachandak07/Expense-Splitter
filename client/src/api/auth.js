// MOCK API — swap these bodies for real fetch() calls to FastAPI once the database is ready.
// The pages only talk to these three functions, so nothing else will need to change.

const taken = new Set(["ammu", "admin", "test"]);      // pretend these usernames already exist
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// later: GET /auth/check-username?username=...
export async function isUsernameTaken(username) {
  await wait(400);
  return taken.has(username.toLowerCase());
}

// later: POST /auth/signup  (backend returns 409 if the username exists)
export async function signUp({ email, username, password }) {
  await wait(600);
  if (taken.has(username.toLowerCase())) {
    const err = new Error("Username already exists");
    err.field = "username";
    throw err;
  }
  taken.add(username.toLowerCase());
  return { username };
}

// later: POST /auth/login  (identifier = email or username)
export async function signIn({ identifier, password }) {
  await wait(600);
  return { username: identifier };
}
