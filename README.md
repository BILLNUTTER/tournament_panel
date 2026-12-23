# Nutterx Tournament Website

Tournament website developed by **Nutterx Technologies** (tap the name on the site to chat on WhatsApp). Teams register,
the admin approves them, and once the chosen number of teams is confirmed the whole competition runs itself: the admin only types in scores.

Stack: Node.js + Express, MongoDB Atlas (Mongoose), plain HTML/CSS/JavaScript frontend. No build step.

## 1. Set up MongoDB Atlas
1. Create a free cluster at https://cloud.mongodb.com.
2. **Database Access**: add a database user (username + password).
3. **Network Access**: allow your server's IP (use `0.0.0.0/0` while testing, and for hosts with changing IPs).
4. **Connect > Drivers**: copy the connection string and add a database name before the `?`, e.g.
   `mongodb+srv://USER:PASS@cluster0.abcde.mongodb.net/tournament?retryWrites=true&w=majority`
   (if the password has special characters, URL-encode them).

## 2. Configure
Edit `.env` (a copy of `.env.example` is already there):

| Variable | Meaning |
|---|---|
| `MONGODB_URI` | Atlas connection string |
| `ADMIN_USERNAME` / `ADMIN_PASSWORD` | Admin login |
| `SESSION_SECRET` | Long random text that signs admin sessions |
| `REQUIRED_TEAMS` | Starting value for the number of teams (15, 20, 25, 30, 35 or 40; default 20). The admin changes it in the Admin page |
| `DEFAULT_TOURNAMENT_NAME` | Name used until the admin sets one |
| `PORT` | Default 3000 |

## 3. Run
```
npm install
npm start
```
- Public page: `http://localhost:3000/`
- Admin page: `http://localhost:3000/?admin=true` (then log in with the `.env` username and password)
- Rules check without a database: `npm test`

## How it works
**Registration**: name, team name, short code (2 to 4 characters, e.g. MUN) and WhatsApp number. The number is entered with a **country picker**: a searchable
list of all countries with small flags, and choosing one fills in the country code (for example +254), so every registration has a country code.
Pasting a full number such as +44 7700 900123 picks the country automatically. Team names, short codes and numbers must be unique. The number is required and is shown on the team's public profile (no opt-in box),
because opponents need it to message each other. This also applies to teams that registered earlier.

**Contact on the public profile**: tapping a team name anywhere (tables, fixtures, search, team list) opens its profile with its phone number, a
"Message on WhatsApp" button, and its upcoming and played matches. Each match also shows the **opponent's number as a tappable link that opens a direct
WhatsApp chat** with a ready-made message. Numbers are not kept when a finished tournament is saved to History, and sample teams have no number.
Flag pictures load from flagcdn.com (allowed in the site's security policy); the country list itself is `src/countries.json`.

**Number of teams**: the admin picks it in Admin > Tournament setup: 15, 20, 25, 30, 35 or 40 teams (3 to 8 groups of 5), so groups are always full.
Approved teams appear on the public page. When that many teams are approved, registration closes and the admin can press **Start tournament**.

**Groups (league phase)**: when a registration is approved, the system puts the team into a group automatically (groups of 5, filled evenly,
random among the emptiest groups). With 20 teams that is 4 groups of 5. Every team plays the other 4 teams in its group once
(2 at home, 2 away), over 5 matchdays, resting one matchday. As soon as the group matches are played, the group tables and the overall
league table (all teams ranked together by points, goal difference, goals scored, then approval order) update by themselves.

**Automatic qualification** (after the last group match is entered, using the overall league table):
- 1st to 4th go straight to the quarter-finals.
- 5th to 12th play single-match playoffs: 5v12, 6v11, 7v10, 8v9.
- 13th to 20th are eliminated.
- With 15 teams the bottom 3 are out; with 20 the bottom 8; and so on (everyone below 12th).
- Quarter-finals: 1st vs winner 8v9, 2nd vs winner 7v10, 3rd vs winner 6v11, 4th vs winner 5v12.
- Semi-finals: QF1 winner vs QF4 winner, QF2 winner vs QF3 winner. Then the final.
- Scoring rule (also shown on the site under Match rules): group matches count the 90-minute score only; extra time and penalties count from the knockout playoffs onward. For knockout matches the admin enters the score after extra time, and if it is still level picks the penalty winner.
- Editing or clearing a score re-seeds everything that depends on it, and resets those dependent matches.

**Public page**: a clean football-site layout with a header, a search box and tabs, so everything has one clear place:
- *Overview*: key numbers, the top of the league table, latest results and what is coming up.
- *Table*: the full league table (rows 1 to N, qualification colours, form guide) or all group tables.
- *Matches*: pick a matchday or knockout stage, see every match with its score.
- *Knockouts*: playoffs, quarter-finals, semi-finals and final as match cards.
- *Teams*: all teams (filter by group). Tap any team name anywhere for its profile: phone and WhatsApp, group, fixtures and results.
- *Rules*, *Register* (while open) and *Past tournaments*.
**Festive looks**: the site comes in nine looks (Pine and Holly, Winter Night, Candy Cane, Golden Gala, Northern Lights, Warm Cabin, Berry Cheer, Frosty Morning, Ember Glow). By default the colours **shuffle**: a new look on every page reload and every time a visitor opens another tab, never the same one twice in a row, with a soft fade. Anyone can lock a look they like from the palette button in the top bar, or choose "Shuffle" to go back. The looks are CSS colour sets near the end of `public/css/style.css` and the list is in `public/js/theme.js`.

**Main table**: the table shows every team, ranked together. Group results build it first and decide who qualifies. After that it keeps counting the knockout results (playoffs, quarter-finals, semi-finals, final) for the teams that are still in, while eliminated teams keep exactly the record they finished with (their row is greyed and marked red). A knockout match that needs penalties counts as a draw in this table.
Every table can be downloaded as a PNG with a faint Nutterx Technologies watermark. **Each download gets a different look**: it picks one of 12 colour palettes (light and dark) and a random design (header style, row style, qualification markers, decoration) and never repeats the previous download. The festive touches are kept light: string lights and
snow over the banner (the snowflake button turns snow off; it is off automatically for people who prefer reduced motion). It adapts to every
screen size, from small phones to big monitors, and the data refreshes itself every 20 seconds.

**Admin page**: a sidebar lets the admin pick what to do, and the main area shows only that action.
- *Overview*: a progress bar (Registration, Group stage, Knockouts, Finished), key numbers, a "what to do next" checklist and the groups.
- *Registrations*: filter by Waiting / Approved / Rejected, search by team, code, name or number, approve, reject or remove (numbers link straight to WhatsApp).
- *Tournament setup*: tournament name, number of teams, **sample teams** and the Start button.
- *Scores*: **search a team by name or code**, see all of its matches (league and knockout), and fill in the ones that
  have been played. Filter by All / To play / Played, or browse by matchday or knockout stage.
- *Standings and bracket*: what the public sees, for a quick check.
- *New tournament*: pick a new name and number of teams, and choose whether to **keep the previous tournament in History** (default) or delete it (needs `RESET` typed).
- *History*: tournaments you kept. They stay viewable on the public page under Past tournaments.

**Sample teams (demo)**: in Tournament setup, tick Premier League clubs (the list is in `src/sampleTeams.js`) and add them. They join
already approved, so you can press Start and see the fixtures, table and knockouts arrange themselves. The public page shows a
Demo notice while sample teams are in. Remove them, or use New tournament, before real teams register.

**Public page navigation**: a sticky bar with section links and a **global search** (teams, matches, and "jump to" sections such as
Matchday 3 or Final). Press `/` to focus the search.

## Deploying

### Vercel
1. Push the project to GitHub (the `.env` file is ignored on purpose) and import it in Vercel. No build settings are needed:
   leave Framework as "Other", and Vercel serves `public/` as the website and `api/index.js` as the backend
   (`vercel.json` routes every `/api/*` request to it).
2. In **Settings > Environment Variables** add: `MONGODB_URI`, `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `SESSION_SECRET`
   (optional: `REQUIRED_TEAMS`, `DEFAULT_TOURNAMENT_NAME`). Vercel does not read `.env`. Redeploy after adding them.
3. In Atlas > **Network Access** allow `0.0.0.0/0` (Vercel's IP addresses change).
4. Open `https://your-site.vercel.app/` and `https://your-site.vercel.app/?admin=true`.
If `/api/state` shows an error, open the deployment's **Logs** tab: a missing variable or a database connection problem is
named there.

### Render, Railway or a VPS
Use `npm start` and set the same variables in the host's settings. Allow the host's IP in Atlas Network Access. Use HTTPS.

## Project layout
```
server.js                 local entry point (npm start)
api/index.js              Vercel serverless entry point
vercel.json               routes /api/* to the function
src/app.js                Express app (routes, security headers)
src/db.js                 cached MongoDB connection
src/config.js             .env loading and validation
src/auth.js               admin login, signed tokens, rate limiting
src/models.js             Settings, Team, Match
src/service.js            database actions: start, recompute, reset
src/routes/               public.js (state, register) and admin.js
src/logic/                pure rules: fixtures, standings, bracket, state
src/sampleTeams.js        sample Premier League clubs for demo mode
public/                   website (index.html, css/, js/)
test/simulate.js          plays a full tournament in memory
```
