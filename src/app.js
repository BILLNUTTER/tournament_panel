'use strict';
const path = require('path');
const express = require('express');
const helmet = require('helmet');

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(
  helmet({
    contentSecurityPolicy: {
      useDefaults: true,
      // flag pictures in the country picker come from flagcdn.com
      directives: { 'upgrade-insecure-requests': null, 'img-src': ["'self'", 'data:', 'https://flagcdn.com'] },
    },
  })
);
app.use(express.json({ limit: '20kb' }));

app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});
app.use('/api/admin', require('./routes/admin'));
app.use('/api', require('./routes/public'));
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));

// Used when running locally with `npm start`. On Vercel the files in /public are served by the platform.
app.use(express.static(path.join(__dirname, '..', 'public'), { maxAge: '5m' }));
app.get('*', (req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'index.html')));

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid request.' });
  if (err.name === 'ValidationError') return res.status(400).json({ error: 'Some details are invalid.' });
  const status = err.status || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ error: status >= 500 ? 'Something went wrong. Please try again.' : err.message });
});

module.exports = app;
