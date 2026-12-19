import { isDatabaseConfigured, pool } from '../config/database.js';

export async function checkDatabaseConnection() {
  if (!isDatabaseConfigured) {
    return { configured: false, connected: false };
  }

  try {
    await pool.query('SELECT 1');
    return { configured: true, connected: true };
  } catch (error) {
    console.error('Database connection check failed:', error.message);
    return { configured: true, connected: false };
  }
}
