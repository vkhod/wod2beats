"""WOD2Beats API.

Morning flow: client signs in -> POST /api/generate with the WOD ->
curator proposes three lists (build-up, core, filler) -> YouTube resolves +
creates one PUBLIC playlist -> link + coach anchors come back.
Anti-repeat history is read before curation, written after."""
import secrets
from contextlib import asynccontextmanager
from datetime import date

from fastapi import FastAPI, Depends, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import RedirectResponse
from google_auth_oauthlib.flow import Flow
from pydantic import BaseModel

from .config import settings
from .db import init_db, add_used, get_pref, set_pref, delete_pref
from .models import GenerateRequest, GenerateResponse, PlaylistOut, AnchorInfo
from .curator import curate
from . import youtube
from .auth import require_user, require_app_key


@asynccontextmanager
async def lifespan(app: FastAPI):
    if not settings.app_api_key:
        raise RuntimeError("APP_API_KEY must be set (fail closed, not open)")
    init_db()
    yield


app = FastAPI(title="WOD2Beats", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origin_list,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/healthz")
def health():
    return {"ok": True, "youtube_connected": bool(get_pref("youtube_refresh_token"))}


class LoginRequest(BaseModel):
    username: str
    password: str


class LoginResponse(BaseModel):
    api_key: str


@app.post("/api/login", response_model=LoginResponse)
def login(req: LoginRequest):
    if not secrets.compare_digest(req.password, settings.app_password):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid password")
    return LoginResponse(api_key=settings.app_api_key)


def _yt_flow(code_verifier: str | None = None) -> Flow:
    return Flow.from_client_config(
        {"web": {
            "client_id": settings.google_client_id,
            "client_secret": settings.google_client_secret,
            "auth_uri": "https://accounts.google.com/o/oauth2/auth",
            "token_uri": "https://oauth2.googleapis.com/token",
        }},
        scopes=["https://www.googleapis.com/auth/youtube"],
        redirect_uri=settings.google_oauth_redirect,
        code_verifier=code_verifier,
    )


@app.get("/api/youtube/status", dependencies=[Depends(require_app_key)])
def youtube_status():
    refresh_token = get_pref("youtube_refresh_token")
    if not refresh_token:
        return {"connected": False, "channel_title": None}
    try:
        svc = youtube._service()
        ch = svc.channels().list(part="snippet", mine=True).execute()
        title = ch["items"][0]["snippet"]["title"] if ch.get("items") else None
        return {"connected": True, "channel_title": title}
    except Exception:
        return {"connected": False, "channel_title": None}


@app.get("/api/youtube/connect", dependencies=[Depends(require_app_key)])
def youtube_connect():
    flow = _yt_flow()
    auth_url, state = flow.authorization_url(access_type="offline", prompt="consent")
    set_pref("youtube_oauth_state", state)
    set_pref("youtube_oauth_code_verifier", flow.code_verifier)
    return {"auth_url": auth_url}


@app.get("/api/youtube/callback")
def youtube_callback(code: str | None = None, state: str | None = None, error: str | None = None):
    frontend = settings.frontend_url
    if error or not code:
        return RedirectResponse(f"{frontend}/#/settings?yt=error")
    saved_state = get_pref("youtube_oauth_state")
    if not saved_state or state != saved_state:
        return RedirectResponse(f"{frontend}/#/settings?yt=error")
    code_verifier = get_pref("youtube_oauth_code_verifier")
    delete_pref("youtube_oauth_state")
    delete_pref("youtube_oauth_code_verifier")
    if not code_verifier:
        return RedirectResponse(f"{frontend}/#/settings?yt=error")
    try:
        flow = _yt_flow(code_verifier=code_verifier)
        flow.fetch_token(code=code)
        set_pref("youtube_refresh_token", flow.credentials.refresh_token)
    except Exception:
        return RedirectResponse(f"{frontend}/#/settings?yt=error")
    return RedirectResponse(f"{frontend}/#/settings?yt=ok")


@app.post("/api/generate", response_model=GenerateResponse, dependencies=[Depends(require_app_key)])
def generate(req: GenerateRequest, user: dict = Depends(require_user)):
    if not req.wod_text and not req.wod_image_b64:
        raise HTTPException(400, "Provide wod_text or wod_image_b64")

    curation = curate(req)

    stamp = date.today().strftime("%Y%m%d")
    pl_name = f"WOD2Beats-{stamp}"
    target = req.core_target_min or curation.core_min

    # Cap build-up to the scheduled pre-Core duration so it doesn't overrun into the metcon.
    core_name_lower = curation.core_name.lower()
    buildup_target = sum(
        s.minutes for s in curation.session if s.name.lower() != core_name_lower
    ) or None  # None means no cap (fallback if session parsing produced nothing)

    url, all_tracks, core_idx, filler_idx = youtube.build_combined_playlist(
        pl_name,
        curation.buildup,
        curation.core,
        curation.filler,
        core_min=target,
        buildup_target_min=buildup_target,
    )

    # Partition resolved tracks back into the curation sections
    curation.buildup = all_tracks[:core_idx]
    curation.core = all_tracks[core_idx:filler_idx]
    curation.filler = all_tracks[filler_idx:]

    add_used([f"{t.artist} — {t.title}" for t in all_tracks])

    skill_end = all_tracks[core_idx - 1] if core_idx > 0 else None
    # Only set WOD anchor if at least one core track resolved (filler_idx > core_idx).
    # If all core songs failed, core_idx == filler_idx and the first filler track must
    # not be labelled "BEGIN MAIN WOD".
    wod_start = all_tracks[core_idx] if filler_idx > core_idx else None
    has_filler = len(all_tracks) > filler_idx
    filler_warning = "" if has_filler else "Tight schedule — no buffer time after the metcon"

    return GenerateResponse(
        curation=curation,
        playlist=PlaylistOut(name=pl_name, url=url, track_count=len(all_tracks)),
        core_start_index=core_idx,
        filler_start_index=filler_idx,
        anchors=AnchorInfo(
            skill_end_song=skill_end,
            wod_start_song=wod_start,
            filler_warning=filler_warning,
        ),
    )
