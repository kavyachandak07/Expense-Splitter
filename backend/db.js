const mysql = require('mysql2/promise');
require('dotenv').config();

const isLocalHost =
  process.env.DB_HOST === 'localhost' || process.env.DB_HOST === '127.0.0.1';

const pool = mysql.createPool({
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  waitForConnections: true,
  connectionLimit: 10,
  ...(isLocalHost ? { allowPublicKeyRetrieval: true } : {}),
});

module.exports = pool;
