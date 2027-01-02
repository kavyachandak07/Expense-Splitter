const crypto = require("crypto");
const monthlyReminderEmail = require("../templates/monthlyReminderEmail");

const SEND_WINDOW_DAYS = 3;
const MAX_PER_RUN = 150;

const monthKey = (d) => d.toISOString().slice(0, 7);

const sign = (userId) => crypto.createHmac("sha256", process.env.CRON_SECRET || "").update(String(userId)).digest("hex").slice(0, 32);
const unsubscribeToken = (userId) => `${userId}.${sign(userId)}`;
function verifyUnsubscribeToken(token = "") {
  const [userId, sig] = String(token).split(".");
  if (!userId || !sig || !process.env.CRON_SECRET) return null;
  const good = sign(userId);
  const a = Buffer.from(sig), b = Buffer.from(good);
  return a.length === b.length && crypto.timingSafeEqual(a, b) ? userId : null;
}

async function buildSummary(userId, deps) {
  const memberships = await deps.prisma.member.findMany({ where: { userId }, select: { groupId: true, group: { select: { name: true } } } });
  const toPay = [], toReceive = [];
  for (const m of memberships) {
    let plan;
    try {
      plan = await deps.getSettlePlan(userId, m.groupId);
    } catch {
      continue;
    }
    const mine = (await deps.prisma.member.findFirst({ where: { groupId: m.groupId, userId }, select: { id: true } }))?.id;
    for (const t of plan.mine) {
      if (t.fromMemberId === mine) toPay.push({ group: m.group.name, person: t.toName, amount: t.amount });
      else toReceive.push({ group: m.group.name, person: t.fromName, amount: t.amount });
    }
  }
  return { toPay, toReceive };
}

function renderEmail(user, { toPay, toReceive }, urls) {
  return monthlyReminderEmail({ user, toPay, toReceive, urls });
}

function defaultDeps() {
  return {
    prisma: require("../config/db"),
    getSettlePlan: require("./settlement.service").getSettlePlan,
    sendMail: require("./mail.service").sendMail,
  };
}

async function runMonthlyReminders({ now = new Date(), force = false, deps = defaultDeps() } = {}) {
  const result = { month: monthKey(now), sent: 0, skipped: 0, failed: 0, outsideWindow: false };
  if (!process.env.CRON_SECRET) throw new Error("CRON_SECRET is not set");
  if (!force && now.getUTCDate() > SEND_WINDOW_DAYS) return { ...result, outsideWindow: true };

  const users = await deps.prisma.user.findMany({
    where: { monthlyReminder: true, OR: [{ lastReminderMonth: null }, { lastReminderMonth: { not: result.month } }] },
    select: { id: true, name: true, email: true },
    take: MAX_PER_RUN,
  });

  const appUrl = process.env.CLIENT_URL || "http://localhost:5173";
  const serverUrl = process.env.SERVER_URL || "http://localhost:5000";

  for (const u of users) {
    try {
      const summary = await buildSummary(u.id, deps);
      if (summary.toPay.length || summary.toReceive.length) {
        const mail = renderEmail(u, summary, { app: appUrl, unsubscribe: `${serverUrl}/api/reminders/unsubscribe?token=${unsubscribeToken(u.id)}` });
        await deps.sendMail({ to: u.email, subject: "Your Kharcha Club monthly reminder", html: mail.html, text: mail.text });
        result.sent++;
      } else {
        result.skipped++;
      }
      await deps.prisma.user.update({ where: { id: u.id }, data: { lastReminderMonth: result.month } });
    } catch (err) {
      result.failed++;
      console.error("Monthly reminder failed for a user:", err.message);
    }
  }
  return result;
}

async function setReminderPref(userId, enabled, prisma = require("../config/db")) {
  await prisma.user.update({ where: { id: userId }, data: { monthlyReminder: !!enabled } });
  return { monthlyReminder: !!enabled };
}
async function getReminderPref(userId, prisma = require("../config/db")) {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { monthlyReminder: true } });
  return { monthlyReminder: u ? u.monthlyReminder : true };
}

module.exports = { runMonthlyReminders, verifyUnsubscribeToken, unsubscribeToken, setReminderPref, getReminderPref, SEND_WINDOW_DAYS };