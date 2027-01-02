
import nodemailer from "nodemailer";
import { env } from "../config/env.js";

interface SendVerificationEmailInput {
  email: string;
  token: string;
}

export async function sendVerificationEmail(
  input: SendVerificationEmailInput,
): Promise<void> {
  // Do not attempt email delivery without SMTP configuration.
  if (!env.IS_EMAIL_CONFIGURED) {
    if (env.NODE_ENV === "development") {
      const verificationUrl = new URL(
        "/verify-email",
        env.APP_BASE_URL,
      );

      verificationUrl.searchParams.set("token", input.token);

      console.log("Development verification link:");
      console.log(verificationUrl.toString());

      return;
    }

    throw new Error("Email service is not configured.");
  }

  // Construct the verification link.
  const verificationUrl = new URL(
    "/verify-email",
    env.APP_BASE_URL,
  );

  verificationUrl.searchParams.set("token", input.token);

  // Configure the SMTP transporter.
  const transporter = nodemailer.createTransport({
    host: env.SMTP_HOST!,
    port: env.SMTP_PORT,
    secure: env.SMTP_PORT === 465,
    auth: {
      user: env.SMTP_USER!,
      pass: env.SMTP_PASSWORD!,
    },
  });

  // Send the verification email.
  await transporter.sendMail({
    from: env.EMAIL_FROM!,
    to: input.email,
    subject: "Verify your Expense Splitter account",
    text: `
Welcome to Expense Splitter!

Please verify your IIT Roorkee email address by opening this link:

${verificationUrl.toString()}

This link expires in 30 minutes.

If you did not create this account, you can ignore this email.
    `.trim(),

    html: `
      <h2>Welcome to Expense Splitter!</h2>
      <p>Please verify your IIT Roorkee email address.</p>
      <p>
        <a href="${verificationUrl.toString()}">
          Verify Email Address
        </a>
      </p>
      <p>This link expires in 30 minutes.</p>
      <p>If you did not create this account, you can ignore this email.</p>
    `,
  });
}

interface SendSettlementNotificationInput {
  receiverEmail: string;
  receiverName: string;
  payerName: string;
  amount: number;
  groupId: string;
}

export async function sendSettlementNotification(
  input: SendSettlementNotificationInput,
): Promise<void> {
  if (!env.IS_EMAIL_CONFIGURED) {
    console.log(
      `Settlement notification skipped: email is not configured for ${input.receiverEmail}`,
    );
    return;
  }

  const transporter = nodemailer.createTransport({
    host: env.SMTP_HOST!,
    port: env.SMTP_PORT,
    secure: env.SMTP_PORT === 465,
    auth: {
      user: env.SMTP_USER!,
      pass: env.SMTP_PASSWORD!,
    },
  });

  const amountInRupees = (input.amount / 100).toFixed(2);

  await transporter.sendMail({
    from: env.EMAIL_FROM!,
    to: input.receiverEmail,
    subject: "New settlement request - Expense Splitter",
    text: `
Hi ${input.receiverName},

${input.payerName} has requested a settlement of ₹${amountInRupees}.

Please log in to Expense Splitter and approve or reject this request.

Group ID: ${input.groupId}
    `.trim(),
    html: `
      <h2>New Settlement Request</h2>
      <p>Hi ${input.receiverName},</p>
      <p>
        <strong>${input.payerName}</strong> has requested a settlement
        of <strong>₹${amountInRupees}</strong>.
      </p>
      <p>Please log in to Expense Splitter and approve or reject this request.</p>
    `,
  });
}