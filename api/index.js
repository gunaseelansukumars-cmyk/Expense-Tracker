'use strict';

const { createApp } = require('../src/server');

const isVercel = process.env.VERCEL === '1';
const app = createApp({
  dbPath: isVercel && !process.env.DATABASE_URL ? '/tmp/expense-tracker.db' : undefined,
  uploadsDir: isVercel ? '/tmp/expense-tracker-uploads' : undefined,
});

module.exports = function handler(req, res) {
  app.server.emit('request', req, res);
};

module.exports.config = {
  api: {
    bodyParser: false,
  },
};