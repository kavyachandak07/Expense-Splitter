-- Expense Splitter Database Schema (MySQL 8+)
-- All monetary amounts are stored as integer paise (1 INR = 100 paise)
-- to eliminate floating-point rounding errors.

CREATE DATABASE IF NOT EXISTS expense_splitter
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE expense_splitter;

-- 1. Users
CREATE TABLE IF NOT EXISTS users (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(150) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- 2. Groups (named expense_groups because GROUPS is a reserved keyword in MySQL 8+)
CREATE TABLE IF NOT EXISTS expense_groups (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  description VARCHAR(255) NULL,
  created_by INT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_groups_created_by
    FOREIGN KEY (created_by) REFERENCES users(id)
    ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB;

-- 3. Group Members (many-to-many join between expense_groups and users)
CREATE TABLE IF NOT EXISTS group_members (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  group_id INT UNSIGNED NOT NULL,
  user_id INT UNSIGNED NOT NULL,
  role ENUM('ADMIN', 'MEMBER') NOT NULL DEFAULT 'MEMBER',
  joined_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_group_user (group_id, user_id),
  INDEX idx_gm_user (user_id),
  CONSTRAINT fk_gm_group
    FOREIGN KEY (group_id) REFERENCES expense_groups(id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_gm_user
    FOREIGN KEY (user_id) REFERENCES users(id)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB;

-- 4. Expenses (all monetary values in integer paise)
CREATE TABLE IF NOT EXISTS expenses (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  group_id INT UNSIGNED NOT NULL,
  paid_by INT UNSIGNED NOT NULL,
  description VARCHAR(255) NOT NULL,
  amount_paise BIGINT NOT NULL,
  split_type ENUM('EQUAL', 'EXACT', 'PERCENTAGE') NOT NULL DEFAULT 'EQUAL',
  expense_date DATE NOT NULL DEFAULT (CURRENT_DATE),
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_exp_group (group_id),
  INDEX idx_exp_paid_by (paid_by),
  CONSTRAINT chk_amount_positive CHECK (amount_paise > 0),
  CONSTRAINT fk_exp_group
    FOREIGN KEY (group_id) REFERENCES expense_groups(id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_exp_paid_by
    FOREIGN KEY (paid_by) REFERENCES users(id)
    ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB;

-- 5. Expense Splits (individual member share in integer paise)
CREATE TABLE IF NOT EXISTS expense_splits (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  expense_id INT UNSIGNED NOT NULL,
  user_id INT UNSIGNED NOT NULL,
  share_paise BIGINT NOT NULL,
  percentage_bps INT UNSIGNED NULL COMMENT 'Optional basis points (100.00% = 10000) for PERCENTAGE splits',
  UNIQUE KEY uq_expense_user (expense_id, user_id),
  INDEX idx_split_user (user_id),
  CONSTRAINT chk_share_non_negative CHECK (share_paise >= 0),
  CONSTRAINT fk_split_expense
    FOREIGN KEY (expense_id) REFERENCES expenses(id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_split_user
    FOREIGN KEY (user_id) REFERENCES users(id)
    ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB;

-- 6. Settlements (ready for Week 3 settle-up tracking)
CREATE TABLE IF NOT EXISTS settlements (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  group_id INT UNSIGNED NOT NULL,
  from_user_id INT UNSIGNED NOT NULL,
  to_user_id INT UNSIGNED NOT NULL,
  amount_paise BIGINT NOT NULL,
  note VARCHAR(255) NULL,
  settled_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_settle_group (group_id),
  CONSTRAINT chk_settlement_positive CHECK (amount_paise > 0),
  CONSTRAINT chk_settlement_distinct_users CHECK (from_user_id <> to_user_id),
  CONSTRAINT fk_settle_group
    FOREIGN KEY (group_id) REFERENCES expense_groups(id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_settle_from
    FOREIGN KEY (from_user_id) REFERENCES users(id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_settle_to
    FOREIGN KEY (to_user_id) REFERENCES users(id)
    ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB;
