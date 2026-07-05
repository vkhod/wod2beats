import { useState, useEffect } from 'react'
import LoginScreen from './components/LoginScreen'
import WodInput from './components/WodInput'
import PlaylistCard from './components/PlaylistCard'
import Spinner from './components/Spinner'
import SettingsPage from './pages/Settings'
import { generate, getYouTubeStatus, API_KEY_STORAGE_KEY } from './api'
import type { GenerateRequest, GenerateResponse } from './api'

function isAuthed() {
  return !!localStorage.getItem(API_KEY_STORAGE_KEY)
}

function getPage(): 'main' | 'settings' {
  return window.location.hash.startsWith('#/settings') ? 'settings' : 'main'
}

export default function App() {
  const [authed, setAuthed] = useState(isAuthed)
  const [page, setPage] = useState(getPage)
  const [ytConnected, setYtConnected] = useState<boolean | null>(null)
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState<GenerateResponse | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const handler = () => setPage(getPage())
    window.addEventListener('hashchange', handler)
    return () => window.removeEventListener('hashchange', handler)
  }, [])

  useEffect(() => {
    if (!authed) return
    getYouTubeStatus()
      .then(s => setYtConnected(s.connected))
      .catch(() => setYtConnected(false))
  }, [authed])

  if (!authed) {
    return <LoginScreen onLogin={() => setAuthed(true)} />
  }

  if (page === 'settings') {
    return <SettingsPage />
  }

  async function handleGenerate(req: GenerateRequest) {
    setLoading(true)
    setError(null)
    setResult(null)
    try {
      const data = await generate(req)
      setResult(data)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong')
    } finally {
      setLoading(false)
    }
  }

  function handleReset() {
    setResult(null)
    setError(null)
  }

  function handleLogout() {
    localStorage.removeItem(API_KEY_STORAGE_KEY)
    setAuthed(false)
  }

  return (
    <div className="min-h-screen flex flex-col">
      {loading && <Spinner />}

      {/* Header */}
      <header className="flex items-center justify-between px-5 pt-6 pb-2">
        <h1 className="text-xl font-bold text-white">WOD2Beats</h1>
        <div className="flex items-center gap-3">
          <button
            onClick={() => { window.location.hash = '#/settings' }}
            title="YouTube settings"
            aria-label="YouTube settings"
            className="flex items-center gap-1.5 text-xs text-gray-400 hover:text-gray-200 transition-colors"
          >
            <span className={`inline-block w-2.5 h-2.5 rounded-full ${ytConnected === true ? 'bg-green-500' : ytConnected === false ? 'bg-amber-400' : 'bg-gray-600'}`} />
          </button>
          <button
            onClick={handleLogout}
            className="text-xs text-gray-500 hover:text-gray-300 transition-colors"
          >
            Log out
          </button>
        </div>
      </header>

      <main className="flex-1 px-5 py-4 max-w-lg mx-auto w-full">
        {!result ? (
          <>
            <p className="text-gray-400 text-sm mb-5">
              Drop a WOD screenshot — one playlist built to carry the whole class.
            </p>

            {error && (
              <div className="mb-4 px-4 py-3 rounded-xl bg-red-900/50 border border-red-700 text-red-300 text-sm">
                {error}
              </div>
            )}

            <WodInput onSubmit={handleGenerate} loading={loading} />
          </>
        ) : (
          <>
            <p className="text-gray-400 text-sm mb-5">
              Ready — {result.curation.core_min} min {result.curation.core_name}, one playlist built.
            </p>

            {result.playlist && (
              <PlaylistCard
                playlist={result.playlist}
                curation={result.curation}
                anchors={result.anchors}
              />
            )}

            <button
              onClick={handleReset}
              className="mt-6 w-full py-3 rounded-xl border border-gray-600 hover:border-gray-400 text-gray-400 hover:text-gray-200 text-sm font-semibold transition-colors"
            >
              Generate another
            </button>
          </>
        )}
      </main>
    </div>
  )
}
