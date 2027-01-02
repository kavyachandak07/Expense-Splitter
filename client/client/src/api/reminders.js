import { api } from "./http";

export const getReminderPref = () => api("/users/me/reminders");
export const setReminderPref = (monthlyReminder) => api("/users/me/reminders", { method: "PUT", body: { monthlyReminder } });