CREATE TABLE IF NOT EXISTS users (
  id CHAR(36) PRIMARY KEY,
  name VARCHAR(60) NOT NULL,
  email VARCHAR(254) NOT NULL UNIQUE,
  password_hash VARCHAR(200) NOT NULL
);

-- Existing email-only accounts need no backfill. A number is a login alias only.
CREATE TABLE IF NOT EXISTS mobile_logins (
  user_id CHAR(36) PRIMARY KEY,
  mobile VARCHAR(13) NOT NULL UNIQUE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS google_logins (
  google_id VARCHAR(255) PRIMARY KEY,
  user_id CHAR(36) NOT NULL UNIQUE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash CHAR(64) PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  expires_at BIGINT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS `groups` (
  id CHAR(36) PRIMARY KEY,
  owner_id CHAR(36) NOT NULL,
  name VARCHAR(60) NOT NULL,
  category VARCHAR(16) NOT NULL,
  created_at BIGINT NOT NULL,
  FOREIGN KEY (owner_id) REFERENCES users(id)
);

-- The creator has an account. Friends can be named without inviting or emailing them.
CREATE TABLE IF NOT EXISTS members (
  id CHAR(36) PRIMARY KEY,
  group_id CHAR(36) NOT NULL,
  user_id CHAR(36),
  name VARCHAR(60) NOT NULL,
  position_in_group INTEGER NOT NULL,
  UNIQUE (group_id, position_in_group),
  UNIQUE (group_id, id),
  FOREIGN KEY (group_id) REFERENCES `groups`(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id)
);

-- Reserved for expense entry in week 2. Store money as whole paise.
CREATE TABLE IF NOT EXISTS expenses (
  id CHAR(36) PRIMARY KEY,
  group_id CHAR(36) NOT NULL,
  paid_by CHAR(36) NOT NULL,
  description VARCHAR(180) NOT NULL,
  amount_paise BIGINT NOT NULL CHECK (amount_paise > 0),
  created_at BIGINT NOT NULL,
  UNIQUE (group_id, id),
  FOREIGN KEY (group_id, paid_by) REFERENCES members(group_id, id)
);

CREATE TABLE IF NOT EXISTS splits (
  group_id CHAR(36) NOT NULL,
  expense_id CHAR(36) NOT NULL,
  member_id CHAR(36) NOT NULL,
  amount_paise BIGINT NOT NULL CHECK (amount_paise >= 0),
  PRIMARY KEY (expense_id, member_id),
  FOREIGN KEY (group_id, expense_id) REFERENCES expenses(group_id, id) ON DELETE CASCADE,
  FOREIGN KEY (group_id, member_id) REFERENCES members(group_id, id)
);
