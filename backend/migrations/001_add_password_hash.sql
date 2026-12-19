-- Run once on databases created before authentication was added.
-- Existing users have NULL hashes and need an administrator-managed password
-- reset before login; this milestone does not include a password-reset flow.
ALTER TABLE `users`
  ADD COLUMN `password_hash` VARCHAR(255) NULL AFTER `email`;
