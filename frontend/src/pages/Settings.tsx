import { useState, useEffect } from 'react'
import { getYouTubeStatus, getYouTubeConnectUrl } from '../api'
import type { YouTubeStatus } from '../api'

export default function SettingsPage() {
  const [status, setStatus] = useState<YouTubeStatus | null>(null)
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null)
  const [connecting, setConnecting] = useState(false)

  useEffect(() => {
    const hash = window.location.hash
    if (hash.includes('yt=ok')) {
      setToast({ msg: 'YouTube connected successfully', ok: true })
      history.replaceState(null, '', '/#/settings')
      setTimeout(() => setToast(null), 4000)
    } else if (hash.includes('yt=error')) {
      setToast({ msg: 'YouTube connection failed — please try again', ok: false })
      history.replaceState(null, '', '/#/settings')
      setTimeout(() => setToast(null), 4000)
    }

    getYouTubeStatus().then(setStatus).catch(() => setStatus({ connected: false, channel_title: null }))
  }, [])

  async function handleConnect() {
    setConnecting(true)
    try {
      const { auth_url } = await getYouTubeConnectUrl()
      window.open(auth_url, '_blank')
    } catch {
      setToast({ msg: 'Could not start YouTube connection — check the server', ok: false })
      setTimeout(() => setToast(null), 4000)
    } finally {
      setConnecting(false)
    }
  }

  return (
    <div className="min-h-screen flex flex-col">
      <header className="flex items-center gap-3 px-5 pt-6 pb-2">
        <button
          onClick={() => { window.location.hash = '#/' }}
          className="text-gray-400 hover:text-gray-200 transition-colors text-sm"
          aria-label="Back"
        >
          ← Back
        </button>
        <h1 className="text-xl font-bold text-white">Settings</h1>
      </header>

      <main className="flex-1 px-5 py-4 max-w-lg mx-auto w-full space-y-4">
        {toast && (
          <div className={`px-4 py-3 rounded-xl text-sm font-medium ${toast.ok ? 'bg-green-900/60 border border-green-700 text-green-300' : 'bg-red-900/50 border border-red-700 text-red-300'}`}>
            {toast.msg}
          </div>
        )}

        <div className="rounded-xl bg-gray-800/60 border border-gray-700 p-4 space-y-3">
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider">YouTube Account</p>

          {status === null ? (
            <p className="text-gray-400 text-sm">Checking…</p>
          ) : (
            <div className="flex items-center gap-2">
              <span className={`inline-block w-2.5 h-2.5 rounded-full flex-shrink-0 ${status.connected ? 'bg-green-500' : 'bg-amber-400'}`} />
              <span className="text-sm text-white">
                {status.connected ? (status.channel_title ?? 'Connected') : 'Not connected'}
              </span>
            </div>
          )}

          <button
            onClick={handleConnect}
            disabled={connecting}
            className="w-full py-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-gray-600 hover:border-gray-400 text-white text-sm font-semibold transition-colors disabled:opacity-50"
          >
            {connecting ? 'Opening…' : status?.connected ? 'Reconnect YouTube' : 'Connect YouTube'}
          </button>
          <p className="text-xs text-gray-500">
            Opens Google sign-in in a new tab. Come back here after authorising.
          </p>
        </div>
      </main>
    </div>
  )
}
