# 🕷️ Geo Weaver

A daily geography game. Each question has one or more countries as the answer. Every correct
answer sends your spider crawling across a retro pixel globe to that country, spinning a silk web
behind it. You have three lives: a wrong answer costs one (and makes the spider very angry), shows you
the correct answers and moves on to the next question. Losing the third snaps the web. Everyone gets the same puzzle each day, and the
daily leaderboard ranks weavers by **countries woven**, with **total km of silk** as the tie-breaker.

## Run locally

Needs only Python 3.9+. There are no dependencies.

```bash
python3 server.py
```

Open http://localhost:8000.

Dev-only helpers (they work only on `localhost`):

- `http://localhost:8000/?date=2027-01-15` plays any day's puzzle.
- `http://localhost:8000/?reset` wipes today's saved game in this browser.

## How it works

| Piece | File |
|---|---|
| Page and UI | `public/index.html`, `public/styles.css` |
| Globe, spider, web animation, game flow | `public/game.js` (d3-geo orthographic projection on canvas, Natural Earth 1:50m countries) |
| Countries, aliases, exact-name matching, "Did you mean…?" spelling suggestions, distances | `public/shared/countries.js` |
| Question bank (752 questions in 6 tiers, plus region groups) and daily puzzle generator | `public/shared/questions.js` |
| Static server and leaderboard API | `server.py` |

- **One puzzle a day, 30 questions.** The puzzle is seeded from the player's local date. Each day draws
  3 Hatchling (wide open, like "Name any country in Europe"), 5 Spiderling, 5 Spinner, 6 Weaver,
  6 Orb Weaver and 5 Grand Weaver questions, in that order, so they get harder as you go.
  `OPEN_COUNTS` guarantees that 25 of the 30 are open-ended (3+ accepted countries), so choosing
  far-apart answers to grow the web really matters. Progress is saved in `localStorage`, so you can't replay the day.
- **Spelling.** There is no autocomplete. Only an exact country name or alias counts. If a guess
  isn't recognised but is close to a real name, the game offers "Did you mean …?" (it never looks
  at the question, so it can't leak answers) and an unrecognised guess never costs a life.
- **Leaderboard you can't spoof easily.** `POST /api/score` sends every guess the player
  made, in order. The server rebuilds that day's puzzle from the same `questions.js` file the
  browser uses and replays the guesses (one per question) with the three-lives rule. It also computes the distance itself. Each browser gets one post per
  day, and each IP is rate-limited. Scores are stored in `DATA_DIR/scores.json`, and the last
  60 days are kept.
- **Adding questions.** Add a line `["Question?", "ISO3 ISO3"]` to the right tier in
  `questions.js`. Use ISO 3166-1 alpha-3 codes from `countries.js`. Two shortcuts also work:
  `@EUROPE` (any group in `GROUPS`) and `^S` (any country whose name starts with S). The server reads the same
  file, so nothing else needs to change. Note that adding or removing questions changes which
  questions every future day gets, so avoid editing while a day's puzzle is live.

## Deploy as a public website

The site is a single Python process. Mount a persistent disk at `DATA_DIR` so the leaderboard
survives restarts.

**Render (easiest).** Push this folder to a GitHub repo. In Render, choose
**New → Blueprint** and pick the repo. `render.yaml` sets up a Docker web service with a 1 GB
disk at `/data`. Persistent disks need a paid instance.

**Fly.io**

```bash
fly launch --no-deploy
```

```bash
fly volumes create scores --size 1
```

Then add this to `fly.toml`:

```toml
[mounts]
  source = "scores"
  destination = "/data"
```

Deploy:

```bash
fly deploy
```

**Railway, Heroku-style hosts, or a VPS.** The `Procfile` and `Dockerfile` both work. Set
`PORT` (most hosts do this for you) and `DATA_DIR` to a persistent path.

**Static-only hosting (GitHub Pages, Netlify).** Serve the `public/` folder. The game is fully
playable, but the leaderboard shows "offline" because there is no API.

Put the site behind HTTPS (all the hosts above do this for you) so the Share button can copy
to the clipboard.

## Credits

Map data: [Natural Earth](https://www.naturalearthdata.com/) via
[world-atlas](https://github.com/topojson/world-atlas). Rendering: [d3-geo](https://d3js.org/).
Fonts: Press Start 2P and VT323 (Google Fonts, OFL).
