import 'dotenv/config';
import {
  isDatabaseConfigured,
  missingDatabaseVariables,
  pool,
} from '../config/database.js';
import { checkDatabaseConnection } from './database-health.js';

try {
  if (!isDatabaseConfigured) {
    console.error(
      `Database is not configured. Set: ${missingDatabaseVariables.join(', ')}.`,
    );
    process.exitCode = 1;
  } else {
    const result = await checkDatabaseConnection();
    if (result.connected) {
      console.log(`Connected to MySQL database "${process.env.DB_NAME}".`);
    } else {
      console.error(
        'Could not connect to MySQL. Check that the server is running and the DB_* settings are correct.',
      );
      process.exitCode = 1;
    }
  }
} finally {
  await pool?.end();
}
