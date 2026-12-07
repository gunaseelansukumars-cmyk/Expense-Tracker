'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../src/server');
const { createReceiptStorage } = require('../src/storage');
const { createExpenseStore } = require('../src/db');

async function startTestServer(extraOptions = {}) {
  const tmpUploads = fs.mkdtempSync(path.join(os.tmpdir(), 'expense-uploads-'));
  const app = createApp({
    dbPath: ':memory:',
    uploadsDir: tmpUploads,
    ...extraOptions,
  });
  await app.ready;
  await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve));
  const address = app.server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;

  return {
    baseUrl,
    tmpUploads,
    app,
    close: async () => {
      await new Promise((resolve, reject) =>
        app.server.close((err) => (err ? reject(err) : resolve()))
      );
      fs.rmSync(tmpUploads, { recursive: true, force: true });
    },
  };
}

function extractCookie(res) {
  const raw = res.headers.get('set-cookie');
  return raw ? raw.split(';')[0] : '';
}

test('Auth, cross-user isolation, CRUD, receipts, budgets (80%/100% alerts), and analytics', async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.close());

  const health = await (await fetch(`${ctx.baseUrl}/api/health`)).json();
  assert.equal(health.ok, true);
  assert.equal(health.dbProvider, 'sqlite');
  assert.equal(health.storageProvider, 'local');

  // 1. Guest requests are blocked (Milestone 9)
  const guestExpenses = await fetch(`${ctx.baseUrl}/api/expenses`);
  assert.equal(guestExpenses.status, 401);
  const guestBudgets = await fetch(`${ctx.baseUrl}/api/budgets`);
  assert.equal(guestBudgets.status, 401);

  // 2. Sign up User A and User B
  const signupA = await fetch(`${ctx.baseUrl}/api/auth/signup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Alice Tester',
      email: 'alice@example.com',
      password: 'Password123',
    }),
  });
  assert.equal(signupA.status, 201);
  const cookieA = extractCookie(signupA);
  assert.ok(cookieA.startsWith('sid='));

  const signupB = await fetch(`${ctx.baseUrl}/api/auth/signup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Bob Tester',
      email: 'bob@example.com',
      password: 'Password123',
    }),
  });
  assert.equal(signupB.status, 201);
  const cookieB = extractCookie(signupB);

  // 3. Receipt upload validation & authorized access (Milestone 8)
  const fakePngRes = await fetch(`${ctx.baseUrl}/api/receipts`, {
    method: 'POST',
    headers: {
      Cookie: cookieA,
      'Content-Type': 'image/png',
      'X-File-Name': 'fake.png',
    },
    body: Buffer.from('not-a-real-png'),
  });
  assert.equal(fakePngRes.status, 400);

  const validPngBytes = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0x00, 0x00, 0x00, 0x0d,
  ]);
  const uploadRes = await fetch(`${ctx.baseUrl}/api/receipts`, {
    method: 'POST',
    headers: {
      Cookie: cookieA,
      'Content-Type': 'image/png',
      'X-File-Name': 'lunch-bill.png',
    },
    body: validPngBytes,
  });
  assert.equal(uploadRes.status, 201);
  const uploaded = await uploadRes.json();
  assert.ok(uploaded.receipt_url.startsWith('/api/receipts/'));

  const receiptOwnerRes = await fetch(`${ctx.baseUrl}${uploaded.receipt_url}`, {
    headers: { Cookie: cookieA },
  });
  assert.equal(receiptOwnerRes.status, 200);

  const receiptOtherRes = await fetch(`${ctx.baseUrl}${uploaded.receipt_url}`, {
    headers: { Cookie: cookieB },
  });
  assert.equal(receiptOtherRes.status, 403);

  // 4. Create expenses for User A (Milestones 6 & 7)
  const exp1Res = await fetch(`${ctx.baseUrl}/api/expenses`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookieA },
    body: JSON.stringify({
      name: 'Grocery & Lunch',
      amount: 4250,
      category: 'Food',
      date: '2026-12-02',
      note: 'Weekly groceries',
      receipt_url: uploaded.receipt_url,
      receipt_name: uploaded.receipt_name,
    }),
  });
  assert.equal(exp1Res.status, 201);
  const exp1 = (await exp1Res.json()).expense;

  const exp2Res = await fetch(`${ctx.baseUrl}/api/expenses`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookieA },
    body: JSON.stringify({
      name: 'Winter Jacket',
      amount: 2750,
      category: 'Shopping',
      date: '2026-12-04',
      note: 'Exceeded shopping limit',
    }),
  });
  assert.equal(exp2Res.status, 201);
  const exp2 = (await exp2Res.json()).expense;

  const expPrevRes = await fetch(`${ctx.baseUrl}/api/expenses`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookieA },
    body: JSON.stringify({
      name: 'November Groceries',
      amount: 3000,
      category: 'Food',
      date: '2026-11-15',
      note: 'Last month',
    }),
  });
  assert.equal(expPrevRes.status, 201);

  // Cross-user isolation
  const crossGet = await fetch(`${ctx.baseUrl}/api/expenses/${exp1.id}`, {
    headers: { Cookie: cookieB },
  });
  assert.equal(crossGet.status, 404);

  const crossDelete = await fetch(`${ctx.baseUrl}/api/expenses/${exp1.id}`, {
    method: 'DELETE',
    headers: { Cookie: cookieB },
  });
  assert.equal(crossDelete.status, 404);

  // 5. Budgets & 80% / >100% alerts (Milestone 10)
  const saveBudgetRes = await fetch(`${ctx.baseUrl}/api/budgets`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Cookie: cookieA },
    body: JSON.stringify({
      month: '2026-12',
      totalBudget: 10000,
      categoryLimits: {
        Food: 5000,
        Shopping: 2500,
      },
    }),
  });
  assert.equal(saveBudgetRes.status, 200);
  const budgetData = await saveBudgetRes.json();
  assert.equal(budgetData.totalSpent, 7000);
  assert.equal(budgetData.totalRemaining, 3000);

  const foodBudget = budgetData.categories.find((c) => c.category === 'Food');
  assert.equal(foodBudget.usedPct, 85);
  assert.equal(foodBudget.alert, 'warning');

  const shopBudget = budgetData.categories.find((c) => c.category === 'Shopping');
  assert.equal(shopBudget.usedPct, 110);
  assert.equal(shopBudget.alert, 'exceeded');

  // Deleting exp2 recalculates budget immediately
  const delExp2 = await fetch(`${ctx.baseUrl}/api/expenses/${exp2.id}`, {
    method: 'DELETE',
    headers: { Cookie: cookieA },
  });
  assert.equal(delExp2.status, 200);

  const budgetAfterDelete = await (
    await fetch(`${ctx.baseUrl}/api/budgets?month=2026-12`, { headers: { Cookie: cookieA } })
  ).json();
  assert.equal(budgetAfterDelete.totalSpent, 4250);
  assert.equal(budgetAfterDelete.totalRemaining, 5750);

  // 6. Summary & Analytics (Milestone 11)
  const summary = await (
    await fetch(`${ctx.baseUrl}/api/expenses/summary?month=2026-12`, {
      headers: { Cookie: cookieA },
    })
  ).json();
  assert.equal(summary.total, 4250);
  assert.equal(summary.monthComparison.currentTotal, 4250);
  assert.equal(summary.monthComparison.previousTotal, 3000);
  assert.equal(summary.monthComparison.delta, 1250);

  // 7. Remove receipt attachment
  const delReceiptRes = await fetch(`${ctx.baseUrl}/api/expenses/${exp1.id}/receipt`, {
    method: 'DELETE',
    headers: { Cookie: cookieA },
  });
  assert.equal(delReceiptRes.status, 200);
  assert.equal((await delReceiptRes.json()).expense.receipt_url, '');

  // 8. Demo login & logout
  const demoRes = await fetch(`${ctx.baseUrl}/api/auth/demo`, { method: 'POST' });
  assert.equal(demoRes.status, 200);
  const demoCookie = extractCookie(demoRes);
  const demoList = await (
    await fetch(`${ctx.baseUrl}/api/expenses`, { headers: { Cookie: demoCookie } })
  ).json();
  assert.ok(demoList.count >= 6);

  const logoutRes = await fetch(`${ctx.baseUrl}/api/auth/logout`, {
    method: 'POST',
    headers: { Cookie: demoCookie },
  });
  assert.equal(logoutRes.status, 200);
  const meAfterLogout = await (
    await fetch(`${ctx.baseUrl}/api/auth/me`, { headers: { Cookie: demoCookie } })
  ).json();
  assert.equal(meAfterLogout.user, null);
});

test('Cloud storage adapters: Cloudinary and AWS S3 SigV4 upload & delete', async () => {
  const pngBytes = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0x00, 0x00, 0x00, 0x0d,
  ]);

  // Cloudinary adapter
  const cloudCalls = [];
  const cloudinaryStorage = createReceiptStorage({
    env: {
      CLOUDINARY_CLOUD_NAME: 'demo-cloud',
      CLOUDINARY_API_KEY: 'key123',
      CLOUDINARY_API_SECRET: 'secret456',
    },
    fetchImpl: async (url, init) => {
      cloudCalls.push({ url, method: init.method });
      if (url.endsWith('/image/upload')) {
        return new Response(
          JSON.stringify({
            secure_url: 'https://res.cloudinary.com/demo-cloud/image/upload/v123/expense-tracker/user-1/abc.png',
          }),
          { status: 200 }
        );
      }
      return new Response(JSON.stringify({ result: 'ok' }), { status: 200 });
    },
  });

  assert.equal(cloudinaryStorage.provider, 'cloudinary');
  const cloudUploaded = await cloudinaryStorage.uploadReceipt({
    userId: 1,
    buffer: pngBytes,
    contentType: 'image/png',
    originalName: 'bill.png',
  });
  assert.match(cloudUploaded.receipt_url, /^https:\/\/res\.cloudinary\.com\//);
  assert.equal(cloudUploaded.provider, 'cloudinary');
  await cloudinaryStorage.deleteReceipt(cloudUploaded.receipt_url);
  assert.equal(cloudCalls.length, 2);
  assert.match(cloudCalls[1].url, /\/image\/destroy$/);

  // S3 adapter
  const s3Calls = [];
  const s3Storage = createReceiptStorage({
    env: {
      S3_BUCKET: 'my-receipts',
      S3_REGION: 'us-east-1',
      S3_ACCESS_KEY_ID: 'AKIAEXAMPLE',
      S3_SECRET_ACCESS_KEY: 'secretkeyexample',
    },
    fetchImpl: async (url, init) => {
      s3Calls.push({ url, method: init.method, headers: init.headers });
      return new Response('', { status: 200 });
    },
  });

  assert.equal(s3Storage.provider, 's3');
  const s3Uploaded = await s3Storage.uploadReceipt({
    userId: 2,
    buffer: pngBytes,
    contentType: 'image/png',
    originalName: 'receipt.png',
  });
  assert.match(s3Uploaded.receipt_url, /^https:\/\/my-receipts\.s3\.us-east-1\.amazonaws\.com\/receipts\/user-2\//);
  assert.match(s3Calls[0].headers.Authorization, /^AWS4-HMAC-SHA256 Credential=AKIAEXAMPLE\//);
  await s3Storage.deleteReceipt(s3Uploaded.receipt_url);
  assert.equal(s3Calls.length, 2);
  assert.equal(s3Calls[1].method, 'DELETE');
});

test('Google OAuth 2.0 redirect, state validation, and callback login', async (t) => {
  const mockFetch = async (url) => {
    if (url.includes('oauth2.googleapis.com/token')) {
      return new Response(JSON.stringify({ access_token: 'mock-access-token' }), { status: 200 });
    }
    if (url.includes('googleapis.com/oauth2/v2/userinfo')) {
      return new Response(
        JSON.stringify({
          id: 'google-uid-42',
          email: 'google.user@example.com',
          name: 'Google User',
        }),
        { status: 200 }
      );
    }
    return new Response('{}', { status: 404 });
  };

  const ctx = await startTestServer({
    env: {
      GOOGLE_CLIENT_ID: 'client-id-123',
      GOOGLE_CLIENT_SECRET: 'client-secret-456',
    },
    fetchImpl: mockFetch,
  });
  t.after(() => ctx.close());

  const meRes = await (await fetch(`${ctx.baseUrl}/api/auth/me`)).json();
  assert.equal(meRes.googleOAuthEnabled, true);

  const authRedirect = await fetch(`${ctx.baseUrl}/api/auth/google`, {
    redirect: 'manual',
  });
  assert.equal(authRedirect.status, 302);
  const location = new URL(authRedirect.headers.get('location'));
  assert.equal(location.origin, 'https://accounts.google.com');
  const stateParam = location.searchParams.get('state');
  assert.ok(stateParam);

  // Error query param redirects cleanly to UI with ?authError=
  const deniedRedirect = await fetch(
    `${ctx.baseUrl}/api/auth/google/callback?error=access_denied`,
    { redirect: 'manual' }
  );
  assert.equal(deniedRedirect.status, 302);
  assert.match(deniedRedirect.headers.get('location'), /\?authError=/);

  // Valid callback creates Google user and sets session cookie
  const cbRes = await fetch(
    `${ctx.baseUrl}/api/auth/google/callback?code=auth-code-1&state=${encodeURIComponent(stateParam)}`,
    { redirect: 'manual' }
  );
  assert.equal(cbRes.status, 302);
  assert.equal(cbRes.headers.get('location'), '/');
  const googleCookie = extractCookie(cbRes);
  assert.ok(googleCookie.startsWith('sid='));

  const authedMe = await (
    await fetch(`${ctx.baseUrl}/api/auth/me`, { headers: { Cookie: googleCookie } })
  ).json();
  assert.equal(authedMe.user.email, 'google.user@example.com');
  assert.equal(authedMe.user.authProvider, 'google');
});

test('PostgreSQL adapter initializes schema and executes parameterized queries', async () => {
  const executed = [];
  const mockPool = {
    async query(sql, params = []) {
      executed.push({ sql, params });
      if (/FROM users WHERE email = \$1/i.test(sql)) {
        return { rows: [] };
      }
      if (/INSERT INTO users/i.test(sql)) {
        return {
          rows: [
            {
              id: 7,
              name: params[0],
              email: params[1],
              auth_provider: 'local',
              created_at: '2026-12-03T00:00:00Z',
            },
          ],
        };
      }
      if (/INSERT INTO expenses/i.test(sql)) {
        return {
          rows: [
            {
              id: 11,
              user_id: params[0],
              name: params[1],
              amount: params[2],
              category: params[3],
              date: params[4],
              note: params[5],
              receipt_url: params[6],
              receipt_name: params[7],
            },
          ],
        };
      }
      return { rows: [] };
    },
    async end() {},
  };

  const pgStore = createExpenseStore({ pgPool: mockPool });
  assert.equal(pgStore.provider, 'postgres');
  await pgStore.init();
  assert.match(executed[0].sql, /CREATE TABLE IF NOT EXISTS users/);
  assert.match(executed[0].sql, /CREATE TABLE IF NOT EXISTS budgets/);

  const userRes = await pgStore.createUser({
    name: 'PG User',
    email: 'pg@example.com',
    password: 'Password123',
  });
  assert.equal(userRes.ok, true);
  assert.equal(userRes.user.id, 7);

  const expRes = await pgStore.createExpense(7, {
    name: 'Lunch',
    amount: 350,
    category: 'Food',
    date: '2026-12-03',
    note: 'Pg test',
  });
  assert.equal(expRes.ok, true);
  assert.equal(expRes.expense.id, 11);
  await pgStore.close();
});

test('Production hardening: security headers, HTTPS Secure cookie, demo flag, rate limiting, favicon', async (t) => {
  const ctx = await startTestServer({
    env: {
      ENABLE_DEMO_LOGIN: 'false',
      AUTH_RATE_LIMIT_MAX: '2',
    },
  });
  t.after(() => ctx.close());

  // Security headers & favicon
  const favRes = await fetch(`${ctx.baseUrl}/favicon.svg`);
  assert.equal(favRes.status, 200);
  assert.equal(favRes.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(favRes.headers.get('x-frame-options'), 'DENY');

  // Demo login disabled flag
  const meData = await (await fetch(`${ctx.baseUrl}/api/auth/me`)).json();
  assert.equal(meData.demoEnabled, false);

  const demoBlocked = await fetch(`${ctx.baseUrl}/api/auth/demo`, { method: 'POST' });
  assert.equal(demoBlocked.status, 403);

  // HTTPS proxy sets Secure cookie flag
  const signupHttps = await fetch(`${ctx.baseUrl}/api/auth/signup`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Forwarded-Proto': 'https',
    },
    body: JSON.stringify({
      name: 'Prod User',
      email: 'prod@example.com',
      password: 'Password123',
    }),
  });
  assert.equal(signupHttps.status, 201);
  const setCookieHeader = signupHttps.headers.get('set-cookie') || '';
  assert.match(setCookieHeader, /HttpOnly/i);
  assert.match(setCookieHeader, /Secure/i);

  // Rate limiting on login (max 2 attempts allowed, 3rd returns 429)
  const login1 = await fetch(`${ctx.baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'prod@example.com', password: 'wrong' }),
  });
  assert.equal(login1.status, 401);

  const login2 = await fetch(`${ctx.baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'prod@example.com', password: 'wrong' }),
  });
  assert.equal(login2.status, 401);

  const login3 = await fetch(`${ctx.baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'prod@example.com', password: 'wrong' }),
  });
  assert.equal(login3.status, 429);
  assert.ok(Number(login3.headers.get('retry-after')) >= 1);
});
