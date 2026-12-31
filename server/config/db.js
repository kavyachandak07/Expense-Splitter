const mysql = require('mysql2/promise');

const host = process.env.DB_HOST || 'localhost';
const isLocalHost = host === 'localhost' || host === '127.0.0.1';
const useSsl = process.env.DB_SSL === 'true';

const pool = mysql.createPool({
  host,
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'expense_splitter',
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  ...(useSsl ? { ssl: { rejectUnauthorized: true } } : {}),
  ...(!useSsl && isLocalHost ? { allowPublicKeyRetrieval: true } : {}),
});

module.exports = pool;
