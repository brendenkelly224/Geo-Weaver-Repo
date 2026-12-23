#!/usr/bin/env python3
"""Geo Weaver server: serves the game and a daily leaderboard. Python 3.9+, no dependencies.

Scores are never trusted from the client: the server rebuilds the day's puzzle from
public/shared/questions.js (the same file the browser uses) and re-checks every answer.

Env vars: PORT (default 8000), HOST (default 0.0.0.0), DATA_DIR (default ./data)
"""
import json
import math
import os
import re
import threading
import time
from datetime import datetime, timedelta, timezone
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

ROOT = os.path.dirname(os.path.abspath(__file__))
PUBLIC = os.path.join(ROOT, "public")
SHARED = os.path.join(PUBLIC, "shared")
DATA_DIR = os.environ.get("DATA_DIR", os.path.join(ROOT, "data"))
SCORES_FILE = os.path.join(DATA_DIR, "scores.json")
M32 = 0xFFFFFFFF

# ─────────────── Load the shared game data from the JS source files ───────────────
ROW = re.compile(r'^\s*(\[".*\])\s*,?\s*$')


ALIASES = {}


def _norm_first(name):
    n = name.lower()
    n = n[4:] if n.startswith("the ") else n
    return n[:1]


FORMAL = re.compile(r"republic|peoples|federation|federated|state of")


def starts_with(letter):
    """Mirror of startsWith() in countries.js."""
    letter = letter.lower()
    out = []
    for iso, (name, _, _) in COUNTRIES.items():
        names = [name] + [a for a in ALIASES[iso] if (" " in a or len(a) > 4) and not FORMAL.search(a)]
        if any(_norm_first(n) == letter for n in names):
            out.append(iso)
    return out


def _load_countries():
    countries = {}
    with open(os.path.join(SHARED, "countries.js"), encoding="utf-8") as f:
        for line in f:
            m = ROW.match(line)
            if m:
                iso, _num, name, lat, lon, aliases = json.loads(m.group(1))
                countries[iso] = (name, lat, lon)
                ALIASES[iso] = aliases
    return countries


def _load_questions():
    tiers, current = [], None
    src = open(os.path.join(SHARED, "questions.js"), encoding="utf-8").read()
    for line in src.splitlines():
        if re.search(r"//\s*─+\s*Tier", line):
            current = []
            tiers.append(current)
        elif current is not None:
            m = ROW.match(line)
            if m:
                q, a = json.loads(m.group(1))
                current.append((q, a.split()))
    def ints(name):
        return [int(x) for x in re.search(name + r"\s*=\s*\[([^\]]+)\]", src).group(1).split(",")]

    counts, open_counts = ints("TIER_COUNTS"), ints("OPEN_COUNTS")
    open_min = int(re.search(r"OPEN_MIN\s*=\s*(\d+)", src).group(1))
    launch = re.search(r'LAUNCH\s*=\s*"([\d-]+)"', src).group(1)
    block = re.search(r"const GROUPS = \{(.*?)\};", src, re.S).group(1)
    groups = {k: v.split() for k, v in re.findall(r'^\s*([A-Z]+):\s*"([A-Z ]+)",?\s*$', block, re.M)}
    return tiers, counts, open_counts, open_min, launch, groups


COUNTRIES = _load_countries()
TIERS, TIER_COUNTS, OPEN_COUNTS, OPEN_MIN, LAUNCH, GROUPS = _load_questions()


def expand(answers):
    """Mirror of expand() in questions.js: '@GROUP' and '^Letter' tokens become ISO codes."""
    out = set()
    for tok in answers:
        if tok.startswith("@"):
            out.update(GROUPS[tok[1:]])
        elif tok.startswith("^"):
            out.update(starts_with(tok[1:]))
        else:
            out.add(tok)
    return sorted(out)

# ─────────────── Port of the deterministic daily generator (must match questions.js) ───────────────


def _hash(s):
    h = 2166136261
    for ch in s:  # ASCII input, so code points == UTF-16 units
        h = ((h ^ ord(ch)) * 16777619) & M32
    return h


def _mulberry32(a):
    state = [a & M32]

    def rnd():
        state[0] = (state[0] + 0x6D2B79F5) & M32
        a_ = state[0]
        t = ((a_ ^ (a_ >> 15)) * (1 | a_)) & M32
        t = (((t + (((t ^ (t >> 7)) * (61 | t)) & M32)) & M32) ^ t) & M32
        return ((t ^ (t >> 14)) & M32) / 4294967296

    return rnd


def _shuffle(arr, rnd):
    a = list(arr)
    for i in range(len(a) - 1, 0, -1):
        j = math.floor(rnd() * (i + 1))
        a[i], a[j] = a[j], a[i]
    return a


_puzzle_cache = {}


def daily_puzzle(date):
    if date not in _puzzle_cache:
        rnd = _mulberry32(_hash("geo-weaver:" + date))
        out = []
        for t, pool in enumerate(TIERS):
            items = [{"q": q, "answers": expand(a), "tier": t} for q, a in _shuffle(pool, rnd)]
            want = TIER_COUNTS[t]
            quota = {True: OPEN_COUNTS[t], False: want - OPEN_COUNTS[t]}
            picked = set()
            for i, it in enumerate(items):
                kind = len(it["answers"]) >= OPEN_MIN
                if quota[kind] > 0:
                    quota[kind] -= 1
                    picked.add(i)
            for i in range(len(items)):
                if len(picked) < want:
                    picked.add(i)
            out.extend(it for i, it in enumerate(items) if i in picked)
        _puzzle_cache[date] = out
        if len(_puzzle_cache) > 20:
            _puzzle_cache.pop(next(iter(_puzzle_cache)))
    return _puzzle_cache[date]


def distance_km(a, b):
    if a == b:
        return 0
    _, lat1, lon1 = COUNTRIES[a]
    _, lat2, lon2 = COUNTRIES[b]
    r = math.pi / 180
    h = math.sin((lat2 - lat1) * r / 2) ** 2 + math.cos(lat1 * r) * math.cos(lat2 * r) * math.sin((lon2 - lon1) * r / 2) ** 2
    return round(2 * 6371 * math.asin(math.sqrt(h)))


def web_km(answers):
    return sum(distance_km(answers[i - 1], answers[i]) for i in range(1, len(answers)))


# ─────────────── Score storage ───────────────
_lock = threading.Lock()
_rate = {}  # ip -> [timestamps]
BLOCKED = re.compile(r"fuck|shit|cunt|nigg|fag|bitch|rape|nazi|hitler|porn|dick|cock|pussy", re.I)


def _load_scores():
    try:
        with open(SCORES_FILE, encoding="utf-8") as f:
            return json.load(f)
    except (FileNotFoundError, json.JSONDecodeError):
        return {}


SCORES = _load_scores()  # { date: { clientId: {name, score, km, ts} } }


def _persist():
    os.makedirs(DATA_DIR, exist_ok=True)
    # keep the last 60 days
    for d in sorted(SCORES)[:-60]:
        del SCORES[d]
    tmp = SCORES_FILE + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(SCORES, f)
    os.replace(tmp, SCORES_FILE)


def ranked(date):
    rows = list(SCORES.get(date, {}).items())
    rows.sort(key=lambda kv: (-kv[1]["score"], -kv[1]["km"], kv[1]["ts"]))
    return rows


def valid_dates():
    now = datetime.now(timezone.utc).date()
    return {(now + timedelta(days=d)).isoformat() for d in (-1, 0, 1)}


def clean_name(name):
    name = re.sub(r"[^A-Za-z0-9 _\-.]", "", str(name or "")).strip()[:16]
    if len(name) < 2:
        return None
    if BLOCKED.search(name.replace(" ", "")):
        return "Anonymous Spider"
    return name


MAX_MISSES = 3


def verify(date, guesses):
    """Replay a player's guesses (mirrors submit() in game.js): one guess per question.
    A wrong guess costs a life and moves on; the third miss snaps the web.
    Returns the countries woven."""
    puzzle = daily_puzzle(date)
    woven, misses = [], 0
    for i, iso in enumerate(guesses):
        if i >= len(puzzle) or misses >= MAX_MISSES or iso not in COUNTRIES:
            break
        if iso in puzzle[i]["answers"]:
            woven.append(iso)
        else:
            misses += 1
    return woven


# ─────────────── HTTP ───────────────
class Handler(SimpleHTTPRequestHandler):
    server_version = "GeoWeaver/1.0"

    def __init__(self, *a, **kw):
        super().__init__(*a, directory=PUBLIC, **kw)

    def log_message(self, fmt, *args):
        if os.environ.get("QUIET") != "1":
            super().log_message(fmt, *args)

    def end_headers(self):
        self.send_header("X-Content-Type-Options", "nosniff")
        if self.path.startswith("/api/"):
            self.send_header("Cache-Control", "no-store")
        elif self.path.endswith((".js", ".css", ".html", "/")):
            self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def _json(self, code, obj):
        body = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _ip(self):
        fwd = self.headers.get("X-Forwarded-For")
        return fwd.split(",")[0].strip() if fwd else self.client_address[0]

    def do_GET(self):
        u = urlparse(self.path)
        if u.path == "/api/leaderboard":
            qs = parse_qs(u.query)
            date = (qs.get("date") or [""])[0]
            client = (qs.get("client") or [""])[0]
            if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", date):
                return self._json(400, {"error": "bad date"})
            with _lock:
                rows = ranked(date)
            top = [{"name": r["name"], "score": r["score"], "km": r["km"], "me": cid == client} for cid, r in rows[:15]]
            you = None
            for i, (cid, r) in enumerate(rows):
                if cid == client:
                    you = {"rank": i + 1, "score": r["score"], "km": r["km"]}
                    break
            return self._json(200, {"date": date, "total": len(rows), "top": top, "you": you})
        if u.path == "/api/health":
            return self._json(200, {"ok": True, "questions": sum(len(t) for t in TIERS)})
        if u.path.startswith("/api/"):
            return self._json(404, {"error": "not found"})
        return super().do_GET()

    def do_POST(self):
        u = urlparse(self.path)
        if u.path != "/api/score":
            return self._json(404, {"error": "not found"})
        try:
            length = int(self.headers.get("Content-Length") or 0)
            if length > 10_000:
                return self._json(413, {"error": "too large"})
            body = json.loads(self.rfile.read(length) or b"{}")
        except (ValueError, json.JSONDecodeError):
            return self._json(400, {"error": "bad json"})

        date, client = body.get("date"), str(body.get("clientId") or "")[:64]
        guesses = body.get("guesses") if isinstance(body.get("guesses"), list) else []
        guesses = [str(a) for a in guesses][:60]
        if date not in valid_dates():
            return self._json(400, {"error": "That puzzle is closed."})
        if not re.fullmatch(r"[A-Za-z0-9\-]{8,64}", client):
            return self._json(400, {"error": "bad client"})
        name = clean_name(body.get("name"))
        if not name:
            return self._json(400, {"error": "Name must be 2-16 letters/numbers."})

        ip, now = self._ip(), time.time()
        with _lock:
            hits = [t for t in _rate.get(ip, []) if now - t < 3600]
            if len(hits) >= 20:
                return self._json(429, {"error": "Slow down, spider."})
            hits.append(now)
            _rate[ip] = hits

            day = SCORES.setdefault(date, {})
            if client in day:
                return self._json(200, {"ok": True, "duplicate": True})
            woven = verify(date, guesses)
            score = len(woven)
            day[client] = {"name": name, "score": score, "km": web_km(woven), "ts": now}
            _persist()
            rank = next(i + 1 for i, (cid, _) in enumerate(ranked(date)) if cid == client)
            total = len(day)
        return self._json(200, {"ok": True, "score": score, "rank": rank, "total": total})


def main():
    port = int(os.environ.get("PORT", "8000"))
    host = os.environ.get("HOST", "0.0.0.0")
    print(f"Geo Weaver: {len(COUNTRIES)} countries, {sum(len(t) for t in TIERS)} questions. http://{host}:{port}")
    ThreadingHTTPServer((host, port), Handler).serve_forever()


if __name__ == "__main__":
    main()
