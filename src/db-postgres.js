'use strict';

const crypto = require('node:crypto');
const { Pool } = require('pg');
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

/**
 * Creates a PostgreSQL-backed store using `pg.Pool` when DATABASE_URL is configured.
 * @param {{ connectionString?: string, sslMode?: string, pool?: object }} [options]
 */
function createPostgresStore(options = {}) {
  const pool =
    options.pool ||
    new Pool({
      connectionString: options.connectionString,
      ssl:
        options.sslMode === 'require'
          ? { rejectUnauthorized: false }
          : undefined,
    });

  async function init() {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT,
        google_id TEXT UNIQUE,
        auth_provider TEXT NOT NULL DEFAULT 'local',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS sessions (
        token TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        expires_at TIMESTAMPTZ NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS expenses (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        name TEXT NOT NULL DEFAULT '',
        amount DOUBLE PRECISION NOT NULL CHECK (amount > 0),
        category TEXT NOT NULL,
        date TEXT NOT NULL,
        note TEXT NOT NULL DEFAULT '',
        receipt_url TEXT NOT NULL DEFAULT '',
        receipt_name TEXT NOT NULL DEFAULT '',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS budgets (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        month TEXT NOT NULL,
        category TEXT NOT NULL,
        limit_amount DOUBLE PRECISION NOT NULL CHECK (limit_amount >= 0),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE(user_id, month, category)
      );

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

    const existing = await pool.query('SELECT id FROM users WHERE email = $1', [
      check.cleanEmail,
    ]);
    if (existing.rows.length > 0) {
      return { ok: false, status: 409, errors: ['An account with this email already exists.'] };
    }

    const passwordHash = password ? hashPassword(password) : null;
    const res = await pool.query(
      `INSERT INTO users (name, email, password_hash, google_id, auth_provider)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [check.cleanName, check.cleanEmail, passwordHash, googleId, authProvider]
    );
    return { ok: true, status: 201, user: sanitizeUser(res.rows[0]) };
  }

  async function authenticateUser({ email, password }) {
    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    if (!cleanEmail || typeof password !== 'string' || !password) {
      return { ok: false, status: 400, errors: ['Email and password are required.'] };
    }
    const res = await pool.query('SELECT * FROM users WHERE email = $1', [cleanEmail]);
    const user = res.rows[0];
    if (!user || !user.password_hash || !verifyPassword(password, user.password_hash)) {
      return { ok: false, status: 401, errors: ['Invalid email or password.'] };
    }
    return { ok: true, status: 200, user: sanitizeUser(user) };
  }

  async function upsertGoogleUser({ googleId, email, name }) {
    const cleanEmail = email.trim().toLowerCase();
    const res = await pool.query(
      'SELECT * FROM users WHERE google_id = $1 OR email = $2',
      [googleId, cleanEmail]
    );
    let user = res.rows[0];
    if (user) {
      if (!user.google_id) {
        const upd = await pool.query(
          "UPDATE users SET google_id = $1, auth_provider = 'google' WHERE id = $2 RETURNING *",
          [googleId, user.id]
        );
        user = upd.rows[0];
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
    await pool.query(
      'INSERT INTO sessions (token, user_id, expires_at) VALUES ($1, $2, $3)',
      [token, userId, expiresAt]
    );
    return { token, expiresAt };
  }

  async function getUserBySessionToken(token) {
    if (!token || typeof token !== 'string') return null;
    const res = await pool.query(
      `SELECT u.*, s.expires_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token = $1`,
      [token]
    );
    const row = res.rows[0];
    if (!row) return null;
    if (new Date(row.expires_at).getTime() <= Date.now()) {
      await pool.query('DELETE FROM sessions WHERE token = $1', [token]);
      return null;
    }
    return sanitizeUser(row);
  }

  async function deleteSession(token) {
    if (!token) return;
    await pool.query('DELETE FROM sessions WHERE token = $1', [token]);
  }

  async function getOrSeedDemoUser() {
    const demoEmail = 'demo@expense.app';
    let res = await pool.query('SELECT * FROM users WHERE email = $1', [demoEmail]);
    let demoUser = res.rows[0];

    if (!demoUser) {
      const created = await createUser({
        name: 'Demo User',
        email: demoEmail,
        password: 'DemoUser123!',
      });
      demoUser = created.user;
    }

    const cntRes = await pool.query(
      'SELECT COUNT(*)::int AS cnt FROM expenses WHERE user_id = $1',
      [demoUser.id]
    );
    if (Number(cntRes.rows[0]?.cnt || 0) === 0) {
      const fixtures = getDemoSeedFixtures();
      for (const exp of fixtures.expenses) {
        await pool.query(
          `INSERT INTO expenses (user_id, name, amount, category, date, note)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [demoUser.id, exp.name, exp.amount, exp.category, exp.date, exp.note]
        );
      }
      for (const [cat, limit] of fixtures.budgets) {
        await pool.query(
          `INSERT INTO budgets (user_id, month, category, limit_amount)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (user_id, month, category) DO NOTHING`,
          [demoUser.id, fixtures.budgetsMonth, cat, limit]
        );
      }
    }

    return sanitizeUser(demoUser);
  }

  async function listExpenses(userId, filters = {}) {
    const clauses = ['user_id = $1'];
    const params = [userId];

    if (filters.category && filters.category.toLowerCase() !== 'all') {
      const matched = normalizeCategory(filters.category);
      params.push(matched || filters.category.trim());
      clauses.push(
        matched
          ? `category = $${params.length}`
          : `LOWER(category) = LOWER($${params.length})`
      );
    }

    if (filters.month && isValidMonth(filters.month)) {
      params.push(filters.month.trim());
      clauses.push(`SUBSTR(date, 1, 7) = $${params.length}`);
    }

    if (filters.search && filters.search.trim() !== '') {
      params.push(`%${filters.search.trim()}%`);
      const idx = params.length;
      clauses.push(
        `(LOWER(name) LIKE LOWER($${idx}) OR LOWER(note) LIKE LOWER($${idx}) OR LOWER(category) LIKE LOWER($${idx}))`
      );
    }

    const res = await pool.query(
      `SELECT id, user_id, name, amount, category, date, note, receipt_url, receipt_name, created_at, updated_at
       FROM expenses
       WHERE ${clauses.join(' AND ')}
       ORDER BY date DESC, id DESC`,
      params
    );

    const total = res.rows.reduce((sum, r) => sum + Number(r.amount || 0), 0);
    return {
      expenses: res.rows,
      total: Math.round(total * 100) / 100,
      count: res.rows.length,
    };
  }

  async function getExpenseById(userId, id) {
    const res = await pool.query(
      `SELECT id, user_id, name, amount, category, date, note, receipt_url, receipt_name, created_at, updated_at
       FROM expenses WHERE id = $1 AND user_id = $2`,
      [id, userId]
    );
    return res.rows[0] || null;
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

    const res = await pool.query(
      `INSERT INTO expenses (user_id, name, amount, category, date, note, receipt_url, receipt_name)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING *`,
      [userId, name, amount, category, date, note, receipt_url, receipt_name]
    );
    return { ok: true, status: 201, expense: res.rows[0] };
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

    const res = await pool.query(
      `UPDATE expenses
       SET name = $1, amount = $2, category = $3, date = $4, note = $5,
           receipt_url = $6, receipt_name = $7, updated_at = NOW()
       WHERE id = $8 AND user_id = $9
       RETURNING *`,
      [
        next.name,
        next.amount,
        next.category,
        next.date,
        next.note,
        next.receipt_url,
        next.receipt_name,
        id,
        userId,
      ]
    );
    return { ok: true, status: 200, expense: res.rows[0] };
  }

  async function deleteExpense(userId, id) {
    const res = await pool.query(
      'DELETE FROM expenses WHERE id = $1 AND user_id = $2 RETURNING *',
      [id, userId]
    );
    if (res.rows.length === 0) {
      return { ok: false, status: 404, errors: ['Expense not found.'] };
    }
    return { ok: true, status: 200, deleted: res.rows[0] };
  }

  async function getReceiptOwnerCheck(userId, receiptUrl) {
    const res = await pool.query(
      'SELECT id, receipt_url FROM expenses WHERE user_id = $1 AND receipt_url = $2',
      [userId, receiptUrl]
    );
    return res.rows[0] || null;
  }

  async function getBudgets(userId, month = getCurrentMonthISO()) {
    const targetMonth = isValidMonth(month) ? month.trim() : getCurrentMonthISO();
    const limitRes = await pool.query(
      'SELECT category, limit_amount FROM budgets WHERE user_id = $1 AND month = $2',
      [userId, targetMonth]
    );
    const spentRes = await pool.query(
      `SELECT category, ROUND(SUM(amount)::numeric, 2)::double precision AS spent
       FROM expenses
       WHERE user_id = $1 AND SUBSTR(date, 1, 7) = $2
       GROUP BY category`,
      [userId, targetMonth]
    );
    return buildBudgetsResult(targetMonth, limitRes.rows, spentRes.rows);
  }

  async function saveBudgets(userId, payload) {
    const parsed = validateBudgetPayload(payload);
    if (!parsed.ok) return parsed;

    for (const entry of parsed.entries) {
      if (entry.remove) {
        await pool.query(
          'DELETE FROM budgets WHERE user_id = $1 AND month = $2 AND category = $3',
          [userId, parsed.targetMonth, entry.category]
        );
      } else {
        await pool.query(
          `INSERT INTO budgets (user_id, month, category, limit_amount, updated_at)
           VALUES ($1, $2, $3, $4, NOW())
           ON CONFLICT (user_id, month, category)
           DO UPDATE SET limit_amount = EXCLUDED.limit_amount, updated_at = NOW()`,
          [userId, parsed.targetMonth, entry.category, entry.limit]
        );
      }
    }

    return { ok: true, status: 200, budgets: await getBudgets(userId, parsed.targetMonth) };
  }

  async function copyPreviousMonthBudgets(userId, targetMonth) {
    const month = isValidMonth(targetMonth) ? targetMonth.trim() : getCurrentMonthISO();
    const prev = getPreviousMonth(month);
    const prevRes = await pool.query(
      'SELECT category, limit_amount FROM budgets WHERE user_id = $1 AND month = $2',
      [userId, prev]
    );

    if (prevRes.rows.length === 0) {
      return { ok: false, status: 404, errors: [`No budgets found for ${prev} to copy.`] };
    }

    for (const row of prevRes.rows) {
      await pool.query(
        `INSERT INTO budgets (user_id, month, category, limit_amount, updated_at)
         VALUES ($1, $2, $3, $4, NOW())
         ON CONFLICT (user_id, month, category)
         DO UPDATE SET limit_amount = EXCLUDED.limit_amount, updated_at = NOW()`,
        [userId, month, row.category, row.limit_amount]
      );
    }

    return { ok: true, status: 200, budgets: await getBudgets(userId, month) };
  }

  async function getSummary(userId, filters = {}) {
    const activeMonth = isValidMonth(filters.month) ? filters.month.trim() : null;
    const activeCategory =
      filters.category && filters.category.toLowerCase() !== 'all'
        ? normalizeCategory(filters.category)
        : null;

    const whereClauses = ['user_id = $1'];
    const whereParams = [userId];
    if (activeMonth) {
      whereParams.push(activeMonth);
      whereClauses.push(`SUBSTR(date, 1, 7) = $${whereParams.length}`);
    }
    if (activeCategory) {
      whereParams.push(activeCategory);
      whereClauses.push(`category = $${whereParams.length}`);
    }
    const whereSql = `WHERE ${whereClauses.join(' AND ')}`;

    const byCategoryRes = await pool.query(
      `SELECT category, ROUND(SUM(amount)::numeric, 2)::double precision AS total, COUNT(*)::int AS count
       FROM expenses ${whereSql}
       GROUP BY category ORDER BY total DESC`,
      whereParams
    );

    const overallRes = await pool.query(
      `SELECT COALESCE(ROUND(SUM(amount)::numeric, 2)::double precision, 0) AS total, COUNT(*)::int AS count
       FROM expenses ${whereSql}`,
      whereParams
    );

    const monthClauses = ['user_id = $1'];
    const monthParams = [userId];
    if (activeCategory) {
      monthParams.push(activeCategory);
      monthClauses.push(`category = $${monthParams.length}`);
    }

    const byMonthRes = await pool.query(
      `SELECT SUBSTR(date, 1, 7) AS month, ROUND(SUM(amount)::numeric, 2)::double precision AS total, COUNT(*)::int AS count
       FROM expenses WHERE ${monthClauses.join(' AND ')}
       GROUP BY SUBSTR(date, 1, 7) ORDER BY month DESC LIMIT 12`,
      monthParams
    );

    const trendMonth = activeMonth || getCurrentMonthISO();
    const dailyClauses = ['user_id = $1', 'SUBSTR(date, 1, 7) = $2'];
    const dailyParams = [userId, trendMonth];
    if (activeCategory) {
      dailyParams.push(activeCategory);
      dailyClauses.push(`category = $${dailyParams.length}`);
    }

    const dailyTrendRes = await pool.query(
      `SELECT date, ROUND(SUM(amount)::numeric, 2)::double precision AS total, COUNT(*)::int AS count
       FROM expenses WHERE ${dailyClauses.join(' AND ')}
       GROUP BY date ORDER BY date ASC`,
      dailyParams
    );

    const compareCurrentMonth = activeMonth || getCurrentMonthISO();
    const comparePrevMonth = getPreviousMonth(compareCurrentMonth);

    const curCompRes = await pool.query(
      `SELECT category, ROUND(SUM(amount)::numeric, 2)::double precision AS total
       FROM expenses WHERE user_id = $1 AND SUBSTR(date, 1, 7) = $2 GROUP BY category`,
      [userId, compareCurrentMonth]
    );
    const prevCompRes = await pool.query(
      `SELECT category, ROUND(SUM(amount)::numeric, 2)::double precision AS total
       FROM expenses WHERE user_id = $1 AND SUBSTR(date, 1, 7) = $2 GROUP BY category`,
      [userId, comparePrevMonth]
    );

    const availRes = await pool.query(
      `SELECT DISTINCT SUBSTR(date, 1, 7) AS month
       FROM expenses WHERE user_id = $1 ORDER BY month DESC`,
      [userId]
    );

    return buildSummaryResult({
      byCategory: byCategoryRes.rows,
      overallRow: overallRes.rows[0],
      byMonth: byMonthRes.rows,
      dailyTrend: dailyTrendRes.rows,
      trendMonth,
      compareCurrentMonth,
      comparePrevMonth,
      curCompRows: curCompRes.rows,
      prevCompRows: prevCompRes.rows,
      availableMonths: availRes.rows.map((r) => r.month),
    });
  }

  async function close() {
    if (typeof pool.end === 'function') {
      await pool.end();
    }
  }

  return {
    provider: 'postgres',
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
  createPostgresStore,
};
