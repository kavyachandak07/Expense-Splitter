function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]
  );
}

function inviteEmail({ inviterName, groupName, link }) {
  const clean = (value) => String(value).replace(/\s+/g, " ").trim();
  const inviter = clean(inviterName);
  const group = clean(groupName);

  return {
    subject: `${inviter} invited you to "${group}" on Expense Splitter`,
        text: `${inviter} invited you to join "${group}" on Expense Splitter.\n\nSign up or log in with this email address, then open your invitations to accept:\n${link}\n\nThis link expires in 7 days. If you don't know ${inviter}, ignore this email.`,
    html: `
      <div style="font-family:Arial,sans-serif;max-width:460px">
        <p><b>${escapeHtml(inviter)}</b> invited you to join <b>${escapeHtml(group)}</b> on Expense Splitter.</p>
        <p>Sign up or log in with this email address, then accept the invitation from your inbox.</p>
        <p><a href="${escapeHtml(link)}" style="background:#0f6e56;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none;display:inline-block">Accept invite</a></p>
        <p style="color:#888">This link expires in 7 days. If you don't know ${escapeHtml(inviter)}, ignore this email.</p>
      </div>`,
  };
}

module.exports = inviteEmail;