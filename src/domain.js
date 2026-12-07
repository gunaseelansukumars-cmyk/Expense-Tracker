'use strict';

const crypto = require('node:crypto');

const ALLOWED_CATEGORIES = [
  'Food',
  'Travel',
  'Utilities',
  'Shopping',
  'Entertainment',
  'Health',
  'Education',
  'Other',
];

const SESSION_TTL_DAYS = 7;

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, expectedHex] = storedHash.split(':');
  if (!salt || !expectedHex) return false;
  const actualBuf = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

function normalizeCategory(rawCategory) {
  const raw = typeof rawCategory === 'string' ? rawCategory.trim() : '';
  return (
    ALLOWED_CATEGORIES.find((cat) => cat.toLowerCase() === raw.toLowerCase()) || null
  );
}

function isValidMonth(month) {
  return typeof month === 'string' && /^\d{4}-\d{2}$/.test(month.trim());
}

function getPreviousMonth(ym) {
  const [y, m] = ym.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 2, 1));
  const py = dt.getUTCFullYear();
  const pm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  return `${py}-${pm}`;
}

function getCurrentMonthISO() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function sanitizeUser(row) {
  if (!row) return null;
  return {
    id: Number(row.id),
    name: row.name,
    email: row.email,
    authProvider: row.auth_provider,
    createdAt: row.created_at,
  };
}

function validateUserInput({ name, email, password, authProvider = 'local' }) {
  const cleanName = typeof name === 'string' ? name.trim() : '';
  const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
  const errors = [];

  if (!cleanName || cleanName.length < 2) {
    errors.push('Name must be at least 2 characters.');
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    errors.push('Please enter a valid email address.');
  }
  if (authProvider === 'local') {
    if (typeof password !== 'string' || password.length < 6) {
      errors.push('Password must be at least 6 characters.');
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    cleanName,
    cleanEmail,
  };
}

/**
 * Validates and normalizes an expense payload for create or update.
 * @param {object} payload
 * @param {{ partial?: boolean }} [options]
 */
function validateExpensePayload(payload, { partial = false } = {}) {
  const errors = [];
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { valid: false, errors: ['Request body must be a JSON object.'] };
  }

  const data = {};

  if (!partial || Object.prototype.hasOwnProperty.call(payload, 'name')) {
    const rawName = typeof payload.name === 'string' ? payload.name.trim() : '';
    if (!rawName) {
      errors.push('Expense name is required.');
    } else if (rawName.length > 120) {
      errors.push('Expense name cannot exceed 120 characters.');
    } else {
      data.name = rawName;
    }
  }

  if (!partial || Object.prototype.hasOwnProperty.call(payload, 'amount')) {
    const rawAmount = payload.amount;
    const amount =
      typeof rawAmount === 'string' && rawAmount.trim() !== ''
        ? Number(rawAmount)
        : rawAmount;

    if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0) {
      errors.push('Amount must be a positive number greater than 0.');
    } else if (amount > 100_000_000) {
      errors.push('Amount cannot exceed 100,000,000.');
    } else {
      data.amount = Math.round(amount * 100) / 100;
    }
  }

  if (!partial || Object.prototype.hasOwnProperty.call(payload, 'category')) {
    const matched = normalizeCategory(payload.category);
    if (!matched) {
      errors.push(`Category must be one of: ${ALLOWED_CATEGORIES.join(', ')}.`);
    } else {
      data.category = matched;
    }
  }

  if (!partial || Object.prototype.hasOwnProperty.call(payload, 'date')) {
    const rawDate = typeof payload.date === 'string' ? payload.date.trim() : '';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) {
      errors.push('Date must be in YYYY-MM-DD format.');
    } else {
      const [y, m, d] = rawDate.split('-').map(Number);
      const parsed = new Date(Date.UTC(y, m - 1, d));
      const isRealDate =
        parsed.getUTCFullYear() === y &&
        parsed.getUTCMonth() === m - 1 &&
        parsed.getUTCDate() === d;
      if (!isRealDate) {
        errors.push('Date is not a valid calendar date.');
      } else {
        data.date = rawDate;
      }
    }
  }

  if (!partial || Object.prototype.hasOwnProperty.call(payload, 'note')) {
    if (payload.note === undefined || payload.note === null) {
      data.note = '';
    } else if (typeof payload.note !== 'string') {
      errors.push('Note must be a string.');
    } else {
      const trimmed = payload.note.trim();
      if (trimmed.length > 300) {
        errors.push('Note cannot exceed 300 characters.');
      } else {
        data.note = trimmed;
      }
    }
  }

  if (Object.prototype.hasOwnProperty.call(payload, 'receipt_url')) {
    if (payload.receipt_url === null || payload.receipt_url === '') {
      data.receipt_url = '';
      data.receipt_name = '';
    } else if (typeof payload.receipt_url !== 'string') {
      errors.push('Receipt URL must be a string.');
    } else {
      const trimmedUrl = payload.receipt_url.trim();
      const isSafeUrl =
        trimmedUrl.startsWith('/api/receipts/') ||
        /^https?:\/\/\S+$/i.test(trimmedUrl);
      if (!isSafeUrl) {
        errors.push('Receipt URL must be an uploaded receipt path or an http(s) URL.');
      } else if (trimmedUrl.length > 500) {
        errors.push('Receipt URL cannot exceed 500 characters.');
      } else {
        data.receipt_url = trimmedUrl;
      }
    }
  }

  if (Object.prototype.hasOwnProperty.call(payload, 'receipt_name')) {
    if (payload.receipt_name === null || payload.receipt_name === undefined) {
      data.receipt_name = '';
    } else if (typeof payload.receipt_name === 'string') {
      data.receipt_name = payload.receipt_name.trim().slice(0, 160);
    }
  }

  if (partial && Object.keys(data).length === 0 && errors.length === 0) {
    errors.push('At least one valid field must be provided.');
  }

  return errors.length > 0 ? { valid: false, errors } : { valid: true, errors: [], data };
}

function validateBudgetPayload(payload) {
  if (!payload || typeof payload !== 'object') {
    return { ok: false, status: 400, errors: ['Request body must be a JSON object.'] };
  }
  const targetMonth = isValidMonth(payload.month) ? payload.month.trim() : getCurrentMonthISO();
  const errors = [];
  const entries = [];

  if (Object.prototype.hasOwnProperty.call(payload, 'totalBudget')) {
    if (payload.totalBudget === null || payload.totalBudget === '') {
      entries.push({ category: 'TOTAL', remove: true });
    } else {
      const val = Number(payload.totalBudget);
      if (!Number.isFinite(val) || val < 0) {
        errors.push('Total monthly budget must be 0 or greater.');
      } else {
        entries.push({ category: 'TOTAL', limit: Math.round(val * 100) / 100 });
      }
    }
  }

  if (payload.categoryLimits && typeof payload.categoryLimits === 'object') {
    for (const [rawCat, rawLimit] of Object.entries(payload.categoryLimits)) {
      const cat = normalizeCategory(rawCat);
      if (!cat) {
        errors.push(`Unknown category: ${rawCat}`);
        continue;
      }
      if (rawLimit === null || rawLimit === '') {
        entries.push({ category: cat, remove: true });
      } else {
        const val = Number(rawLimit);
        if (!Number.isFinite(val) || val < 0) {
          errors.push(`${cat} budget must be 0 or greater.`);
        } else {
          entries.push({ category: cat, limit: Math.round(val * 100) / 100 });
        }
      }
    }
  }

  return errors.length > 0
    ? { ok: false, status: 400, errors }
    : { ok: true, targetMonth, entries };
}

function computeBudgetStatus(limit, spent) {
  if (limit === null || limit === undefined || limit <= 0) {
    return { remaining: null, usedPct: null, alert: 'unset' };
  }
  const remaining = Math.round((limit - spent) * 100) / 100;
  const usedPct = Math.round((spent / limit) * 1000) / 10;
  let alert = 'ok';
  if (usedPct > 100) {
    alert = 'exceeded';
  } else if (usedPct >= 80) {
    alert = 'warning';
  }
  return { remaining, usedPct, alert };
}

function buildBudgetsResult(targetMonth, limitRows, spentRows) {
  const limitsMap = new Map();
  for (const r of limitRows) {
    limitsMap.set(r.category, Number(r.limit_amount));
  }

  const spentMap = new Map();
  let totalSpent = 0;
  for (const r of spentRows) {
    const val = Number(r.spent || 0);
    spentMap.set(r.category, val);
    totalSpent += val;
  }
  totalSpent = Math.round(totalSpent * 100) / 100;

  const totalBudget = limitsMap.has('TOTAL') ? limitsMap.get('TOTAL') : null;
  const totalStatus = computeBudgetStatus(totalBudget, totalSpent);

  const categories = ALLOWED_CATEGORIES.map((cat) => {
    const limit = limitsMap.has(cat) ? limitsMap.get(cat) : null;
    const spent = spentMap.get(cat) || 0;
    return {
      category: cat,
      limit,
      spent,
      ...computeBudgetStatus(limit, spent),
    };
  });

  const alerts = [];
  if (totalStatus.alert === 'exceeded' || totalStatus.alert === 'warning') {
    alerts.push({
      scope: 'Total Monthly Budget',
      level: totalStatus.alert,
      usedPct: totalStatus.usedPct,
      remaining: totalStatus.remaining,
    });
  }
  for (const c of categories) {
    if (c.alert === 'exceeded' || c.alert === 'warning') {
      alerts.push({
        scope: c.category,
        level: c.alert,
        usedPct: c.usedPct,
        remaining: c.remaining,
      });
    }
  }

  return {
    month: targetMonth,
    totalBudget,
    totalSpent,
    totalRemaining: totalStatus.remaining,
    totalUsedPct: totalStatus.usedPct,
    totalAlert: totalStatus.alert,
    categories,
    alerts,
  };
}

function buildSummaryResult({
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
}) {
  const normCategory = byCategory.map((r) => ({
    category: r.category,
    total: Number(r.total),
    count: Number(r.count),
  }));
  const normMonths = byMonth
    .map((r) => ({
      month: r.month,
      total: Number(r.total),
      count: Number(r.count),
    }))
    .reverse();
  const normDaily = dailyTrend.map((r) => ({
    date: r.date,
    total: Number(r.total),
    count: Number(r.count),
  }));

  const curMap = new Map(curCompRows.map((r) => [r.category, Number(r.total)]));
  const prevMap = new Map(prevCompRows.map((r) => [r.category, Number(r.total)]));

  const currentTotal =
    Math.round(Array.from(curMap.values()).reduce((a, b) => a + b, 0) * 100) / 100;
  const previousTotal =
    Math.round(Array.from(prevMap.values()).reduce((a, b) => a + b, 0) * 100) / 100;
  const delta = Math.round((currentTotal - previousTotal) * 100) / 100;
  const deltaPct =
    previousTotal > 0 ? Math.round((delta / previousTotal) * 1000) / 10 : null;

  const comparisonCategories = ALLOWED_CATEGORIES.map((cat) => ({
    category: cat,
    current: curMap.get(cat) || 0,
    previous: prevMap.get(cat) || 0,
  })).filter((item) => item.current > 0 || item.previous > 0);

  return {
    total: Number(overallRow?.total || 0),
    count: Number(overallRow?.count || 0),
    topCategory: normCategory.length > 0 ? normCategory[0] : null,
    byCategory: normCategory,
    byMonth: normMonths,
    dailyTrend: normDaily,
    trendMonth,
    monthComparison: {
      currentMonth: compareCurrentMonth,
      previousMonth: comparePrevMonth,
      currentTotal,
      previousTotal,
      delta,
      deltaPct,
      byCategory: comparisonCategories,
    },
    availableMonths,
  };
}

function getDemoSeedFixtures() {
  const curMonth = getCurrentMonthISO();
  const prevMonth = getPreviousMonth(curMonth);
  return {
    expenses: [
      { name: 'Grocery & Lunch', amount: 2400, category: 'Food', date: `${curMonth}-01`, note: 'Weekly groceries' },
      { name: 'Dinner Out', amount: 1850, category: 'Food', date: `${curMonth}-02`, note: 'Team dinner' },
      { name: 'Metro & Cab', amount: 1700, category: 'Travel', date: `${curMonth}-02`, note: 'Airport & metro pass' },
      { name: 'Electricity Bill', amount: 2100, category: 'Utilities', date: `${curMonth}-03`, note: 'Monthly power bill' },
      { name: 'Winter Jacket', amount: 2750, category: 'Shopping', date: `${curMonth}-04`, note: 'Exceeded shopping limit' },
      { name: 'Movie Tickets', amount: 800, category: 'Entertainment', date: `${curMonth}-05`, note: 'Weekend cinema' },
      { name: 'Supermarket Run', amount: 3100, category: 'Food', date: `${prevMonth}-14`, note: 'Monthly pantry stock' },
      { name: 'Intercity Train', amount: 1450, category: 'Travel', date: `${prevMonth}-19`, note: 'Weekend trip' },
      { name: 'Broadband & Water', amount: 2400, category: 'Utilities', date: `${prevMonth}-10`, note: 'Fiber internet + water' },
      { name: 'Books & Courses', amount: 1200, category: 'Education', date: `${prevMonth}-22`, note: 'Online workshop' },
    ],
    budgetsMonth: curMonth,
    budgets: [
      ['TOTAL', 14000],
      ['Food', 5000],
      ['Travel', 2000],
      ['Utilities', 3000],
      ['Shopping', 2500],
      ['Entertainment', 1500],
    ],
  };
}

module.exports = {
  ALLOWED_CATEGORIES,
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
  computeBudgetStatus,
  buildBudgetsResult,
  buildSummaryResult,
  getDemoSeedFixtures,
};
