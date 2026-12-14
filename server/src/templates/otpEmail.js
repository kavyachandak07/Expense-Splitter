function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]
  );
}

const CONTENT = {
  VERIFY_EMAIL: { subject: "Your Expense Splitter verification code", action: "verify your email" },
  RESET_PASSWORD: { subject: "Your Expense Splitter password reset code", action: "reset your password" },
};

function otpEmail({ name, otp, purpose }) {
  const { subject, action } = CONTENT[purpose];

  return {
    subject,
    text: `Hi ${name},\n\nYour code to ${action} is ${otp}.\nIt expires in 10 minutes.\n\nIf you didn't request this, ignore this email.`,
    html: `
      <div style="font-family:Arial,sans-serif;max-width:420px">
        <p>Hi ${escapeHtml(name)},</p>
        <p>Your code to ${action} is:</p>
        <p style="font-size:28px;font-weight:bold;letter-spacing:6px">${otp}</p>
        <p>It expires in 10 minutes. Don't share it with anyone.</p>
        <p style="color:#888">If you didn't request this, you can ignore this email.</p>
      </div>`,
  };
}

module.exports = otpEmail;