import { mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const schema = readFileSync(new URL('./schema.sql', import.meta.url), 'utf8');

// Each batch is all-or-nothing, so a failed member insert cannot leave a partial group.
function openSQLite(filename) {
  if (filename !== ':memory:') mkdirSync(dirname(filename), { recursive: true });
  const db = new DatabaseSync(filename);
  db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000;');
  db.exec(schema);
  return {
    all: (sql, values = []) => db.prepare(sql).all(...values),
    batch(statements) {
      db.exec('BEGIN IMMEDIATE');
      try {
        for (const [sql, values] of statements) db.prepare(sql).run(...values);
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
    close: () => db.close(),
  };
}

async function openMySQL(url) {
  const { createPool } = await import('mysql2/promise');
  const pool = createPool(url);
  try {
    for (const sql of schema.split(';')) {
      if (sql.trim()) await pool.query(sql);
    }
  } catch (error) {
    await pool.end();
    throw error;
  }
  return {
    async all(sql, values = []) {
      const [rows] = await pool.execute(sql, values);
      return rows;
    },
    async batch(statements) {
      const connection = await pool.getConnection();
      try {
        await connection.beginTransaction();
        for (const [sql, values] of statements) await connection.execute(sql, values);
        await connection.commit();
      } catch (error) {
        await connection.rollback();
        throw error;
      } finally {
        connection.release();
      }
    },
    close: () => pool.end(),
  };
}

export async function openDatabase({ mysqlUrl, filename = 'data/splittab.sqlite' } = {}) {
  return mysqlUrl ? openMySQL(mysqlUrl) : openSQLite(filename);
}
