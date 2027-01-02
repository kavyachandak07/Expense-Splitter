const service = require("../services/reminder.service");
const { badRequest } = require("../utils/HttpError");

exports.get = async (req, res) => res.json(await service.getReminderPref(req.user.id));

exports.set = async (req, res) => {
  if (typeof req.body?.monthlyReminder !== "boolean") throw badRequest("monthlyReminder must be true or false");
  res.json(await service.setReminderPref(req.user.id, req.body.monthlyReminder));
};

exports.unsubscribe = async (req, res) => {
  const userId = service.verifyUnsubscribeToken(req.query.token);
  const page = (title, text) =>
    `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><body style="font-family:Arial,sans-serif;background:#faf8ff;color:#1f1a4d;display:grid;place-items:center;min-height:100vh;margin:0"><div style="background:#fff;border:1px solid #e3dcf8;border-radius:20px;padding:32px;max-width:380px;text-align:center"><h2 style="margin:0 0 8px;color:#5b3fd0">${title}</h2><p>${text}</p></div></body>`;
  if (!userId) return res.status(400).type("html").send(page("Link not valid", "This link is not valid any more. You can turn reminders off in your Profile."));
  await service.setReminderPref(userId, false);
  res.type("html").send(page("You are unsubscribed", "You will not get monthly reminder emails. You can turn them back on in your Profile."));
};

exports.runJob = async (req, res) => {
  if (!process.env.CRON_SECRET || req.get("x-cron-secret") !== process.env.CRON_SECRET) return res.status(401).json({ error: "Not allowed" });
  res.json(await service.runMonthlyReminders({ force: req.query.force === "1" }));
};