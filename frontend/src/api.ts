export interface GenerateRequest {
  wod_text?: string
  wod_image_b64?: string
  wod_image_media_type?: string
  genre?: string
  iconic?: number
  core_target_min?: number | null
}

export interface PlaylistOut {
  name: string
  url: string
  track_count: number
}

export interface Track {
  title: string
  artist: string
  why?: string
  minutes?: number
  video_id?: string | null
  youtube_url?: string | null
}

export interface Segment {
  name: string
  minutes: number
  intensity: 'low' | 'med' | 'high'
}

export interface CurationResult {
  session: Segment[]
  core_name: string
  core_min: number
  core_note?: string
  buildup: Track[]
  core: Track[]
  filler: Track[]
}

export interface AnchorInfo {
  skill_end_song: Track | null
  wod_start_song: Track | null
  filler_warning: string
}

export interface GenerateResponse {
  curation: CurationResult
  playlist: PlaylistOut | null
  core_start_index: number
  filler_start_index: number
  anchors: AnchorInfo
}

const BASE = import.meta.env.VITE_API_BASE_URL ?? ''
export const API_KEY_STORAGE_KEY = 'wod2beats_api_key'

function getApiKey(): string | null {
  return localStorage.getItem(API_KEY_STORAGE_KEY)
}

/** Wraps fetch with the X-App-Key header; on 401 clears the key and bounces to login. */
async function authedFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const key = getApiKey()
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: {
      ...(init.headers ?? {}),
      ...(key ? { 'X-App-Key': key } : {}),
    },
  })
  if (res.status === 401) {
    localStorage.removeItem(API_KEY_STORAGE_KEY)
    window.location.reload()
  }
  return res
}

export interface LoginResponse {
  api_key: string
}

export async function login(username: string, password: string): Promise<string> {
  const res = await fetch(`${BASE}/api/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  })
  if (!res.ok) throw new Error('Invalid credentials')
  const data: LoginResponse = await res.json()
  return data.api_key
}

export async function generate(req: GenerateRequest): Promise<GenerateResponse> {
  let res: Response
  try {
    res = await authedFetch('/api/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req),
    })
  } catch {
    const target = BASE || window.location.origin
    const reason = navigator.onLine
      ? 'Server may be down or unreachable.'
      : 'No network connection.'
    throw new Error(`Cannot reach the API at ${target} — ${reason}`)
  }

  if (!res.ok) {
    const body = await res.text().catch(() => '')
    let detail = body || res.statusText
    try {
      const json = JSON.parse(body) as { detail?: unknown }
      if (typeof json.detail === 'string') {
        detail = json.detail
      } else if (Array.isArray(json.detail)) {
        detail = (json.detail as Array<{ msg: string }>).map(d => d.msg).join('; ')
      }
    } catch {
      // body is plain text, use as-is
    }
    throw new Error(`Server error ${res.status}: ${detail}`)
  }

  return res.json()
}

export interface YouTubeStatus {
  connected: boolean
  channel_title: string | null
}

export async function getYouTubeStatus(): Promise<YouTubeStatus> {
  const res = await authedFetch('/api/youtube/status')
  if (!res.ok) return { connected: false, channel_title: null }
  return res.json()
}

export async function getYouTubeConnectUrl(): Promise<{ auth_url: string }> {
  const res = await authedFetch('/api/youtube/connect')
  if (!res.ok) throw new Error('Failed to get connect URL')
  return res.json()
}
