'use strict';

const domain = require('./domain');
const { DEFAULT_DB_PATH, createSqliteStore } = require('./db-sqlite');
const { createPostgresStore } = require('./db-postgres');

/**
 * Creates a database store: PostgreSQL when `databaseUrl` (or `process.env.DATABASE_URL`) is set,
 * otherwise local SQLite.
 * @param {{ dbPath?: string, databaseUrl?: string, pgPool?: object, env?: object }} [options]
 */
function createExpenseStore(options = {}) {
  const env = options.env || process.env;
  const databaseUrl =
    options.databaseUrl !== undefined ? options.databaseUrl : env.DATABASE_URL || '';

  if (options.pgPool || (databaseUrl && /^postgres(ql)?:\/\//i.test(databaseUrl))) {
    return createPostgresStore({
      connectionString: databaseUrl,
      sslMode: env.PGSSLMODE || '',
      pool: options.pgPool,
    });
  }

  return createSqliteStore(options.dbPath || env.DB_PATH || env.EXPENSE_DB_PATH || DEFAULT_DB_PATH);
}

module.exports = {
  ...domain,
  DEFAULT_DB_PATH,
  createExpenseStore,
  createSqliteStore,
  createPostgresStore,
};
