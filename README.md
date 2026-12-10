# Personal Expense & Budget Tracker

Full-stack Personal Expense & Budget Tracker implementing the full 11-milestone roadmap: daily expense CRUD, persistent SQLite or PostgreSQL database, local or cloud receipt uploads (Cloudinary / AWS S3), user authentication & authorization (Email/Password + Google OAuth), monthly category budgets with 80%/100% alerts, CSV export, dark/light themes (60-30-10 Polar White, Glacier Blue, Racing Red `#E4002B`), and interactive charts.

## Implemented Milestones (1–11)

- **Milestones 1–5 (Frontend & Insights)**: Add/edit/delete expenses (`name`, `amount`, `category`, `date`, `note`), category pills, month filter, text search, sorted newest-first, dynamic totals, top category, and CSV export.
- **Milestones 6–7 (REST API & Relational Database)**: Dual database adapter ([src/db.js](src/db.js)) supporting local SQLite (`data/expenses.db`, default) or PostgreSQL (`DATABASE_URL`) with `users`, `sessions`, `expenses`, and `budgets` tables.
- **Milestone 8 (Cloud & Local Receipt Storage)**: Pluggable storage ([src/storage.js](src/storage.js)) supporting **Cloudinary**, **AWS S3 / S3-compatible**, or **local disk** (`data/uploads/`) for JPG, PNG, WEBP, or PDF receipts (up to 5 MB, magic-byte verified), with modal preview, replace, and delete actions.
- **Milestone 9 (Authentication & Authorization)**: Email/password Sign Up, Log In, Log Out (`scrypt` password hashing + `HttpOnly` / `Secure` session cookies), strict per-user authorization, rate limiting on auth routes, **Continue with Google** OAuth 2.0, plus an optional Demo Account (`ENABLE_DEMO_LOGIN`).
- **Milestone 10 (Monthly Budgets & Alerts)**: Set total monthly budget and per-category limits per month (`YYYY-MM`), auto-calculate remaining budget & % used, copy previous month's limits, and show warnings at `>= 80%` and alerts when `> 100%`.
- **Milestone 11 (Charts & Analytics)**:
  - Category Share Donut Chart
  - Spending by Category Bar Chart
  - Daily Spending Trend Line Chart
  - Budget Progress Bars (total & per category)
  - This Month vs. Last Month Comparison Chart
  - Clickable Monthly Spending Summary

## Running Locally

Requires Node.js >= 22.

```bash
npm start
```

Open <http://127.0.0.1:3000> in your browser.

## Deploying Online for Users

### Vercel

The repository includes a Vercel serverless adapter and route configuration. Import the GitHub repository into Vercel. For persistent user data, add `DATABASE_URL` and `PGSSLMODE=require` in Project Settings → Environment Variables, then redeploy. Without PostgreSQL, the app uses temporary SQLite under `/tmp`, which may be cleared between function instances. Configure Cloudinary or S3 environment variables for persistent receipt uploads; local uploads on Vercel are also temporary.

1. **Push this repository to GitHub** (`.gitignore` excludes `node_modules/`, `data/`, and `.env`).
2. **Deploy with Render ([render.yaml](render.yaml))**:
   - Connect your GitHub repo in Render → Blueprints (`New +` → `Blueprint`).
   - Render provisions the Node web service, PostgreSQL database (`DATABASE_URL`), and `/api/health` check. Render supplies `PORT`; the server binds to `0.0.0.0`.
3. **Deploy with Railway ([railway.toml](railway.toml)) or Docker ([Dockerfile](Dockerfile))**:
   - Railway builds via `Dockerfile`, supplies `PORT`, and runs healthchecks on `/api/health`.
   - Attach PostgreSQL and set `DATABASE_URL`; set `PGSSLMODE=require` if required by the provider. Configure Cloudinary or S3 variables for persistent receipt uploads.
4. **Production `.env` checklist** (see [.env.example](.env.example)):
   - `DATABASE_URL` for persistent PostgreSQL data; Render's blueprint wires this automatically. Railway requires attaching PostgreSQL and referencing its connection URL.
   - `PGSSLMODE=require` when required by the PostgreSQL provider.
   - `DB_PATH` only when intentionally using SQLite; defaults to `./data/expenses.db`. Attach persistent storage at that path or SQLite data may be lost on redeploy.
   - `PORT` is supplied by Render/Railway. `HOST` defaults to `0.0.0.0`; neither normally needs to be set manually.
   - `CLOUDINARY_*` or `S3_*` for persistent receipt uploads across restarts
   - `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI=https://your-domain.com/api/auth/google/callback`
   - `ENABLE_DEMO_LOGIN=false` (optional, if you want private signups only)

## Running Tests

```bash
npm test
```
