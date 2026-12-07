'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const {
  SESSION_TTL_DAYS,
  hashPassword,
  verifyPassword,
  normalizeCategory,
  isValidMonth,
  getPreviousMonth,
  getCurrentMonthISO,
  sanitizeUser,
  validateUserInput,
  validateExpensePayload,
  validateBudgetPayload,
  buildBudgetsResult,
  buildSummaryResult,
  getDemoSeedFixtures,
} = require('./domain');

const DEFAULT_DB_PATH = path.join(__dirname, '..', 'data', 'expenses.db');

/**
 * Creates a SQLite-backed store with an async interface compatible with the PostgreSQL store.
 * @param {string} [dbPath]
 */
function createSqliteStore(dbPath = DEFAULT_DB_PATH) {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const db = new DatabaseSync(dbPath);

  async function init() {
    db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA foreign_keys = ON;

      CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT,
        google_id TEXT UNIQUE,
        auth_provider TEXT NOT NULL DEFAULT 'local',
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS sessions (
        token TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        expires_at TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS expenses (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        name TEXT NOT NULL DEFAULT '',
        amount REAL NOT NULL CHECK (amount > 0),
        category TEXT NOT NULL,
        date TEXT NOT NULL,
        note TEXT NOT NULL DEFAULT '',
        receipt_url TEXT NOT NULL DEFAULT '',
        receipt_name TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS budgets (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        month TEXT NOT NULL,
        category TEXT NOT NULL,
        limit_amount REAL NOT NULL CHECK (limit_amount >= 0),
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        UNIQUE(user_id, month, category)
      );
    `);

    const existingCols = new Set(
      db.prepare('PRAGMA table_info(expenses)').all().map((c) => c.name)
    );
    if (!existingCols.has('user_id')) {
      db.exec('ALTER TABLE expenses ADD COLUMN user_id INTEGER REFERENCES users(id) ON DELETE CASCADE');
    }
    if (!existingCols.has('name')) {
      db.exec("ALTER TABLE expenses ADD COLUMN name TEXT NOT NULL DEFAULT ''");
    }
    if (!existingCols.has('receipt_url')) {
      db.exec("ALTER TABLE expenses ADD COLUMN receipt_url TEXT NOT NULL DEFAULT ''");
    }
    if (!existingCols.has('receipt_name')) {
      db.exec("ALTER TABLE expenses ADD COLUMN receipt_name TEXT NOT NULL DEFAULT ''");
    }

    db.exec(`
      CREATE INDEX IF NOT EXISTS idx_expenses_user_date ON expenses(user_id, date DESC);
      CREATE INDEX IF NOT EXISTS idx_expenses_user_cat ON expenses(user_id, category);
      CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
      CREATE INDEX IF NOT EXISTS idx_budgets_user_month ON budgets(user_id, month);
    `);
  }

  async function createUser({ name, email, password, googleId = null, authProvider = 'local' }) {
    const check = validateUserInput({ name, email, password, authProvider });
    if (!check.valid) {
      return { ok: false, status: 400, errors: check.errors };
    }

    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(check.cleanEmail);
    if (existing) {
      return { ok: false, status: 409, errors: ['An account with this email already exists.'] };
    }

    const passwordHash = password ? hashPassword(password) : null;
    const result = db
      .prepare(
        `INSERT INTO users (name, email, password_hash, google_id, auth_provider)
         VALUES (?, ?, ?, ?, ?)`
      )
      .run(check.cleanName, check.cleanEmail, passwordHash, googleId, authProvider);

    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(result.lastInsertRowid));
    return { ok: true, status: 201, user: sanitizeUser(user) };
  }

  async function authenticateUser({ email, password }) {
    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    if (!cleanEmail || typeof password !== 'string' || !password) {
      return { ok: false, status: 400, errors: ['Email and password are required.'] };
    }
    const user = db.prepare('SELECT * FROM users WHERE email = ?').get(cleanEmail);
    if (!user || !user.password_hash || !verifyPassword(password, user.password_hash)) {
      return { ok: false, status: 401, errors: ['Invalid email or password.'] };
    }
    return { ok: true, status: 200, user: sanitizeUser(user) };
  }

  async function upsertGoogleUser({ googleId, email, name }) {
    const cleanEmail = email.trim().toLowerCase();
    let user = db
      .prepare('SELECT * FROM users WHERE google_id = ? OR email = ?')
      .get(googleId, cleanEmail);
    if (user) {
      if (!user.google_id) {
        db.prepare("UPDATE users SET google_id = ?, auth_provider = 'google' WHERE id = ?").run(
          googleId,
          user.id
        );
        user = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
      }
      return sanitizeUser(user);
    }
    const created = await createUser({
      name: name || cleanEmail.split('@')[0],
      email: cleanEmail,
      password: null,
      googleId,
      authProvider: 'google',
    });
    return created.user;
  }

  async function createSession(userId) {
    const token = crypto.randomBytes(32).toString('hex');
    const expiresAt = new Date(
      Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000
    ).toISOString();
    db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)').run(
      token,
      userId,
      expiresAt
    );
    return { token, expiresAt };
  }

  async function getUserBySessionToken(token) {
    if (!token || typeof token !== 'string') return null;
    const row = db
      .prepare(
        `SELECT u.*, s.expires_at
         FROM sessions s
         JOIN users u ON u.id = s.user_id
         WHERE s.token = ?`
      )
      .get(token);

    if (!row) return null;
    if (new Date(row.expires_at).getTime() <= Date.now()) {
      db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
      return null;
    }
    return sanitizeUser(row);
  }

  async function deleteSession(token) {
    if (!token) return;
    db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
  }

  async function getOrSeedDemoUser() {
    const demoEmail = 'demo@expense.app';
    let demoUser = db.prepare('SELECT * FROM users WHERE email = ?').get(demoEmail);

    if (!demoUser) {
      const created = await createUser({
        name: 'Demo User',
        email: demoEmail,
        password: 'DemoUser123!',
      });
      demoUser = db.prepare('SELECT * FROM users WHERE id = ?').get(created.user.id);
    }

    const existingCount = db
      .prepare('SELECT COUNT(*) AS cnt FROM expenses WHERE user_id = ?')
      .get(demoUser.id).cnt;

    if (existingCount === 0) {
      const fixtures = getDemoSeedFixtures();
      const ins = db.prepare(
        `INSERT INTO expenses (user_id, name, amount, category, date, note)
         VALUES (?, ?, ?, ?, ?, ?)`
      );
      for (const exp of fixtures.expenses) {
        ins.run(demoUser.id, exp.name, exp.amount, exp.category, exp.date, exp.note);
      }

      const insBudget = db.prepare(
        `INSERT OR IGNORE INTO budgets (user_id, month, category, limit_amount)
         VALUES (?, ?, ?, ?)`
      );
      for (const [cat, limit] of fixtures.budgets) {
        insBudget.run(demoUser.id, fixtures.budgetsMonth, cat, limit);
      }
    }

    return sanitizeUser(demoUser);
  }

  async function listExpenses(userId, filters = {}) {
    const clauses = ['user_id = ?'];
    const params = [userId];

    if (filters.category && filters.category.toLowerCase() !== 'all') {
      const matched = normalizeCategory(filters.category);
      if (matched) {
        clauses.push('category = ?');
        params.push(matched);
      } else {
        clauses.push('LOWER(category) = LOWER(?)');
        params.push(filters.category.trim());
      }
    }

    if (filters.month && isValidMonth(filters.month)) {
      clauses.push('SUBSTR(date, 1, 7) = ?');
      params.push(filters.month.trim());
    }

    if (filters.search && filters.search.trim() !== '') {
      clauses.push(
        '(LOWER(name) LIKE LOWER(?) OR LOWER(note) LIKE LOWER(?) OR LOWER(category) LIKE LOWER(?))'
      );
      const term = `%${filters.search.trim()}%`;
      params.push(term, term, term);
    }

    const rows = db
      .prepare(
        `SELECT id, user_id, name, amount, category, date, note, receipt_url, receipt_name, created_at, updated_at
         FROM expenses
         WHERE ${clauses.join(' AND ')}
         ORDER BY date DESC, id DESC`
      )
      .all(...params);

    const total = rows.reduce((sum, r) => sum + Number(r.amount || 0), 0);
    return {
      expenses: rows,
      total: Math.round(total * 100) / 100,
      count: rows.length,
    };
  }

  async function getExpenseById(userId, id) {
    return (
      db
        .prepare(
          `SELECT id, user_id, name, amount, category, date, note, receipt_url, receipt_name, created_at, updated_at
           FROM expenses
           WHERE id = ? AND user_id = ?`
        )
        .get(id, userId) || null
    );
  }

  async function createExpense(userId, payload) {
    const validation = validateExpensePayload(payload, { partial: false });
    if (!validation.valid) {
      return { ok: false, status: 400, errors: validation.errors };
    }

    const {
      name,
      amount,
      category,
      date,
      note = '',
      receipt_url = '',
      receipt_name = '',
    } = validation.data;

    const result = db
      .prepare(
        `INSERT INTO expenses (user_id, name, amount, category, date, note, receipt_url, receipt_name)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(userId, name, amount, category, date, note, receipt_url, receipt_name);

    const created = await getExpenseById(userId, Number(result.lastInsertRowid));
    return { ok: true, status: 201, expense: created };
  }

  async function updateExpense(userId, id, payload, { partial = false } = {}) {
    const existing = await getExpenseById(userId, id);
    if (!existing) {
      return { ok: false, status: 404, errors: ['Expense not found.'] };
    }

    const validation = validateExpensePayload(payload, { partial });
    if (!validation.valid) {
      return { ok: false, status: 400, errors: validation.errors };
    }

    const next = {
      name: validation.data.name !== undefined ? validation.data.name : existing.name,
      amount: validation.data.amount !== undefined ? validation.data.amount : existing.amount,
      category: validation.data.category !== undefined ? validation.data.category : existing.category,
      date: validation.data.date !== undefined ? validation.data.date : existing.date,
      note: validation.data.note !== undefined ? validation.data.note : existing.note,
      receipt_url:
        validation.data.receipt_url !== undefined
          ? validation.data.receipt_url
          : existing.receipt_url,
      receipt_name:
        validation.data.receipt_name !== undefined
          ? validation.data.receipt_name
          : existing.receipt_name,
    };

    db.prepare(
      `UPDATE expenses
       SET name = ?, amount = ?, category = ?, date = ?, note = ?, receipt_url = ?, receipt_name = ?, updated_at = datetime('now')
       WHERE id = ? AND user_id = ?`
    ).run(
      next.name,
      next.amount,
      next.category,
      next.date,
      next.note,
      next.receipt_url,
      next.receipt_name,
      id,
      userId
    );

    return { ok: true, status: 200, expense: await getExpenseById(userId, id) };
  }

  async function deleteExpense(userId, id) {
    const existing = await getExpenseById(userId, id);
    if (!existing) {
      return { ok: false, status: 404, errors: ['Expense not found.'] };
    }
    db.prepare('DELETE FROM expenses WHERE id = ? AND user_id = ?').run(id, userId);
    return { ok: true, status: 200, deleted: existing };
  }

  async function getReceiptOwnerCheck(userId, receiptUrl) {
    return (
      db
        .prepare('SELECT id, receipt_url FROM expenses WHERE user_id = ? AND receipt_url = ?')
        .get(userId, receiptUrl) || null
    );
  }

  async function getBudgets(userId, month = getCurrentMonthISO()) {
    const targetMonth = isValidMonth(month) ? month.trim() : getCurrentMonthISO();
    const limitRows = db
      .prepare('SELECT category, limit_amount FROM budgets WHERE user_id = ? AND month = ?')
      .all(userId, targetMonth);
    const spentRows = db
      .prepare(
        `SELECT category, ROUND(SUM(amount), 2) AS spent
         FROM expenses
         WHERE user_id = ? AND SUBSTR(date, 1, 7) = ?
         GROUP BY category`
      )
      .all(userId, targetMonth);

    return buildBudgetsResult(targetMonth, limitRows, spentRows);
  }

  async function saveBudgets(userId, payload) {
    const parsed = validateBudgetPayload(payload);
    if (!parsed.ok) return parsed;

    const upsertStmt = db.prepare(
      `INSERT INTO budgets (user_id, month, category, limit_amount, updated_at)
       VALUES (?, ?, ?, ?, datetime('now'))
       ON CONFLICT(user_id, month, category)
       DO UPDATE SET limit_amount = excluded.limit_amount, updated_at = datetime('now')`
    );
    const deleteStmt = db.prepare(
      'DELETE FROM budgets WHERE user_id = ? AND month = ? AND category = ?'
    );

    for (const entry of parsed.entries) {
      if (entry.remove) {
        deleteStmt.run(userId, parsed.targetMonth, entry.category);
      } else {
        upsertStmt.run(userId, parsed.targetMonth, entry.category, entry.limit);
      }
    }

    return { ok: true, status: 200, budgets: await getBudgets(userId, parsed.targetMonth) };
  }

  async function copyPreviousMonthBudgets(userId, targetMonth) {
    const month = isValidMonth(targetMonth) ? targetMonth.trim() : getCurrentMonthISO();
    const prev = getPreviousMonth(month);
    const prevRows = db
      .prepare('SELECT category, limit_amount FROM budgets WHERE user_id = ? AND month = ?')
      .all(userId, prev);

    if (prevRows.length === 0) {
      return { ok: false, status: 404, errors: [`No budgets found for ${prev} to copy.`] };
    }

    const upsertStmt = db.prepare(
      `INSERT INTO budgets (user_id, month, category, limit_amount, updated_at)
       VALUES (?, ?, ?, ?, datetime('now'))
       ON CONFLICT(user_id, month, category)
       DO UPDATE SET limit_amount = excluded.limit_amount, updated_at = datetime('now')`
    );
    for (const row of prevRows) {
      upsertStmt.run(userId, month, row.category, row.limit_amount);
    }

    return { ok: true, status: 200, budgets: await getBudgets(userId, month) };
  }

  async function getSummary(userId, filters = {}) {
    const activeMonth = isValidMonth(filters.month) ? filters.month.trim() : null;
    const activeCategory =
      filters.category && filters.category.toLowerCase() !== 'all'
        ? normalizeCategory(filters.category)
        : null;

    const whereClauses = ['user_id = ?'];
    const whereParams = [userId];
    if (activeMonth) {
      whereClauses.push('SUBSTR(date, 1, 7) = ?');
      whereParams.push(activeMonth);
    }
    if (activeCategory) {
      whereClauses.push('category = ?');
      whereParams.push(activeCategory);
    }
    const whereSql = `WHERE ${whereClauses.join(' AND ')}`;

    const byCategory = db
      .prepare(
        `SELECT category, ROUND(SUM(amount), 2) AS total, COUNT(*) AS count
         FROM expenses ${whereSql}
         GROUP BY category ORDER BY total DESC`
      )
      .all(...whereParams);

    const overallRow = db
      .prepare(
        `SELECT COALESCE(ROUND(SUM(amount), 2), 0) AS total, COUNT(*) AS count
         FROM expenses ${whereSql}`
      )
      .get(...whereParams);

    const monthClauses = ['user_id = ?'];
    const monthParams = [userId];
    if (activeCategory) {
      monthClauses.push('category = ?');
      monthParams.push(activeCategory);
    }

    const byMonth = db
      .prepare(
        `SELECT SUBSTR(date, 1, 7) AS month, ROUND(SUM(amount), 2) AS total, COUNT(*) AS count
         FROM expenses WHERE ${monthClauses.join(' AND ')}
         GROUP BY SUBSTR(date, 1, 7) ORDER BY month DESC LIMIT 12`
      )
      .all(...monthParams);

    const trendMonth = activeMonth || getCurrentMonthISO();
    const dailyClauses = ['user_id = ?', 'SUBSTR(date, 1, 7) = ?'];
    const dailyParams = [userId, trendMonth];
    if (activeCategory) {
      dailyClauses.push('category = ?');
      dailyParams.push(activeCategory);
    }

    const dailyTrend = db
      .prepare(
        `SELECT date, ROUND(SUM(amount), 2) AS total, COUNT(*) AS count
         FROM expenses WHERE ${dailyClauses.join(' AND ')}
         GROUP BY date ORDER BY date ASC`
      )
      .all(...dailyParams);

    const compareCurrentMonth = activeMonth || getCurrentMonthISO();
    const comparePrevMonth = getPreviousMonth(compareCurrentMonth);

    const curCompRows = db
      .prepare(
        `SELECT category, ROUND(SUM(amount), 2) AS total
         FROM expenses WHERE user_id = ? AND SUBSTR(date, 1, 7) = ? GROUP BY category`
      )
      .all(userId, compareCurrentMonth);

    const prevCompRows = db
      .prepare(
        `SELECT category, ROUND(SUM(amount), 2) AS total
         FROM expenses WHERE user_id = ? AND SUBSTR(date, 1, 7) = ? GROUP BY category`
      )
      .all(userId, comparePrevMonth);

    const availableMonths = db
      .prepare(
        `SELECT DISTINCT SUBSTR(date, 1, 7) AS month
         FROM expenses WHERE user_id = ? ORDER BY month DESC`
      )
      .all(userId)
      .map((r) => r.month);

    return buildSummaryResult({
      byCategory,
      overallRow,
      byMonth,
      dailyTrend,
      trendMonth,
      compareCurrentMonth,
      comparePrevMonth,
      curCompRows,
      prevCompRows,
      availableMonths,
    });
  }

  async function close() {
    db.close();
  }

  return {
    provider: 'sqlite',
    init,
    createUser,
    authenticateUser,
    upsertGoogleUser,
    createSession,
    getUserBySessionToken,
    deleteSession,
    getOrSeedDemoUser,
    listExpenses,
    getExpenseById,
    createExpense,
    updateExpense,
    deleteExpense,
    getReceiptOwnerCheck,
    getBudgets,
    saveBudgets,
    copyPreviousMonthBudgets,
    getSummary,
    close,
  };
}

module.exports = {
  DEFAULT_DB_PATH,
  createSqliteStore,
};
