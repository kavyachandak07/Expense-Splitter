import { useEffect, useState } from "react";
import { getReminderPref, setReminderPref } from "../../api/reminders";
import { useToast } from "../Toast";

export default function ReminderToggle() {
  const toast = useToast();
  const [on, setOn] = useState(null);
  const [failed, setFailed] = useState("");
  const [busy, setBusy] = useState(false);

  function load() {
    setFailed("");
    getReminderPref()
      .then((r) => setOn(!!r.monthlyReminder))
      .catch((err) => {
        setOn(null);
        setFailed(err?.message || "Could not load this setting.");
      });
  }

  useEffect(() => {
    load();
  }, []);

  async function flip() {
    if (on === null || busy) return;
    setBusy(true);
    try {
      const r = await setReminderPref(!on);
      setOn(!!r.monthlyReminder);
      toast?.success(r.monthlyReminder ? "Monthly reminder is on." : "Monthly reminder is off.");
    } catch (err) {
      toast?.error(err.message || "Could not change this setting.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="pf-switch-row">
      <p>
        Once a month (in the first days) we email you who you need to pay and who needs to pay you, across all your groups. No email if everything is settled.
        {failed && (
          <>
            <br />
            <strong style={{ color: "#c0392b" }}>{failed}</strong>{" "}
            <button type="button" className="btn link" onClick={load}>
              Try again
            </button>
          </>
        )}
      </p>
      <button type="button" role="switch" aria-checked={!!on} aria-label="Monthly reminder email" className={`pf-switch${on ? " on" : ""}`} onClick={flip} disabled={on === null || busy}>
        <span />
      </button>
    </div>
  );
}