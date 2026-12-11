'use strict';
// Local / VPS entry point:  npm start
// (On Vercel the entry point is api/index.js instead.)
const config = require('./src/config');
const app = require('./src/app');
const { connectDb } = require('./src/db');

async function main() {
  try {
    await connectDb();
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
