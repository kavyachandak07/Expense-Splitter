import 'dotenv/config';
import mysql from 'mysql2/promise';

const requiredVariables = ['DB_HOST', 'DB_USER', 'DB_NAME'];

export const missingDatabaseVariables = requiredVariables.filter(
  (name) => !process.env[name]?.trim(),
);

export const isDatabaseConfigured = missingDatabaseVariables.length === 0;

// Keep BIGINT values as strings so JavaScript does not silently lose precision.
export const pool = isDatabaseConfigured
  ? mysql.createPool({
      host: process.env.DB_HOST,
      port: Number(process.env.DB_PORT) || 3306,
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD ?? '',
      database: process.env.DB_NAME,
      waitForConnections: true,
      connectionLimit: Number(process.env.DB_CONNECTION_LIMIT) || 10,
      queueLimit: 0,
      connectTimeout: 10_000,
      supportBigNumbers: true,
      bigNumberStrings: true,
      timezone: 'Z',
    })
  : null;
