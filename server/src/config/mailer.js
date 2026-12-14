// Nodemailer connection to Gmail 
const nodemailer = require("nodemailer");
const { smtp } = require("./env");

const isConfigured = Boolean(smtp.host && smtp.user && smtp.pass);

const transporter = isConfigured
  ? nodemailer.createTransport({
      host: smtp.host,
      port: smtp.port,
      secure: smtp.port === 465,
      auth: { user: smtp.user, pass: smtp.pass },
    })
  : null;

module.exports = { transporter, isConfigured };