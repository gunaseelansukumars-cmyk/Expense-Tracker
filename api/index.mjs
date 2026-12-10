import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createApp } = require('../src/server.js');

const isVercel = process.env.VERCEL === '1';
const app = createApp({
  dbPath: process.env.DB_PATH || (isVercel && !process.env.DATABASE_URL ? '/tmp/expense-tracker.db' : undefined),
  uploadsDir: isVercel ? '/tmp/expense-tracker-uploads' : undefined,
});

export default function handler(req, res) {
  app.server.emit('request', req, res);
}

export const config = {
  api: {
    bodyParser: false,
  },
};