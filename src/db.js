'use strict';
const mongoose = require('mongoose');
const config = require('./config');

// The connection is cached on `global` so serverless hosts (Vercel) reuse it between requests.
const cache = global.__tournamentMongo || (global.__tournamentMongo = { conn: null, promise: null });

async function connectDb() {
  if (cache.conn && mongoose.connection.readyState === 1) return cache.conn;
  if (!cache.promise) {
    cache.promise = mongoose.connect(config.mongoUri, { serverSelectionTimeoutMS: 15000, bufferCommands: false });
  }
  try {
    cache.conn = await cache.promise;
  } catch (err) {
    cache.promise = null;
    throw err;
  }
  return cache.conn;
}

module.exports = { connectDb };
