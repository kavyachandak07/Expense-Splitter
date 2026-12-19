-- MySQL 8.0.16+ (enforced CHECK constraints) initialization script.
-- Monetary fields are integer paise. Timestamps are UTC by application convention.
CREATE DATABASE IF NOT EXISTS `expense_splitter`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE `expense_splitter`;

CREATE TABLE IF NOT EXISTS `users` (
  `user_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `full_name` VARCHAR(120) NOT NULL,
  `email` VARCHAR(254) NOT NULL,
  `password_hash` VARCHAR(255) NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
    ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`user_id`),
  UNIQUE KEY `uq_users_email` (`email`),
  CONSTRAINT `chk_users_full_name` CHECK (CHAR_LENGTH(TRIM(`full_name`)) > 0)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS `groups` (
  `group_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `name` VARCHAR(120) NOT NULL,
  `description` VARCHAR(500) NULL,
  `created_by_user_id` BIGINT UNSIGNED NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
    ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`group_id`),
  KEY `idx_groups_created_by` (`created_by_user_id`),
  CONSTRAINT `fk_groups_created_by`
    FOREIGN KEY (`created_by_user_id`) REFERENCES `users` (`user_id`)
    ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `chk_groups_name` CHECK (CHAR_LENGTH(TRIM(`name`)) > 0)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS `group_members` (
  `group_id` BIGINT UNSIGNED NOT NULL,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `role` ENUM('admin', 'member') NOT NULL DEFAULT 'member',
  `joined_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`group_id`, `user_id`),
  KEY `idx_group_members_user` (`user_id`, `group_id`),
  CONSTRAINT `fk_group_members_group`
    FOREIGN KEY (`group_id`) REFERENCES `groups` (`group_id`)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_group_members_user`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`user_id`)
    ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS `expenses` (
  `expense_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `group_id` BIGINT UNSIGNED NOT NULL,
  `paid_by_user_id` BIGINT UNSIGNED NOT NULL,
  `description` VARCHAR(255) NOT NULL,
  `total_amount_paise` BIGINT UNSIGNED NOT NULL,
  `split_method` ENUM('equal', 'exact', 'percentage') NOT NULL,
  `incurred_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
    ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`expense_id`),
  UNIQUE KEY `uq_expenses_group_expense` (`group_id`, `expense_id`),
  KEY `idx_expenses_group_incurred` (`group_id`, `incurred_at`),
  KEY `idx_expenses_payer` (`paid_by_user_id`),
  CONSTRAINT `fk_expenses_group`
    FOREIGN KEY (`group_id`) REFERENCES `groups` (`group_id`)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_expenses_payer_member`
    FOREIGN KEY (`group_id`, `paid_by_user_id`)
    REFERENCES `group_members` (`group_id`, `user_id`)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `chk_expenses_description`
    CHECK (CHAR_LENGTH(TRIM(`description`)) > 0),
  CONSTRAINT `chk_expenses_positive_total` CHECK (`total_amount_paise` > 0)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS `splits` (
  `split_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `group_id` BIGINT UNSIGNED NOT NULL,
  `expense_id` BIGINT UNSIGNED NOT NULL,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `amount_paise` BIGINT UNSIGNED NOT NULL,
  -- Percentage is stored as a percent from 0 to 100, to four decimal places.
  -- For percentage expenses, the application must keep the split percentages
  -- totaling 100 and the allocated amount_paise totaling the expense amount.
  `percentage` DECIMAL(7,4) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`split_id`),
  UNIQUE KEY `uq_splits_expense_user` (`group_id`, `expense_id`, `user_id`),
  KEY `idx_splits_user_expense` (`user_id`, `expense_id`),
  CONSTRAINT `fk_splits_expense_group`
    FOREIGN KEY (`group_id`, `expense_id`)
    REFERENCES `expenses` (`group_id`, `expense_id`)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_splits_group_member`
    FOREIGN KEY (`group_id`, `user_id`)
    REFERENCES `group_members` (`group_id`, `user_id`)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `chk_splits_nonnegative_amount` CHECK (`amount_paise` >= 0),
  CONSTRAINT `chk_splits_percentage_range`
    CHECK (`percentage` IS NULL OR (`percentage` >= 0 AND `percentage` <= 100))
) ENGINE=InnoDB;

-- Records completed repayments between members; settlement workflows can be
-- implemented later without changing the expense and split relationships.
CREATE TABLE IF NOT EXISTS `settlements` (
  `settlement_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `group_id` BIGINT UNSIGNED NOT NULL,
  `paid_by_user_id` BIGINT UNSIGNED NOT NULL,
  `received_by_user_id` BIGINT UNSIGNED NOT NULL,
  `amount_paise` BIGINT UNSIGNED NOT NULL,
  `settled_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `note` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`settlement_id`),
  KEY `idx_settlements_group_date` (`group_id`, `settled_at`),
  KEY `idx_settlements_payer` (`paid_by_user_id`),
  KEY `idx_settlements_receiver` (`received_by_user_id`),
  CONSTRAINT `fk_settlements_group`
    FOREIGN KEY (`group_id`) REFERENCES `groups` (`group_id`)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_settlements_payer_member`
    FOREIGN KEY (`group_id`, `paid_by_user_id`)
    REFERENCES `group_members` (`group_id`, `user_id`)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_settlements_receiver_member`
    FOREIGN KEY (`group_id`, `received_by_user_id`)
    REFERENCES `group_members` (`group_id`, `user_id`)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `chk_settlements_positive_amount` CHECK (`amount_paise` > 0),
  CONSTRAINT `chk_settlements_distinct_members`
    CHECK (`paid_by_user_id` <> `received_by_user_id`)
) ENGINE=InnoDB;
