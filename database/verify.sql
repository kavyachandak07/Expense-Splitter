
USE expense_splitter;

-- 1. Check the currently selected database
SELECT DATABASE() AS current_database;

-- 2. Check all tables
SHOW TABLES;

-- 3. Count registered users
SELECT COUNT(*) AS total_users
FROM users;

-- 4. Display registered users
SELECT user_id, name, email, created_at
FROM users;

-- 5. Check that SQL execution is working
SELECT 1 AS test;
