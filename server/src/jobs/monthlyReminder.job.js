const cron = require("node-cron");
const { runMonthlyReminders } = require("../services/reminder.service");

const SCHEDULE = process.env.REMINDER_CRON || "0 9 * * *";
const FORCE = process.env.REMINDER_FORCE === "1";

const run = () =>
  runMonthlyReminders({ force: FORCE })
    .then((r) => (!r.outsideWindow || FORCE) && console.log("Monthly reminders:", JSON.stringify(r)))
    .catch((e) => console.error("Monthly reminders failed:", e.message));

function startMonthlyReminderJob() {
  if (!process.env.CRON_SECRET) return console.warn("Monthly reminders are OFF: set CRON_SECRET in .env to turn them on");
  if (!cron.validate(SCHEDULE)) return console.warn(`Monthly reminders are OFF: REMINDER_CRON "${SCHEDULE}" is not a valid schedule`);
  cron.schedule(SCHEDULE, run, { timezone: "Asia/Kolkata" });
  if (!process.env.REMINDER_CRON) setTimeout(run, 20000);
  console.log(`Monthly reminders: scheduled "${SCHEDULE}" (India time)${FORCE ? " [TEST MODE: forced]" : ""}`);
}

module.exports = { startMonthlyReminderJob };