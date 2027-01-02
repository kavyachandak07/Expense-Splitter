const nodemailer = require("nodemailer");
const { smtp, resendKey, brevoKey } = require("./env");

const hasSmtp = Boolean(smtp.host && smtp.user && smtp.pass);

const isConfigured = Boolean(resendKey || brevoKey || hasSmtp);
const transporter = hasSmtp && !resendKey && !brevoKey
  ? nodemailer.createTransport({
      host: smtp.host,
      port: smtp.port,
      secure: smtp.port === 465,
      auth: { user: smtp.user, pass: smtp.pass },
    })
  : null;

module.exports = { transporter, isConfigured };