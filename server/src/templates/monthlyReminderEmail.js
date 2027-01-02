function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]
  );
}

const inr = (paise) =>
  "₹" +
  (paise / 100).toLocaleString("en-IN", {
    minimumFractionDigits: paise % 100 ? 2 : 0,
    maximumFractionDigits: 2,
  });

function monthlyReminderEmail({ user, toPay = [], toReceive = [], urls }) {
  const sum = (list) => list.reduce((total, item) => total + item.amount, 0);
  const safeName = escapeHtml(user.name);
  const safeAppUrl = escapeHtml(urls.app);
  const safeUnsubUrl = escapeHtml(urls.unsubscribe);

  const renderSection = ({ title, badgeColor, badgeBg, amountColor, verb, list }) => {
    if (!list.length) return "";
    const rows = list
      .map(
        (item, idx) => `
          <tr>
            <td style="padding:10px 0;${idx > 0 ? "border-top:1px solid #ebe7f7;" : ""}">
              <div style="font-size:14px;color:#17201d;line-height:1.4;">
                ${escapeHtml(verb)} <b>${escapeHtml(item.person)}</b>
              </div>
              <div style="font-size:12px;color:#6b7280;margin-top:2px;">
                ${escapeHtml(item.group)}
              </div>
            </td>
            <td style="padding:10px 0 10px 12px;text-align:right;vertical-align:middle;white-space:nowrap;font-size:15px;font-weight:700;color:${amountColor};${idx > 0 ? "border-top:1px solid #ebe7f7;" : ""}">
              ${inr(item.amount)}
            </td>
          </tr>`
      )
      .join("");

    return `
      <div style="padding:16px;border-radius:14px;background:#f8f7fc;border:1px solid #e5e1f5;margin-bottom:16px;">
        <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="margin-bottom:8px;">
          <tr>
            <td>
              <span style="display:inline-block;padding:3px 9px;border-radius:999px;background:${badgeBg};color:${badgeColor};font-size:11px;font-weight:700;letter-spacing:0.04em;text-transform:uppercase;">
                ${escapeHtml(title)}
              </span>
            </td>
            <td style="text-align:right;font-size:16px;font-weight:800;color:${amountColor};white-space:nowrap;">
              ${inr(sum(list))}
            </td>
          </tr>
        </table>
        <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse:collapse;">
          ${rows}
        </table>
      </div>`;
  };

  const paySection = renderSection({
    title: "You need to pay",
    badgeColor: "#b91c1c",
    badgeBg: "#fef2f2",
    amountColor: "#b91c1c",
    verb: "Pay",
    list: toPay,
  });

  const receiveSection = renderSection({
    title: "You will receive",
    badgeColor: "#0f766e",
    badgeBg: "#eef8f6",
    amountColor: "#0f766e",
    verb: "From",
    list: toReceive,
  });

  const html = `
    <div style="margin:0;padding:28px 16px;background:#f4f3fa;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#17201d;">
      <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:18px;overflow:hidden;border:1px solid #e3dff2;box-shadow:0 12px 30px rgba(46,26,107,0.08);">
        <tr>
          <td style="background:linear-gradient(135deg,#2e1a6b 0%,#442992 100%);padding:26px 24px;text-align:center;color:#ffffff;">
            <img src="cid:kharchaclub-logo" alt="Kharcha Club" width="80" height="80" style="display:block;margin:0 auto 12px;border-radius:50%;border:2px solid rgba(251,191,36,0.55);" />
            <div style="font-size:21px;font-weight:800;letter-spacing:0.3px;">Kharcha Club</div>
            <div style="font-size:13px;color:#fde68a;margin-top:4px;font-weight:600;">Apna group, apna hisaab.</div>
          </td>
        </tr>
        <tr>
          <td style="padding:28px 26px 24px;">
            <div style="display:inline-block;padding:4px 10px;border-radius:999px;background:#eef8f6;color:#0f766e;font-size:12px;font-weight:700;margin-bottom:12px;">
              MONTHLY CHECK-IN
            </div>
            <h1 style="margin:0 0 10px;font-size:21px;line-height:1.3;color:#17201d;">
              Your monthly money check-in
            </h1>
            <p style="margin:0 0 20px;font-size:15px;line-height:1.6;color:#4a5568;">
              Hi <b>${safeName}</b>, here is a quick summary of your pending settlements across your groups.
            </p>

            ${paySection}
            ${receiveSection}

            <div style="text-align:center;margin:24px 0 8px;">
              <a href="${safeAppUrl}" style="display:inline-block;background:#0f766e;color:#ffffff;font-size:15px;font-weight:700;padding:13px 26px;border-radius:10px;text-decoration:none;box-shadow:0 6px 16px rgba(15,118,110,0.28);">
                Open Kharcha Club
              </a>
            </div>
          </td>
        </tr>
        <tr>
          <td style="padding:16px 26px;background:#faf9fd;border-top:1px solid #edeaf7;font-size:12px;line-height:1.5;color:#6b7280;text-align:center;">
            You get this once a month. <a href="${safeUnsubUrl}" style="color:#0f766e;font-weight:600;text-decoration:underline;">Stop these emails</a> (or turn them off in Profile).
          </td>
        </tr>
      </table>
    </div>`;

  const text = [
    `Kharcha Club — Apna group, apna hisaab.`,
    ``,
    `Hi ${user.name}, here is your monthly money check-in.`,
    toPay.length
      ? `\nYou need to pay (${inr(sum(toPay))}):\n` +
        toPay.map((x) => `- ${x.person} (${x.group}): ${inr(x.amount)}`).join("\n")
      : "",
    toReceive.length
      ? `\nYou will receive (${inr(sum(toReceive))}):\n` +
        toReceive.map((x) => `- ${x.person} (${x.group}): ${inr(x.amount)}`).join("\n")
      : "",
    `\nOpen the app: ${urls.app}`,
    `Stop these emails: ${urls.unsubscribe}`,
  ].join("\n");

  return {
    subject: "Your Kharcha Club monthly reminder",
    html,
    text,
  };
}

module.exports = monthlyReminderEmail;
