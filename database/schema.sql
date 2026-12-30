
CREATE DATABASE IF NOT EXISTS expense_splitter;

USE expense_splitter;

-- 1. Users table
CREATE TABLE IF NOT EXISTS users (
    user_id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    email VARCHAR(150) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 2. Expense groups table
CREATE TABLE IF NOT EXISTS expense_groups (
    group_id INT AUTO_INCREMENT PRIMARY KEY,
    group_name VARCHAR(100) NOT NULL,
    created_by INT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (created_by)
        REFERENCES users(user_id)
);

-- 3. Group members table
CREATE TABLE IF NOT EXISTS group_members (
    group_id INT NOT NULL,
    user_id INT NOT NULL,
    joined_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY (group_id, user_id),

    FOREIGN KEY (group_id)
        REFERENCES expense_groups(group_id),

    FOREIGN KEY (user_id)
        REFERENCES users(user_id)
);

-- 4. Expenses table
CREATE TABLE IF NOT EXISTS expenses (
    expense_id INT AUTO_INCREMENT PRIMARY KEY,
    group_id INT NOT NULL,
    paid_by INT NOT NULL,
    description VARCHAR(255) NOT NULL,
    amount_paise BIGINT UNSIGNED NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (group_id)
        REFERENCES expense_groups(group_id),

    FOREIGN KEY (paid_by)
        REFERENCES users(user_id),

    CHECK (amount_paise > 0)
);

-- 5. Splits table
CREATE TABLE IF NOT EXISTS splits (
    split_id INT AUTO_INCREMENT PRIMARY KEY,
    expense_id INT NOT NULL,
    user_id INT NOT NULL,
    amount_owed_paise BIGINT UNSIGNED NOT NULL,

    FOREIGN KEY (expense_id)
        REFERENCES expenses(expense_id),

    FOREIGN KEY (user_id)
        REFERENCES users(user_id),

    UNIQUE (expense_id, user_id),

    CHECK (amount_owed_paise > 0)
); 
CREATE TABLE IF NOT EXISTS settlements (
    settlement_id INT AUTO_INCREMENT PRIMARY KEY,
    group_id INT NOT NULL,
    from_user_id INT NOT NULL,
    to_user_id INT NOT NULL,
    amount_paise BIGINT UNSIGNED NOT NULL,
    recorded_by INT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (group_id) REFERENCES expense_groups(group_id),
    FOREIGN KEY (from_user_id) REFERENCES users(user_id),
    FOREIGN KEY (to_user_id) REFERENCES users(user_id),
    FOREIGN KEY (recorded_by) REFERENCES users(user_id),

    CHECK (amount_paise > 0),
    CHECK (from_user_id <> to_user_id)
);