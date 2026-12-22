const fs = require("fs");
const path = require("path");
const { transporter, isConfigured } = require("../config/mailer");
const { isProd, mailFrom } = require("../config/env");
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
  if (!isConfigured) return { ok: false, reason: "SMTP not set; emails will print in this console" };
  try {
    await transporter.verify();
    return { ok: true };
  } catch (err) {
    return { ok: false, reason: err.message };
  }
}

async function send(to, { subject, text, html }) {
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

module.exports = { verifyMailer, sendOtpEmail, sendInviteEmail };