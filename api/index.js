'use strict';
// Vercel serverless entry point. vercel.json sends every /api/* request here.
const app = require('../src/app');
const { connectDb } = require('../src/db');

module.exports = async (req, res) => {
  try {
    await connectDb();
  } catch (err) {
    console.error('[db] connection failed:', err.message);
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json');
    return res.end(JSON.stringify({ error: 'Cannot reach the database. Check MONGODB_URI and Atlas Network Access.' }));
  }
  return app(req, res);
};
