# WOD2Beats

> *It's 6:58 AM. The coach hits play. The gym hears "Eye of the Tiger" for the fourth time this week.*
>
> **There had to be a better way.**

**WOD2Beats** takes a CrossFit workout — pasted text or a phone screenshot — and turns it into two fresh YouTube playlists in seconds: a **Build-up** list for the strength block, and a **Core** list timed precisely to the conditioning piece. Different every day. No repeats for two weeks. No "Eye of the Tiger."

The secret: Claude reads the WOD like a coach, figures out the vibe and duration of each segment, and curates real, well-known tracks. YouTube is just the delivery mechanism.

---

## How it works

```
[WOD text / screenshot]
        │
        ▼
   Claude (curator)
   ├─ parses segments (Build / Engine / Cool-down)
   ├─ estimates Engine duration
   └─ proposes real song titles + artists per segment
        │
        ▼
   YouTube Data API (resolver)
   ├─ searches each track
   ├─ filters region-blocked / wrong-length / unofficial results
   ├─ prefers Artist-Topic / VEVO channels
   └─ fills Core list to exactly the Engine's clock
        │
        ▼
   Two public playlists  ←  scan QR / open link on gym iPad
   WOD2Beats-20260603-Buildup
   WOD2Beats-20260603-Core
```

**Anti-repeat:** a rolling 14-day SQLite log makes sure the same track can't come back before two weeks have passed.

**Genre + vibe controls:** tune the `genre` and `iconic` (0–100 anthem dial) parameters per request — or leave the defaults for mainstream rock energy that works in any gym.

---

## Stack

| Layer | What |
|---|---|
| Curator | [Claude](https://anthropic.com) (Haiku by default, swap to Sonnet for richer picks) |
| API | FastAPI · Python 3.11 |
| Resolver | YouTube Data API v3 |
| Auth | Server-enforced login + shared API key (stopgap) · AWS Cognito + Google federation (optional, currently bypassed) |
| State | SQLite (anti-repeat history + prefs) |
| Frontend | React + Vite + TypeScript + Tailwind CSS · mobile-first, dark theme |
| Deploy | Docker + Caddy (auto-TLS) on a Hetzner VPS |

---

## Quickstart (local, no Cognito)

### 1. Clone and set up Python

```bash
git clone https://github.com/vkhod/wod2beats.git /opt/wod2beats
cd /opt/wod2beats
python -m venv .venv
# macOS/Linux:
source .venv/bin/activate
# Windows:
.venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env
```

### 2. Google Cloud — YouTube Data API

1. [Create a project](https://console.cloud.google.com/) → enable **YouTube Data API v3**.
2. Create an **OAuth 2.0 client** (type: *Web application*). Its Authorized redirect URIs must
   include the exact value of `GOOGLE_OAUTH_REDIRECT` (e.g. `http://localhost:8232/api/youtube/callback`
   for local dev). Add the client ID and secret to `.env`.
3. On the OAuth consent screen set publishing to **Production** — this gives a non-expiring refresh token (no formal verification needed for <100 users; you'll click through one "unverified app" warning).

There's no separate token-capture step: run the app, log in, and use **Settings → Connect
YouTube** to authorize in-app. The refresh token is stored server-side in the prefs table —
nothing to paste into `.env`.

### 3. Anthropic API key

Add your key to `.env` as `ANTHROPIC_API_KEY`. Haiku is the default — cheap and fast enough for curation.

### 4. Run

Leave `COGNITO_USER_POOL_ID` empty in `.env` to bypass Cognito for local development.
`APP_PASSWORD` and `APP_API_KEY` are always required, though — the server refuses to
start without them (fail closed, not open). Set both in `.env`:

```bash
# APP_API_KEY: python -c "import secrets; print(secrets.token_urlsafe(32))"
```

```bash
uvicorn app.main:app --reload
```

Health check (no auth required):
```
GET http://localhost:8000/healthz
→ {"ok": true, "youtube_connected": true}
```

### 5. Generate a playlist from a WOD

Log in to get an API key, then send it as `X-App-Key` on every other request:

```bash
curl -X POST http://localhost:8000/api/login \
  -H "Content-Type: application/json" \
  -d '{"username": "gym", "password": "<APP_PASSWORD>"}'
# → {"api_key": "..."}

curl -X POST http://localhost:8000/api/generate \
  -H "Content-Type: application/json" \
  -H "X-App-Key: <api_key from above>" \
  -d '{"wod_text": "Build: 5x5 back squat\nEngine: 20 min AMRAP - 10 burpees, 15 wall balls, 20 cal row"}'
```

Or send a phone screenshot:

```python
import base64, httpx

img = base64.b64encode(open("wod.png", "rb").read()).decode()
r = httpx.post(
    "http://localhost:8000/api/generate",
    json={"wod_image_b64": img},
    headers={"X-App-Key": "..."},
)
print(r.json()["playlist"]["url"])
```

### 6. Run the frontend (local dev)

```bash
cd frontend
cp .env.local.example .env.local   # or create manually — see below
npm install
npm run dev
```

Create `frontend/.env.local`:
```
VITE_API_BASE_URL=http://localhost:8000
```

The login screen now posts to `/api/login` and stores the returned key itself —
no frontend-side credentials to configure. Opens at `http://localhost:5173`.
Photo tab is the default — tap to photograph or drag a WOD screenshot.

---

## Deploy (Docker behind host Caddy, same-origin routing)

Caddy runs on the host (not in Docker) and terminates TLS for `wod2beats.vkhod.dev`. It
reverse-proxies `/api/*` and `/healthz` to the API container and everything else to the
frontend container — same origin end to end, so the HTTPS frontend never makes a
cross-origin or mixed-content call. The two containers bind to `127.0.0.1` only
(see `docker-compose.yml`); Caddy is the sole public entrance.

```bash
# on the server, one-time
git clone https://github.com/vkhod/wod2beats.git /opt/wod2beats
cp /opt/wod2beats/.env.example /opt/wod2beats/.env   # fill in real values
docker compose up -d
```

The compose file starts two containers, both loopback-bound:

| Service | Port | What |
|---|---|---|
| `api` | 127.0.0.1:8232 | FastAPI backend |
| `frontend` | 127.0.0.1:8231 | React app (nginx) |

Set `APP_PASSWORD`, `APP_API_KEY`, `ALLOWED_ORIGINS`, `GOOGLE_OAUTH_REDIRECT`, `FRONTEND_URL`,
and `VITE_API_BASE_URL` in `.env` to their production (domain) values — see `.env.example`
for the full list. `VITE_API_BASE_URL` must not be left empty: the compose `${VAR:-default}`
fallback kicks in on an empty value, not only when the variable is unset.

CI/CD is wired via GitHub Actions (`.github/workflows/deploy.yml`): push to `main` → SSH
deploy → the versioned `Caddyfile` is validated and installed to `/etc/caddy/Caddyfile`
(`caddy validate` then `systemctl reload caddy`) → `docker compose up -d --build` → health
checks against both `localhost:8232/healthz` and `https://wod2beats.vkhod.dev/healthz`.
Add `HETZNER_HOST`, `HETZNER_USER`, and `HETZNER_SSH_KEY` to your repo's Actions secrets.
The deploy user needs passwordless sudo for `cp` to `/etc/caddy/Caddyfile` and
`systemctl reload caddy`.

---

## Quota

`search.list` costs 100 units; `videos.list` 1 unit (batched); playlist inserts ~50. Two playlists a day sits well under the free 10,000 units/day. Resolution caching (song → video_id) is a planned optimisation, not a launch blocker.

---

## Roadmap

- [x] Curator → resolver → public playlists, local
- [x] Screenshot / image input (Claude vision)
- [x] Anti-repeat 14-day rolling log
- [x] Docker + CI/CD (backend live on Hetzner at port 8232)
- [x] React mobile frontend — photo-first, login gate, playlist result cards (port 8231)
- [x] Server-enforced login + shared API key stopgap (until Cognito is wired)
- [x] Caddy + auto-TLS on Hetzner — live at `https://wod2beats.vkhod.dev`
- [x] In-app YouTube OAuth (Settings → Connect), web-application client
- [ ] Resolution cache (cut quota cost)
- [ ] AWS Cognito login (currently bypassed)
- [ ] Per-user YouTube accounts (each friend publishes to their own channel)

---

## Contributing

Issues and PRs welcome. If you run a gym and want this working yesterday — same, that's why it exists.
