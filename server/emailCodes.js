import { createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import nodemailer from 'nodemailer';

const actions = { signup: 'create your account', login: 'log in', reset: 'reset your password' };
const lifetime = 10 * 60 * 1000;
const resendDelay = 60 * 1000;

export function createMailer(env, previewDirectory) {
  const { SMTP_HOST: host, SMTP_USER: user, SMTP_PASSWORD: pass, SMTP_FROM: from } = env;
  const port = Number(env.SMTP_PORT || 587);
  const transport = host && user && pass && from && nodemailer.createTransport({
    host, port, secure: port === 465, requireTLS: true, auth: { user, pass },
    connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 15000,
    disableFileAccess: true, disableUrlAccess: true,
  });
  return {
    mode(email) {
      if (previewDirectory && email.endsWith('.test')) return 'preview';
      return transport ? 'smtp' : null;
    },
    async send(email, purpose, code) {
      const subject = 'SplitTab code to ' + actions[purpose];
      const text = 'Use ' + code + ' to ' + actions[purpose] + ' on SplitTab.\n\n' +
        'This code expires in 10 minutes. Never share it. If you did not request it, ignore this email.';
      if (this.mode(email) === 'preview') {
        // Only reserved .test addresses, in dev, outside the web root. Never log codes.
        await mkdir(previewDirectory, { recursive: true, mode: 0o700 });
        await writeFile(join(previewDirectory, purpose + '.txt'), 'To: ' + email + '\n' + subject + '\n\n' + text,
          { mode: 0o600 });
        return;
      }
      await transport.sendMail({ from, to: { address: email }, subject, text });
    },
  };
}

// Single-process, short-lived challenges. A restart invalidates all outstanding codes.
export function createEmailCodes(mailer, now = Date.now) {
  const secret = randomBytes(32);
  const codes = new Map();
  const digest = (id, code) => createHmac('sha256', secret).update(id + ':' + code).digest();
  const key = (email, purpose) => purpose + ':' + email;

  async function issue(email, purpose, account) {
    const mode = mailer?.mode(email);
    if (!mode) return { status: 503, error: 'Email delivery is not configured on this server. No code was sent.' };
    const timestamp = now();
    for (const [id, item] of codes) if (item.expires <= timestamp) codes.delete(id);
    const id = key(email, purpose);
    const previous = codes.get(id);
    if (previous && previous.resendAt > timestamp) {
      return { status: 429, error: 'Please wait a minute before requesting another code.' };
    }
    const code = String(randomInt(1000000)).padStart(6, '0');
    const challenge = randomBytes(24).toString('hex');
    const entry = {
      challenge, account, hash: digest(challenge, code), attempts: 5,
      expires: timestamp + lifetime, resendAt: timestamp + resendDelay,
    };
    codes.set(id, entry);
    // Unknown addresses get an indistinguishable challenge but no usable code.
    if (account) {
      try {
        await mailer.send(email, purpose, code);
      } catch {
        if (codes.get(id) === entry) codes.delete(id);
        return { status: 503, error: 'Email delivery failed. Please try again later.' };
      }
    }
    return { challenge, purpose, email, preview: mode === 'preview', retryAfter: 60 };
  }

  function find({ email, purpose, challenge }) {
    if (typeof email !== 'string' || typeof purpose !== 'string' || !Object.hasOwn(actions, purpose)) return;
    const entry = codes.get(key(email, purpose));
    if (entry && entry.challenge === challenge && entry.expires > now()) return entry;
  }

  return {
    issue,
    resend(data) {
      const entry = find(data);
      if (!entry) return { status: 400, error: 'This request expired. Please start again.' };
      return issue(data.email, data.purpose, entry.account);
    },
    take(data) {
      const entry = find(data);
      if (!entry || entry.attempts <= 0) return null;
      entry.attempts--;
      if (typeof data.code !== 'string' || !/^\d{6}$/.test(data.code) ||
          !timingSafeEqual(entry.hash, digest(entry.challenge, data.code))) return null;
      // Consume before any asynchronous work, including password hashing.
      codes.delete(key(data.email, data.purpose));
      return entry.account;
    },
    invalidate(email) {
      for (const purpose of Object.keys(actions)) codes.delete(key(email, purpose));
    },
  };
}
