import { isDatabaseConfigured } from '../config/database.js';
import { checkDatabaseConnection } from '../utils/database-health.js';

export function getHealth(_request, response) {
  response.json({ status: 'ok', message: 'Expense Splitter API is running' });
}

export async function getDatabaseHealth(_request, response) {
  const result = await checkDatabaseConnection();

  if (result.connected) {
    return response.json({ status: 'ok', database: 'connected' });
  }

  const databaseStatus = isDatabaseConfigured ? 'unavailable' : 'not_configured';
  return response.status(503).json({
    status: 'error',
    database: databaseStatus,
    message: isDatabaseConfigured
      ? 'The database is currently unavailable.'
      : 'Database environment variables are not configured.',
  });
}
