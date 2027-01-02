const fs = require("fs");
const path = require("path");
const { transporter, isConfigured } = require("../config/mailer");
const { isProd, mailFrom, clientUrl, resendKey, brevoKey } = require("../config/env");
const otpEmail = require("../templates/otpEmail");
const inviteEmail = require("../templates/inviteEmail");

const MAIN_LOGO_PATH = path.resolve(__dirname, "../../../client/client/public/main logo.png");

function getLogoAttachment() {
  if (!fs.existsSync(MAIN_LOGO_PATH)) return [];
  return [
    {
      filename: "kharcha-club-logo.png",
      path: MAIN_LOGO_PATH,
      cid: "kharchaclub-logo",
    },
  ];
}

async function verifyMailer() {
  if (resendKey || brevoKey) return { ok: true };
  if (!isConfigured) return { ok: false, reason: "SMTP not set; emails will print in this console" };
  try {
    await transporter.verify();
    return { ok: true };
  } catch (err) {
    return { ok: false, reason: err.message };
  }
}

async function send(to, { subject, text, html }) {
  if (resendKey || brevoKey) {
    // Email image proxies cannot reach a local Vite server.
    const logoUrl = isProd ? clientUrl + "/main%20logo.png"
      : "https://raw.githubusercontent.com/hb7002/Expense-Splitter/bfe93375fed3ed2a7ee4c06208fdfde66148f416/client/client/public/main%20logo.png";
    const content = html.replaceAll("cid:kharchaclub-logo", logoUrl);
    const url = resendKey ? "https://api.resend.com/emails" : "https://api.brevo.com/v3/smtp/email";
    const auth = resendKey ? { Authorization: "Bearer " + resendKey } : { "api-key": brevoKey };
    const payload = resendKey
      ? { from: mailFrom, to: [to], subject, text, html: content }
      : { sender: { name: "Kharcha Club", email: mailFrom }, to: [{ email: to }], subject, textContent: text, htmlContent: content };
    const response = await fetch(url, {
      method: "POST",
      headers: { ...auth, "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      redirect: "error",
      signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) {
      console.error("Email API rejected delivery", response.status);
      throw new Error("Email delivery failed");
    }
    return;
  }
  await transporter.sendMail({
    from: mailFrom,
    to,
    subject,
    text,
    html,
    attachments: getLogoAttachment(),
  });
}

async function sendOtpEmail({ to, name, otp, purpose }) {
  if (!isConfigured) {
    if (isProd) throw new Error("Email service is not configured");
    console.log(`[dev] OTP for ${to} (${purpose}): ${otp}`);
    return;
  }
  await send(to, otpEmail({ name, otp, purpose }));
}

async function sendInviteEmail({ to, inviterName, groupName, link }) {
  if (!isConfigured) {
    if (isProd) throw new Error("Email service is not configured");
    console.log(`[dev] Invite for ${to}: ${link}`);
    return;
  }
  await send(to, inviteEmail({ inviterName, groupName, link }));
}
async function sendMail({ to, subject, text, html }) {
  if (!isConfigured) {
    if (isProd) throw new Error("Email service is not configured");
    console.log(`[dev] Email to ${to}: ${subject}\n${text}`);
    return;
  }
  await send(to, { subject, text, html });
}

module.exports = { verifyMailer, sendOtpEmail, sendInviteEmail,sendMail };