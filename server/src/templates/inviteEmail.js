function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]
  );
}

function inviteEmail({ inviterName, groupName, link }) {
  const clean = (value) => String(value).replace(/\s+/g, " ").trim();
  const inviter = clean(inviterName);
  const group = clean(groupName);
  const safeInviter = escapeHtml(inviter);
  const safeGroup = escapeHtml(group);
  const safeLink = escapeHtml(link);

  return {
    subject: `${inviter} invited you to "${group}" on Kharcha Club`,
    text: `Kharcha Club — Apna group, apna hisaab.\n\n${inviter} invited you to join "${group}".\n\nSign up or log in with this email address, then open your invitations to accept:\n${link}\n\nThis link expires in 7 days. If you don't know ${inviter}, you can safely ignore this email.`,
    html: `
      <div style="margin:0;padding:28px 16px;background:#f4f3fa;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#17201d;">
        <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:18px;overflow:hidden;border:1px solid #e3dff2;box-shadow:0 12px 30px rgba(46,26,107,0.08);">
          <tr>
            <td style="background:linear-gradient(135deg,#2e1a6b 0%,#442992 100%);padding:28px 24px;text-align:center;color:#ffffff;">
              <img src="cid:kharchaclub-logo" alt="Kharcha Club" width="84" height="84" style="display:block;margin:0 auto 12px;border-radius:50%;border:2px solid rgba(251,191,36,0.55);" />
              <div style="font-size:21px;font-weight:800;letter-spacing:0.3px;">Kharcha Club</div>
              <div style="font-size:13px;color:#fde68a;margin-top:4px;font-weight:600;">Apna group, apna hisaab.</div>
            </td>
          </tr>
          <tr>
            <td style="padding:28px 26px 24px;">
              <div style="display:inline-block;padding:4px 10px;border-radius:999px;background:#eef8f6;color:#0f766e;font-size:12px;font-weight:700;margin-bottom:12px;">
                GROUP INVITATION
              </div>
              <h1 style="margin:0 0 10px;font-size:21px;line-height:1.3;color:#17201d;">
                ${safeInviter} invited you to join a group
              </h1>
              <p style="margin:0 0 18px;font-size:15px;line-height:1.6;color:#4a5568;">
                You’ve been invited to track shared bills, split expenses fairly, and settle up in a tap with <b>${safeInviter}</b>.
              </p>

              <div style="padding:14px 16px;border-radius:12px;background:#f8f7fc;border:1px solid #e5e1f5;margin-bottom:22px;">
                <div style="font-size:11px;text-transform:uppercase;letter-spacing:0.06em;color:#6b7280;font-weight:700;">Group Name</div>
                <div style="font-size:17px;font-weight:700;color:#2e1a6b;margin-top:3px;">${safeGroup}</div>
              </div>

              <div style="text-align:center;margin:24px 0;">
                <a href="${safeLink}" style="display:inline-block;background:#0f766e;color:#ffffff;font-size:15px;font-weight:700;padding:13px 26px;border-radius:10px;text-decoration:none;box-shadow:0 6px 16px rgba(15,118,110,0.28);">
                  Accept Invite &amp; Join Group
                </a>
              </div>

              <p style="margin:0 0 8px;font-size:13px;line-height:1.5;color:#6b7280;">
                Sign up or log in with this email address, then accept the invitation from your inbox.
              </p>
              <p style="margin:0;font-size:12px;line-height:1.5;color:#9ca3af;word-break:break-all;">
                Button not working? Copy this link: <a href="${safeLink}" style="color:#0f766e;">${safeLink}</a>
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding:16px 26px;background:#faf9fd;border-top:1px solid #edeaf7;font-size:12px;line-height:1.5;color:#6b7280;text-align:center;">
              This invitation expires in <b>7 days</b>. If you don’t know ${safeInviter}, you can safely ignore this email.
            </td>
          </tr>
        </table>
      </div>`,
  };
}

module.exports = inviteEmail;