'use strict';
const express = require('express');
const mongoose = require('mongoose');
const { Team, Archive } = require('../models');
const service = require('../service');
const C = require('../countries');
const { rateLimit } = require('../auth');

const router = express.Router();
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

router.get('/state', wrap(async (req, res) => {
  res.json(await service.getState());
}));

router.get('/countries', (req, res) => {
  res.set('Cache-Control', 'public, max-age=86400');
  res.json(C.raw);
});

router.get('/archive/:id', wrap(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw service.httpError(404, 'Tournament not found.');
  const a = await Archive.findById(req.params.id).lean();
  if (!a) throw service.httpError(404, 'Tournament not found.');
  const snap = a.snapshot;
  snap.archived = true;
  snap.savedAt = a.createdAt;
  snap.tournament.registrationOpen = false;
  res.json(snap);
}));

const clean = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();

router.post(
  '/register',
  rateLimit({ windowMs: 60 * 60 * 1000, max: 15, message: 'Too many registrations from this connection. Try again later.' }),
  wrap(async (req, res) => {
    const settings = await service.getSettings();
    const ownerName = clean(req.body.ownerName);
    const teamName = clean(req.body.teamName);
    const teamCode = clean(req.body.teamCode).toUpperCase();
    const whatsapp = clean(req.body.whatsapp).replace(/[\s\-().]/g, '');

    if (ownerName.length < 2 || ownerName.length > 40) throw service.httpError(400, 'Enter your name (2 to 40 characters).');
    if (!/^\+\d{8,15}$/.test(whatsapp)) throw service.httpError(400, 'Choose your country and enter your WhatsApp number. The country code is required.');
    const digits = whatsapp.slice(1);
    let country = C.byIso(req.body.countryIso);
    if (!country || !digits.startsWith(country.dial)) country = C.byNumber(digits);
    if (!country) throw service.httpError(400, 'The country code of this number is not recognised. Choose your country again.');
    if (digits.length - country.dial.length < 4) throw service.httpError(400, 'That WhatsApp number is too short.');
    if (req.body.consent !== true) throw service.httpError(400, 'Please tick the box to confirm your WhatsApp number may be shown on your team profile.');
    if (teamName.length < 2 || teamName.length > 40) throw service.httpError(400, 'Enter a team name (2 to 40 characters).');
    if (!/^[A-Z0-9]{2,4}$/.test(teamCode)) throw service.httpError(400, 'The short code must be 2 to 4 letters or numbers, e.g. MUN.');

    if (settings.status !== 'registration') throw service.httpError(400, 'Registration is closed.');
    const approvedCount = await Team.countDocuments({ status: 'approved' });
    if (approvedCount >= settings.requiredTeams) throw service.httpError(400, 'All places are taken. Registration is closed.');

    const nameKey = teamName.toLowerCase();
    const clash = await Team.findOne({
      status: { $in: ['pending', 'approved'] },
      $or: [{ nameKey }, { code: teamCode }, { whatsapp }],
    }).lean();
    if (clash) {
      if (clash.nameKey === nameKey) throw service.httpError(409, 'A team with this name is already registered.');
      if (clash.code === teamCode) throw service.httpError(409, 'This short code is already taken. Pick another one.');
      throw service.httpError(409, 'This WhatsApp number is already registered.');
    }

    await Team.create({ name: teamName, nameKey, code: teamCode, ownerName, whatsapp, countryIso: country.iso });
    res.status(201).json({ ok: true });
  })
);

module.exports = router;
