function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]
  );
}

const CONTENT = {
  VERIFY_EMAIL: {
    subject: "Your Kharcha Club verification code",
    badge: "EMAIL VERIFICATION",
    heading: "Verify your email address",
    action: "verify your email",
  },
  RESET_PASSWORD: {
    subject: "Your Kharcha Club password reset code",
    badge: "PASSWORD RESET",
    heading: "Reset your password",
    action: "reset your password",
  },
};

function otpEmail({ name, otp, purpose }) {
  const { subject, badge, heading, action } = CONTENT[purpose];
  const safeName = escapeHtml(name);
  const safeOtp = escapeHtml(otp);

  return {
    subject,
    text: `Kharcha Club — Apna group, apna hisaab.\n\nHi ${name},\n\nYour code to ${action} is ${otp}.\nIt expires in 10 minutes. Don't share it with anyone.\n\nIf you didn't request this, you can safely ignore this email.`,
    html: `
      <div style="margin:0;padding:28px 16px;background:#f4f3fa;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#17201d;">
        <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width:500px;margin:0 auto;background:#ffffff;border-radius:18px;overflow:hidden;border:1px solid #e3dff2;box-shadow:0 12px 30px rgba(46,26,107,0.08);">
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
                ${badge}
              </div>
              <h1 style="margin:0 0 10px;font-size:21px;line-height:1.3;color:#17201d;">
                ${heading}
              </h1>
              <p style="margin:0 0 18px;font-size:15px;line-height:1.6;color:#4a5568;">
                Hi <b>${safeName}</b>, use the one-time code below to ${action}:
              </p>

              <div style="margin:18px 0 20px;padding:18px 16px;border-radius:14px;background:#f8f7fc;border:1.5px dashed #c4b5fd;text-align:center;">
                <div style="font-size:32px;font-weight:800;letter-spacing:8px;color:#2e1a6b;font-family:'Courier New',monospace;">
                  ${safeOtp}
                </div>
              </div>

              <p style="margin:0;font-size:13px;line-height:1.6;color:#6b7280;">
                This code expires in <b>10 minutes</b>. For your security, never share it with anyone.
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding:16px 26px;background:#faf9fd;border-top:1px solid #edeaf7;font-size:12px;line-height:1.5;color:#6b7280;text-align:center;">
              If you didn’t request this, you can safely ignore this email.
            </td>
          </tr>
        </table>
      </div>`,
  };
}

module.exports = otpEmail;