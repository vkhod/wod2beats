# WOD2Beats — context for Claude Code

A small mobile-first web app that turns a CrossFit/functional-fitness workout (the "WOD",
pasted text or a screenshot) into a single **public** YouTube playlist that carries the coach
through the entire 60-minute class by ear. Born to stop the gym's 7am coach from replaying
the same songs forever.

## How it works

The playlist is an **audio guide** for the coach — no need to watch a clock. Specific songs
signal when to transition between phases:

- **Build-up** songs play during warm-up and skill/strength blocks
- The **Main WOD** section starts when a named "anchor song" plays → coach hears the cue and
  kicks off the conditioning piece
- **Filler / cool-down** songs fill the remainder of the 60-minute class after the metcon
  (target: content ends at 55 min, leaving a 5-min buffer before the time cap)

The result card shows **Coach Anchors** prominently: the last build-up song ("skill block
wrapping up") and the first core song ("BEGIN MAIN WOD"). If there's no room for filler
after the metcon, the coach sees a warning instead.

## Architecture
- **Curator (the brain):** `app/curator.py` calls Claude to parse the WOD and *propose* real,
  well-known songs for **three sections**: build-up, core (timed to the Engine), and filler
  (fills to ~55 min total). The model is the curator; YouTube is only the resolver.
  Genre lean + an "iconic-anthem" dial + anti-repeat are prompt controls.
- **Resolver:** `app/youtube.py` turns proposed songs into real video IDs via `search.list`,
  filters with `videos.list` (region-block check against `TARGET_REGION`, duration sanity,
  prefer official "- Topic"/VEVO channels), and creates **one public playlist** via
  `build_combined_playlist()`. Build-up → Core (stops at `core_min`) → Filler (stops at 55 min).
- **Auth:** three layers. (1) **Server-enforced login stopgap** — `POST /api/login` checks
  a shared password (`APP_PASSWORD`) and returns a shared `APP_API_KEY`; the frontend sends it
  back as `X-App-Key` on every other request, enforced by the `require_app_key` dependency
  (`app/auth.py`) on `/api/generate`, `/api/youtube/status`, `/api/youtube/connect`. The server
  fails to start if `APP_API_KEY` is unset (fail closed). (2) **Login** = AWS Cognito + Google
  federation + email allow-list, validated per request via `require_user` in `app/auth.py` —
  coexists with the app-key gate until Cognito is wired, then `require_app_key` can be dropped.
  (3) **YouTube authorization** = offline Google OAuth via the in-app **Settings → Connect
  YouTube** flow (`/api/youtube/connect` + `/api/youtube/callback`), using a **Web application**
  OAuth client (its Authorized redirect URIs must include the exact `GOOGLE_OAUTH_REDIRECT`
  value). The refresh token is stored in `prefs`; playlists publish to *that* account. The OAuth
  `state` is single-use — deleted from `prefs` as soon as the callback validates it. Refresh
  tokens are bound to the client that minted them: swapping `GOOGLE_CLIENT_ID`/`_SECRET` kills
  the old one and requires reconnecting via Settings.
- **State:** `app/db.py` (SQLite) holds prefs + the rolling "recently used" track list (cross-day anti-repeat).
- **API:** `app/main.py` — `POST /api/generate`. Returns `playlist` (single `PlaylistOut`),
  `anchors` (`AnchorInfo` with `skill_end_song`, `wod_start_song`, `filler_warning`),
  `core_start_index`, and `filler_start_index`.
- **Frontend:** `frontend/` — Vite + React + TypeScript + Tailwind. Mobile-first, dark theme.
  Photo tab is the primary input (opens camera on mobile). `LoginScreen` posts to `/api/login`
  and stores the returned API key in `localStorage`; `src/api.ts` attaches it as `X-App-Key` to
  every request and bounces to login on any 401. Served by nginx on port 8231 via its own
  Docker container.

## Key data models (`app/models.py`)
- `CurationResult` — curator output: `session`, `core_name`, `core_min`, `buildup`, `core`, `filler`
- `AnchorInfo` — `skill_end_song`, `wod_start_song` (both `Track | None`), `filler_warning: str`
- `GenerateResponse` — `curation`, `playlist`, `core_start_index`, `filler_start_index`, `anchors`

## Frontend env vars (baked into the build)
| Var | Purpose |
|---|---|
| `VITE_API_BASE_URL` | URL the browser uses to reach the API (production value lives in the server `.env`) |

Set this in the root `.env` (picked up by docker-compose build args) or in
`frontend/.env.local` for local `npm run dev`. There's no login credential to bake in
anymore — `LoginScreen` authenticates against `POST /api/login` at runtime.

## Conventions
- Python 3.11+, FastAPI, pydantic v2. Keep deps minimal (see `requirements.txt`).
- Secrets only via env / `.env` (never in code or git). Frontend never sees API keys.
- Playlists are always `privacyStatus: "public"`.
- Frontend: `import type` for all type-only imports (verbatimModuleSyntax is on).

## Roadmap / phases
1. **Core loop ✓** wire curator → resolver → public playlists under one account; run locally.
2. **Deploy ✓** Docker + CI/CD (GitHub Actions → SSH → Hetzner). API/frontend containers
   are loopback-only (127.0.0.1:8232/8231); host Caddy is the sole public entrance.
3. **Frontend ✓** React mobile UI — photo-first WOD input, login gate, playlist result cards.
4. **Smart playlist ✓** Single 60-min playlist with coach anchors, filler fill, and section markers.
5. **Caddy + TLS ✓** Host-level Caddy serves `https://wod2beats.vkhod.dev`, same-origin routing
   (`/api/*` and `/healthz` → API container, everything else → frontend container). The
   `Caddyfile` is versioned in the repo and installed to `/etc/caddy/Caddyfile` by the deploy
   workflow (validated with `caddy validate` before reload).
6. **In-app YouTube OAuth ✓** Settings → Connect YouTube, backed by a **Web application**
   Google OAuth client (replaced the old Desktop-app client + `scripts/connect_youtube.py`,
   now deleted).
7. **Package for friends:** setup doc, each friend their own Google project (publish unverified).
8. **Later — per-user accounts:** let each logged-in user publish to *their own* YouTube account by
   storing a refresh token **per Cognito identity** and looking it up at generate time.

## Known TODOs
- Cache song → video_id resolution to cut the 100-unit-per-search quota cost.
- AWS Cognito setup and wiring (currently bypassed — `COGNITO_USER_POOL_ID` empty). Once wired,
  `require_app_key` can be dropped from `app/main.py`.
- Optional: show the parsed WOD for confirmation when curator confidence is low.
- Curator JSON-parse retry, orphan-playlist fix (resolve before create), `used_tracks`
  index + pruning — next session.
- Refresh tokens are bound to the OAuth client that minted them — after any
  `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` swap, reconnect via Settings → Connect YouTube.
