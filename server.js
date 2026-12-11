'use strict';
const path = require('path');
const express = require('express');
const helmet = require('helmet');
const mongoose = require('mongoose');
const config = require('./src/config');

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(
  helmet({
    contentSecurityPolicy: { useDefaults: true, directives: { 'upgrade-insecure-requests': null } },
  })
);
app.use(express.json({ limit: '20kb' }));

app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});
app.use('/api/admin', require('./src/routes/admin'));
app.use('/api', require('./src/routes/public'));
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));

app.use(express.static(path.join(__dirname, 'public'), { maxAge: '5m' }));
app.get('*', (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid request.' });
  if (err.name === 'ValidationError') return res.status(400).json({ error: 'Some details are invalid.' });
  const status = err.status || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ error: status >= 500 ? 'Something went wrong. Please try again.' : err.message });
});

async function main() {
  try {
    await mongoose.connect(config.mongoUri, { serverSelectionTimeoutMS: 15000 });
    console.log('[db] Connected to MongoDB');
  } catch (err) {
    console.error('\n[db] Could not connect to MongoDB Atlas:', err.message);
    console.error('     Check MONGODB_URI in .env, the database user password, and that your IP is allowed under Atlas > Network Access.\n');
    process.exit(1);
  }
  await require('./src/service').getSettings();
  app.listen(config.port, () => {
    console.log(`[server] Public page:  http://localhost:${config.port}/`);
    console.log(`[server] Admin page:   http://localhost:${config.port}/?admin=true`);
  });
}

main();
