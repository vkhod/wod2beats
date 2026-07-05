import { useState } from 'react'
import type { FormEvent } from 'react'
import { login, API_KEY_STORAGE_KEY } from '../api'

interface Props {
  onLogin: () => void
}

export default function LoginScreen({ onLogin }: Props) {
  const [user, setUser] = useState('')
  const [pass, setPass] = useState('')
  const [error, setError] = useState(false)
  const [loading, setLoading] = useState(false)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setLoading(true)
    try {
      const apiKey = await login(user, pass)
      localStorage.setItem(API_KEY_STORAGE_KEY, apiKey)
      onLogin()
    } catch {
      setError(true)
      setPass('')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex flex-col items-center justify-center min-h-screen px-6">
      <div className="w-full max-w-sm">
        <h1 className="text-3xl font-bold text-white text-center mb-2">WOD2Beats</h1>
        <p className="text-gray-400 text-center text-sm mb-8">Fresh playlists for every workout</p>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <input
              type="text"
              placeholder="Username"
              autoCapitalize="off"
              autoCorrect="off"
              value={user}
              onChange={e => { setUser(e.target.value); setError(false) }}
              className="w-full px-4 py-3 rounded-xl bg-gray-800 text-white placeholder-gray-500 border border-gray-700 focus:outline-none focus:border-orange-500 text-base"
            />
          </div>
          <div>
            <input
              type="password"
              placeholder="Password"
              value={pass}
              onChange={e => { setPass(e.target.value); setError(false) }}
              className="w-full px-4 py-3 rounded-xl bg-gray-800 text-white placeholder-gray-500 border border-gray-700 focus:outline-none focus:border-orange-500 text-base"
            />
          </div>

          {error && (
            <p className="text-red-400 text-sm text-center">Wrong credentials, try again.</p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 rounded-xl bg-orange-500 hover:bg-orange-400 active:bg-orange-600 disabled:opacity-60 text-white font-semibold text-base transition-colors"
          >
            {loading ? 'Signing in…' : 'Enter'}
          </button>
        </form>
      </div>
    </div>
  )
}
