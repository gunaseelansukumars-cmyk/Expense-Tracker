'use strict';

const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const crypto = require('node:crypto');
const { URL } = require('node:url');
const { loadEnvFile } = require('./env');
const { ALLOWED_CATEGORIES, createExpenseStore } = require('./db');
const { createReceiptStorage } = require('./storage');

const PUBLIC_DIR = path.join(__dirname, '..', 'public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.pdf': 'application/pdf',
  '.ico': 'image/x-icon',
};

const MAX_JSON_BYTES = 64 * 1024;
const MAX_RECEIPT_BYTES = 5 * 1024 * 1024; // 5 MB

function getSecurityHeaders({ allowSameOriginFrame = false } = {}) {
  return {
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': allowSameOriginFrame ? 'SAMEORIGIN' : 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  };
}

function sendJson(res, statusCode, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    ...getSecurityHeaders(),
    ...extraHeaders,
  });
  res.end(body);
}

function readRawBody(req, maxBytes) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];

    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        const err = new Error(
          `File or request body exceeds limit (${Math.round(maxBytes / (1024 * 1024))} MB).`
        );
        err.statusCode = 413;
        reject(err);
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', (err) => reject(err));
  });
}

async function readJsonBody(req) {
  const buf = await readRawBody(req, MAX_JSON_BYTES);
  const raw = buf.toString('utf8').trim();
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    const err = new Error('Invalid JSON in request body.');
    err.statusCode = 400;
    throw err;
  }
}

function parseCookies(req) {
  const header = req.headers.cookie || '';
  const cookies = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      cookies[key] = decodeURIComponent(val);
    }
  }
  return cookies;
}

function isHttpsRequest(req, env) {
  const fwdProto = String(req?.headers?.['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  if (fwdProto === 'https') return true;
  if (req?.socket?.encrypted) return true;
  return env?.FORCE_SECURE_COOKIE === 'true';
}

function buildSessionCookie(token, maxAgeSeconds = 7 * 24 * 60 * 60, secure = false) {
  return `sid=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${maxAgeSeconds}${
    secure ? '; Secure' : ''
  }`;
}

function getClientIp(req) {
  const fwd = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return fwd || req.socket?.remoteAddress || 'unknown';
}

function createRateLimiter({ windowMs = 15 * 60 * 1000, maxAttempts = 30 } = {}) {
  const buckets = new Map();
  return function checkLimit(key) {
    const now = Date.now();
    const recent = (buckets.get(key) || []).filter((ts) => now - ts < windowMs);
    if (recent.length >= maxAttempts) {
      const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - recent[0])) / 1000));
      buckets.set(key, recent);
      return { allowed: false, retryAfterSec };
    }
    recent.push(now);
    buckets.set(key, recent);
    if (buckets.size > 5000) {
      for (const [k, list] of buckets.entries()) {
        if (list.every((ts) => now - ts >= windowMs)) buckets.delete(k);
      }
    }
    return { allowed: true };
  };
}

function parsePositiveId(rawId) {
  if (!/^\d+$/.test(rawId)) return null;
  const id = Number(rawId);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function serveStaticFile(req, res, publicDir, pathname) {
  const safePath = pathname === '/' ? '/index.html' : pathname;
  const resolvedPublic = path.resolve(publicDir);
  const targetPath = path.resolve(path.join(resolvedPublic, safePath));

  if (!targetPath.startsWith(resolvedPublic + path.sep) && targetPath !== resolvedPublic) {
    sendJson(res, 403, { error: 'Forbidden' });
    return;
  }

  fs.stat(targetPath, (statErr, stats) => {
    if (statErr || !stats.isFile()) {
      sendJson(res, 404, { error: 'Not found' });
      return;
    }

    const ext = path.extname(targetPath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const cacheControl = ext === '.html' ? 'no-cache' : 'public, max-age=300';

    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': stats.size,
      'Cache-Control': cacheControl,
      ...getSecurityHeaders(),
    });
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    fs.createReadStream(targetPath).pipe(res);
  });
}

/**
 * Creates the HTTP server, database store (SQLite or PostgreSQL),
 * receipt storage (Local, Cloudinary, or S3), auth sessions, and REST APIs.
 */
function createApp(options = {}) {
  const env = options.env || process.env;
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const publicDir = options.publicDir || PUBLIC_DIR;

  const store =
    options.store ||
    createExpenseStore({
      dbPath: options.dbPath,
      databaseUrl: options.databaseUrl,
      pgPool: options.pgPool,
      env,
    });

  const storage =
    options.storage ||
    createReceiptStorage({
      uploadsDir: options.uploadsDir,
      env,
      fetchImpl,
    });

  const ready = store.init();
  const googleOAuthStates = new Map();
  const demoEnabled = env.ENABLE_DEMO_LOGIN !== 'false';
  const checkAuthRateLimit = createRateLimiter({
    windowMs: Number(env.AUTH_RATE_WINDOW_MS) || 15 * 60 * 1000,
    maxAttempts: Number(options.authRateLimitMax || env.AUTH_RATE_LIMIT_MAX) || 30,
  });

  function getGoogleConfig(req) {
    const clientId = env.GOOGLE_CLIENT_ID || '';
    const clientSecret = env.GOOGLE_CLIENT_SECRET || '';
    const host = req?.headers?.host || '127.0.0.1:3000';
    const proto = req?.headers['x-forwarded-proto'] || 'http';
    const redirectUri =
      env.GOOGLE_REDIRECT_URI || `${proto}://${host}/api/auth/google/callback`;
    return {
      enabled: Boolean(clientId && clientSecret),
      clientId,
      clientSecret,
      redirectUri,
    };
  }

  async function getAuthContext(req) {
    const cookies = parseCookies(req);
    const token = cookies.sid || null;
    const user = token ? await store.getUserBySessionToken(token) : null;
    return { token, user };
  }

  const server = http.createServer(async (req, res) => {
    const reqUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = decodeURIComponent(reqUrl.pathname);
    const method = (req.method || 'GET').toUpperCase();

    try {
      await ready;

      // Health
      if (pathname === '/api/health' && method === 'GET') {
        sendJson(res, 200, {
          ok: true,
          dbProvider: store.provider,
          storageProvider: storage.provider,
          categories: ALLOWED_CATEGORIES,
        });
        return;
      }

      // Auth endpoints
      if (pathname === '/api/auth/me' && method === 'GET') {
        const { user } = await getAuthContext(req);
        const googleCfg = getGoogleConfig(req);
        sendJson(res, 200, {
          user,
          googleOAuthEnabled: googleCfg.enabled,
          demoEnabled,
          dbProvider: store.provider,
          storageProvider: storage.provider,
        });
        return;
      }

      if (pathname === '/api/auth/signup' && method === 'POST') {
        const rate = checkAuthRateLimit(`signup:${getClientIp(req)}`);
        if (!rate.allowed) {
          sendJson(
            res,
            429,
            { error: 'Too many signup attempts. Please wait and try again.' },
            { 'Retry-After': String(rate.retryAfterSec) }
          );
          return;
        }
        const body = await readJsonBody(req);
        const created = await store.createUser({
          name: body.name,
          email: body.email,
          password: body.password,
        });
        if (!created.ok) {
          sendJson(res, created.status, {
            error: created.errors[0],
            errors: created.errors,
          });
          return;
        }
        const session = await store.createSession(created.user.id);
        sendJson(
          res,
          201,
          { user: created.user },
          {
            'Set-Cookie': buildSessionCookie(
              session.token,
              7 * 24 * 60 * 60,
              isHttpsRequest(req, env)
            ),
          }
        );
        return;
      }

      if (pathname === '/api/auth/login' && method === 'POST') {
        const rate = checkAuthRateLimit(`login:${getClientIp(req)}`);
        if (!rate.allowed) {
          sendJson(
            res,
            429,
            { error: 'Too many login attempts. Please wait and try again.' },
            { 'Retry-After': String(rate.retryAfterSec) }
          );
          return;
        }
        const body = await readJsonBody(req);
        const auth = await store.authenticateUser({
          email: body.email,
          password: body.password,
        });
        if (!auth.ok) {
          sendJson(res, auth.status, {
            error: auth.errors[0],
            errors: auth.errors,
          });
          return;
        }
        const session = await store.createSession(auth.user.id);
        sendJson(
          res,
          200,
          { user: auth.user },
          {
            'Set-Cookie': buildSessionCookie(
              session.token,
              7 * 24 * 60 * 60,
              isHttpsRequest(req, env)
            ),
          }
        );
        return;
      }

      if (pathname === '/api/auth/demo' && method === 'POST') {
        if (!demoEnabled) {
          sendJson(res, 403, { error: 'Demo account is disabled on this deployment.' });
          return;
        }
        const rate = checkAuthRateLimit(`demo:${getClientIp(req)}`);
        if (!rate.allowed) {
          sendJson(
            res,
            429,
            { error: 'Too many demo login attempts. Please wait and try again.' },
            { 'Retry-After': String(rate.retryAfterSec) }
          );
          return;
        }
        const demoUser = await store.getOrSeedDemoUser();
        const session = await store.createSession(demoUser.id);
        sendJson(
          res,
          200,
          { user: demoUser },
          {
            'Set-Cookie': buildSessionCookie(
              session.token,
              7 * 24 * 60 * 60,
              isHttpsRequest(req, env)
            ),
          }
        );
        return;
      }

      if (pathname === '/api/auth/logout' && method === 'POST') {
        const { token } = await getAuthContext(req);
        if (token) {
          await store.deleteSession(token);
        }
        sendJson(
          res,
          200,
          { ok: true },
          { 'Set-Cookie': buildSessionCookie('', 0, isHttpsRequest(req, env)) }
        );
        return;
      }

      if (pathname === '/api/auth/google' && method === 'GET') {
        const googleCfg = getGoogleConfig(req);
        if (!googleCfg.enabled) {
          sendJson(res, 501, {
            error:
              'Google OAuth is not configured yet. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env to enable Continue with Google.',
          });
          return;
        }
        const stateToken = crypto.randomBytes(16).toString('hex');
        googleOAuthStates.set(stateToken, Date.now() + 10 * 60 * 1000);
        const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
        authUrl.searchParams.set('client_id', googleCfg.clientId);
        authUrl.searchParams.set('redirect_uri', googleCfg.redirectUri);
        authUrl.searchParams.set('response_type', 'code');
        authUrl.searchParams.set('scope', 'openid email profile');
        authUrl.searchParams.set('state', stateToken);
        res.writeHead(302, { Location: authUrl.toString() });
        res.end();
        return;
      }

      if (pathname === '/api/auth/google/callback' && method === 'GET') {
        const googleCfg = getGoogleConfig(req);
        if (!googleCfg.enabled) {
          res.writeHead(302, {
            Location: '/?authError=' + encodeURIComponent('Google OAuth is not configured on the server.'),
          });
          res.end();
          return;
        }

        const oauthError = reqUrl.searchParams.get('error');
        if (oauthError) {
          res.writeHead(302, {
            Location: '/?authError=' + encodeURIComponent(`Google sign-in failed: ${oauthError}`),
          });
          res.end();
          return;
        }

        const code = reqUrl.searchParams.get('code');
        const stateToken = reqUrl.searchParams.get('state');
        const stateExpiry = stateToken ? googleOAuthStates.get(stateToken) : null;
        googleOAuthStates.delete(stateToken);

        if (!code || !stateExpiry || stateExpiry < Date.now()) {
          res.writeHead(302, {
            Location: '/?authError=' + encodeURIComponent('Invalid or expired Google OAuth state.'),
          });
          res.end();
          return;
        }

        const tokenRes = await fetchImpl('https://oauth2.googleapis.com/token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            code,
            client_id: googleCfg.clientId,
            client_secret: googleCfg.clientSecret,
            redirect_uri: googleCfg.redirectUri,
            grant_type: 'authorization_code',
          }),
        });
        const tokenData = await tokenRes.json().catch(() => ({}));
        if (!tokenRes.ok || !tokenData.access_token) {
          res.writeHead(302, {
            Location: '/?authError=' + encodeURIComponent('Failed to exchange Google OAuth code.'),
          });
          res.end();
          return;
        }

        const profileRes = await fetchImpl('https://www.googleapis.com/oauth2/v2/userinfo', {
          headers: { Authorization: `Bearer ${tokenData.access_token}` },
        });
        const profile = await profileRes.json().catch(() => ({}));
        if (!profileRes.ok || !profile.email || !profile.id) {
          res.writeHead(302, {
            Location: '/?authError=' + encodeURIComponent('Failed to retrieve Google profile.'),
          });
          res.end();
          return;
        }

        const user = await store.upsertGoogleUser({
          googleId: String(profile.id),
          email: profile.email,
          name: profile.name || profile.email.split('@')[0],
        });
        const session = await store.createSession(user.id);
        res.writeHead(302, {
          Location: '/',
          'Set-Cookie': buildSessionCookie(
            session.token,
            7 * 24 * 60 * 60,
            isHttpsRequest(req, env)
          ),
          ...getSecurityHeaders(),
        });
        res.end();
        return;
      }

      // All remaining /api/* endpoints require authentication
      if (pathname.startsWith('/api/')) {
        const { user } = await getAuthContext(req);
        if (!user) {
          sendJson(res, 401, { error: 'Authentication required. Please log in.' });
          return;
        }

        // Receipt Upload (POST /api/receipts)
        if (pathname === '/api/receipts' && method === 'POST') {
          const contentType = String(req.headers['content-type'] || '')
            .split(';')[0]
            .trim()
            .toLowerCase();
          const buf = await readRawBody(req, MAX_RECEIPT_BYTES);
          const originalName = req.headers['x-file-name']
            ? decodeURIComponent(String(req.headers['x-file-name']))
            : '';

          const uploaded = await storage.uploadReceipt({
            userId: user.id,
            buffer: buf,
            contentType,
            originalName,
          });
          sendJson(res, 201, uploaded);
          return;
        }

        // Serve Local Uploaded Receipt (GET /api/receipts/:filename)
        const receiptMatch = pathname.match(/^\/api\/receipts\/([^/]+)$/);
        if (receiptMatch && method === 'GET') {
          const filename = receiptMatch[1];
          const filePath = storage.resolveLocalFile(filename);
          if (!/^\d+-[a-f0-9-]+\.(jpg|png|webp|pdf)$/i.test(filename)) {
            sendJson(res, 400, { error: 'Invalid receipt identifier.' });
            return;
          }

          const ownerPrefix = `${user.id}-`;
          const receiptUrl = `/api/receipts/${filename}`;
          const ownsFile =
            filename.startsWith(ownerPrefix) ||
            Boolean(await store.getReceiptOwnerCheck(user.id, receiptUrl));

          if (!ownsFile) {
            sendJson(res, 403, { error: 'Access denied to this receipt.' });
            return;
          }

          if (!filePath) {
            sendJson(res, 404, { error: 'Receipt file not found.' });
            return;
          }

          const ext = path.extname(filename).toLowerCase();
          const stats = fs.statSync(filePath);
          res.writeHead(200, {
            'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
            'Content-Length': stats.size,
            'Cache-Control': 'private, max-age=3600',
            ...getSecurityHeaders({ allowSameOriginFrame: true }),
          });
          fs.createReadStream(filePath).pipe(res);
          return;
        }

        // Budgets
        if (pathname === '/api/budgets') {
          if (method === 'GET') {
            const month = reqUrl.searchParams.get('month') || '';
            const budgets = await store.getBudgets(user.id, month);
            sendJson(res, 200, budgets);
            return;
          }
          if (method === 'PUT') {
            const body = await readJsonBody(req);
            const saved = await store.saveBudgets(user.id, body);
            if (!saved.ok) {
              sendJson(res, saved.status, {
                error: saved.errors[0],
                errors: saved.errors,
              });
              return;
            }
            sendJson(res, 200, saved.budgets);
            return;
          }
          sendJson(res, 405, { error: `Method ${method} not allowed on /api/budgets.` });
          return;
        }

        if (pathname === '/api/budgets/copy-previous' && method === 'POST') {
          const body = await readJsonBody(req);
          const copied = await store.copyPreviousMonthBudgets(user.id, body.month);
          if (!copied.ok) {
            sendJson(res, copied.status, {
              error: copied.errors[0],
              errors: copied.errors,
            });
            return;
          }
          sendJson(res, 200, copied.budgets);
          return;
        }

        // Summary / Charts
        if (pathname === '/api/expenses/summary' && method === 'GET') {
          const month = reqUrl.searchParams.get('month') || '';
          const category = reqUrl.searchParams.get('category') || '';
          const summary = await store.getSummary(user.id, { month, category });
          sendJson(res, 200, summary);
          return;
        }

        // Expenses Collection
        if (pathname === '/api/expenses') {
          if (method === 'GET') {
            const category = reqUrl.searchParams.get('category') || '';
            const month = reqUrl.searchParams.get('month') || '';
            const search = reqUrl.searchParams.get('search') || '';
            const result = await store.listExpenses(user.id, { category, month, search });
            sendJson(res, 200, result);
            return;
          }

          if (method === 'POST') {
            const body = await readJsonBody(req);
            const created = await store.createExpense(user.id, body);
            if (!created.ok) {
              sendJson(res, created.status, {
                error: created.errors[0],
                errors: created.errors,
              });
              return;
            }
            sendJson(res, 201, { expense: created.expense });
            return;
          }

          sendJson(res, 405, { error: `Method ${method} not allowed on /api/expenses.` });
          return;
        }

        // Delete receipt attachment from an expense
        const expReceiptMatch = pathname.match(/^\/api\/expenses\/([^/]+)\/receipt$/);
        if (expReceiptMatch && method === 'DELETE') {
          const id = parsePositiveId(expReceiptMatch[1]);
          if (!id) {
            sendJson(res, 400, { error: 'Expense ID must be a positive integer.' });
            return;
          }
          const existing = await store.getExpenseById(user.id, id);
          if (!existing) {
            sendJson(res, 404, { error: 'Expense not found.' });
            return;
          }
          if (existing.receipt_url) {
            await storage.deleteReceipt(existing.receipt_url);
          }
          const updated = await store.updateExpense(
            user.id,
            id,
            { receipt_url: '', receipt_name: '' },
            { partial: true }
          );
          sendJson(res, 200, { expense: updated.expense });
          return;
        }

        // Single Expense Item
        const itemMatch = pathname.match(/^\/api\/expenses\/([^/]+)$/);
        if (itemMatch) {
          const id = parsePositiveId(itemMatch[1]);
          if (!id) {
            sendJson(res, 400, { error: 'Expense ID must be a positive integer.' });
            return;
          }

          if (method === 'GET') {
            const expense = await store.getExpenseById(user.id, id);
            if (!expense) {
              sendJson(res, 404, { error: 'Expense not found.' });
              return;
            }
            sendJson(res, 200, { expense });
            return;
          }

          if (method === 'PUT' || method === 'PATCH') {
            const existing = await store.getExpenseById(user.id, id);
            const body = await readJsonBody(req);
            const updated = await store.updateExpense(user.id, id, body, {
              partial: method === 'PATCH',
            });
            if (!updated.ok) {
              sendJson(res, updated.status, {
                error: updated.errors[0],
                errors: updated.errors,
              });
              return;
            }
            if (
              existing &&
              existing.receipt_url &&
              existing.receipt_url !== updated.expense.receipt_url
            ) {
              await storage.deleteReceipt(existing.receipt_url);
            }
            sendJson(res, 200, { expense: updated.expense });
            return;
          }

          if (method === 'DELETE') {
            const deleted = await store.deleteExpense(user.id, id);
            if (!deleted.ok) {
              sendJson(res, deleted.status, {
                error: deleted.errors[0],
                errors: deleted.errors,
              });
              return;
            }
            if (deleted.deleted.receipt_url) {
              await storage.deleteReceipt(deleted.deleted.receipt_url);
            }
            sendJson(res, 200, { deleted: deleted.deleted });
            return;
          }

          sendJson(res, 405, { error: `Method ${method} not allowed.` });
          return;
        }

        sendJson(res, 404, { error: 'API endpoint not found.' });
        return;
      }

      if (method !== 'GET' && method !== 'HEAD') {
        sendJson(res, 405, { error: 'Method not allowed.' });
        return;
      }

      serveStaticFile(req, res, publicDir, pathname);
    } catch (err) {
      const status = err.statusCode || 500;
      sendJson(res, status, {
        error: status === 500 ? 'Internal server error.' : err.message,
      });
    }
  });

  server.on('close', () => {
    store.close().catch(() => {});
  });

  return { server, store, storage, ready };
}

if (require.main === module) {
  loadEnvFile();
  const port = Number(process.env.PORT) || 3000;
  const host = process.env.HOST || (process.env.PORT ? '0.0.0.0' : '127.0.0.1');
  const { server, store, storage, ready } = createApp();

  function shutdown(signal) {
    console.log(`Received ${signal}, shutting down gracefully...`);
    server.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 5000).unref();
  }

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.error(
        `Port ${port} is already in use. The Expense Tracker may already be running; stop the existing process or set PORT to another available port.`
      );
    } else {
      console.error('Failed to start HTTP server:', err);
    }
    process.exit(1);
  });

  ready
    .then(() => {
      server.listen(port, host, () => {
        console.log(
          `Expense Tracker running at http://${host}:${port} [db=${store.provider}, storage=${storage.provider}]`
        );
      });
    })
    .catch((err) => {
      console.error('Failed to initialize database:', err);
      process.exit(1);
    });
}

module.exports = {
  createApp,
};
