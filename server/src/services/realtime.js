const prisma = require("../config/db");

const MAX_CONNECTIONS_PER_USER = 8;
const clients = new Map();

function addClient(userId, res) {
  let set = clients.get(userId);
  if (!set) clients.set(userId, (set = new Set()));
  while (set.size >= MAX_CONNECTIONS_PER_USER) {
    const oldest = set.values().next().value;
    set.delete(oldest);
    oldest.end();
  }
  set.add(res);
  return () => {
    set.delete(res);
    if (set.size === 0) clients.delete(userId);
  };
}

function stream(req, res) {
  res.set({
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
  res.flushHeaders();
  res.write("retry: 3000\n\n");
  res.write("event: ready\ndata: {}\n\n");

  const remove = addClient(req.user.id, res);
  const ping = setInterval(() => res.write(": ping\n\n"), 25_000);
  res.on("close", () => {
    clearInterval(ping);
    remove();
  });
}

function send(userIds, event) {
  const payload = `event: change\ndata: ${JSON.stringify(event)}\n\n`;
  for (const id of new Set(userIds)) {
    for (const res of clients.get(id) || []) res.write(payload);
  }
}

const broadcast = (event) => send([...clients.keys()], event);

async function memberUserIds(groupId) {
  try {
    const rows = await prisma.member.findMany({ where: { groupId }, select: { userId: true } });
    return rows.map((r) => r.userId).filter(Boolean);
  } catch {
    return [];
  }
}

async function notifyUserGroups(userId) {
  try {
    const mine = await prisma.member.findMany({ where: { userId }, select: { groupId: true } });
    for (const { groupId } of mine) send(await memberUserIds(groupId), { type: "group", groupId });
  } catch {

  }
}

const UUID_PATH = /\/groups\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:\/|$)/i;

async function autoNotify(req, res, next) {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();

  const path = req.originalUrl.split("?")[0];
  const groupId = path.match(UUID_PATH)?.[1]?.toLowerCase() || null;

  const before = groupId ? await memberUserIds(groupId) : [];

  res.on("finish", async () => {
    if (res.statusCode >= 400) return;
    try {
      const actor = req.user?.id;
      const isInvite = /\/invites(\/|$)/.test(path);

      if (groupId) {
        const now = await memberUserIds(groupId).catch(() => []);
        send([...before, ...now], { type: "group", groupId });

        if (isInvite && req.method === "POST" && typeof req.body?.email === "string") {
          const u = await prisma.user.findUnique({ where: { email: req.body.email.trim().toLowerCase() }, select: { id: true } });
          if (u) send([u.id], { type: "invites" });
        }
        if (isInvite && req.method === "DELETE") broadcast({ type: "invites" });
      } else if (isInvite) {

        broadcast({ type: "invites" });
        if (actor) await notifyUserGroups(actor);
      } else if (req.method === "POST" && /\/groups\/?$/.test(path) && actor) {
        send([actor], { type: "group", groupId: null });
      } else if (/\/users\/me\/upi\/?$/.test(path) && actor) {
        await notifyUserGroups(actor);
      }
    } catch {

    }
  });

  next();
}

module.exports = { stream, send, broadcast, autoNotify, notifyUserGroups };