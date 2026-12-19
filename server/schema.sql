-- Expense Splitter - MySQL Schema
-- All monetary values are stored in integer paise (1 INR = 100 paise).

CREATE DATABASE IF NOT EXISTS expense_splitter
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE expense_splitter;

CREATE TABLE IF NOT EXISTS users (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(255) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS `groups` (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  created_by INT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_groups_created_by
    FOREIGN KEY (created_by) REFERENCES users(id)
    ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS group_members (
  group_id INT UNSIGNED NOT NULL,
  user_id INT UNSIGNED NOT NULL,
  joined_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (group_id, user_id),
  CONSTRAINT fk_group_members_group
    FOREIGN KEY (group_id) REFERENCES `groups`(id)
    ON DELETE CASCADE,
  CONSTRAINT fk_group_members_user
    FOREIGN KEY (user_id) REFERENCES users(id)
    ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS expenses (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  group_id INT UNSIGNED NOT NULL,
  paid_by INT UNSIGNED NOT NULL,
  description VARCHAR(255) NOT NULL,
  amount_paise INT UNSIGNED NOT NULL,
  split_type ENUM('EQUAL', 'EXACT', 'PERCENTAGE') NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT chk_expenses_amount_positive CHECK (amount_paise > 0),
  CONSTRAINT fk_expenses_group
    FOREIGN KEY (group_id) REFERENCES `groups`(id)
    ON DELETE CASCADE,
  CONSTRAINT fk_expenses_paid_by
    FOREIGN KEY (paid_by) REFERENCES users(id)
    ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS splits (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  expense_id INT UNSIGNED NOT NULL,
  user_id INT UNSIGNED NOT NULL,
  amount_paise INT UNSIGNED NOT NULL,
  percentage DECIMAL(5, 2) NULL,
  CONSTRAINT fk_splits_expense
    FOREIGN KEY (expense_id) REFERENCES expenses(id)
    ON DELETE CASCADE,
  CONSTRAINT fk_splits_user
    FOREIGN KEY (user_id) REFERENCES users(id)
    ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS settlements (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  group_id INT UNSIGNED NOT NULL,
  from_user_id INT UNSIGNED NOT NULL,
  to_user_id INT UNSIGNED NOT NULL,
  amount_paise INT UNSIGNED NOT NULL,
  settled_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT chk_settlements_amount_positive CHECK (amount_paise > 0),
  CONSTRAINT chk_settlements_distinct_users CHECK (from_user_id <> to_user_id),
  CONSTRAINT fk_settlements_group
    FOREIGN KEY (group_id) REFERENCES `groups`(id)
    ON DELETE CASCADE,
  CONSTRAINT fk_settlements_from_user
    FOREIGN KEY (from_user_id) REFERENCES users(id)
    ON DELETE RESTRICT,
  CONSTRAINT fk_settlements_to_user
    FOREIGN KEY (to_user_id) REFERENCES users(id)
    ON DELETE RESTRICT
);
