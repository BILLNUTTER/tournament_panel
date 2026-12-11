'use strict';
require('dotenv').config();
const F = require('./logic/format');

const missing = ['MONGODB_URI', 'ADMIN_USERNAME', 'ADMIN_PASSWORD', 'SESSION_SECRET'].filter(
  (key) => !process.env[key]
);
if (missing.length) {
  console.error(
    `\n[config] Missing values in .env: ${missing.join(', ')}\n` +
      '         Copy .env.example to .env and fill them in.\n'
  );
  process.exit(1);
}

const requiredTeams = parseInt(process.env.REQUIRED_TEAMS || '20', 10);
if (!F.TEAM_OPTIONS.includes(requiredTeams)) {
  console.error(`\n[config] REQUIRED_TEAMS must be an even number from ${F.MIN_TEAMS} to ${F.MAX_TEAMS} (default 20). The admin can change it later.\n`);
  process.exit(1);
}

if (process.env.SESSION_SECRET.length < 16) {
  console.warn('[config] SESSION_SECRET is short. Use a long random string in production.');
}
if (process.env.ADMIN_PASSWORD === 'change-this-password') {
  console.warn('[config] ADMIN_PASSWORD is still the example value. Change it in .env before going live.');
}

module.exports = {
  port: parseInt(process.env.PORT || '3000', 10),
  mongoUri: process.env.MONGODB_URI,
  adminUsername: process.env.ADMIN_USERNAME,
  adminPassword: process.env.ADMIN_PASSWORD,
  sessionSecret: process.env.SESSION_SECRET,
  sessionHours: 12,
  requiredTeams,
  defaultTournamentName: process.env.DEFAULT_TOURNAMENT_NAME || 'Nutterx Champions Cup',
};
