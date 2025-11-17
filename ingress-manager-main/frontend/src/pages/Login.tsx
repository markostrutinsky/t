import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { authApi } from '../api/client'
import { Lock, User, LogIn } from 'lucide-react'

export default function Login() {
  const navigate = useNavigate()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [authInfo, setAuthInfo] = useState<{enabled: boolean, username?: string} | null>(null)

  useEffect(() => {
    loadAuthInfo()
    // Check if already authenticated
    const token = localStorage.getItem('auth-token')
    if (token) {
      navigate('/')
    }
  }, [])

  const loadAuthInfo = async () => {
    try {
      const response = await authApi.getInfo()
      setAuthInfo(response.data)
      if (!response.data.enabled) {
        // Auth is disabled, redirect to home
        navigate('/')
      }
    } catch (err) {
      console.error('Failed to load auth info:', err)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setLoading(true)

    try {
      const response = await authApi.login(username, password)
      localStorage.setItem('auth-token', response.data.token)
      localStorage.setItem('auth-expires', response.data.expiresAt)
      navigate('/')
    } catch (err: any) {
      setError(err.response?.data?.error || 'Login failed')
    } finally {
      setLoading(false)
    }
  }

  if (!authInfo || !authInfo.enabled) {
    return (
      <div className="flex justify-center items-center h-screen bg-[#0d1117]">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
      </div>
    )
  }

  return (
    <div className="flex justify-center items-center min-h-screen bg-[#0d1117]">
      <div className="w-full max-w-md">
        <div className="bg-[#161b22] border border-gray-800 rounded-lg p-8 shadow-xl">
          <div className="text-center mb-8">
            <div className="w-16 h-16 bg-gradient-to-br from-blue-500 to-cyan-500 rounded-lg flex items-center justify-center mx-auto mb-4">
              <Lock className="w-8 h-8 text-white" />
            </div>
            <h1 className="text-2xl font-bold text-gray-100 mb-2">IngressHub</h1>
            <p className="text-gray-400">Sign in to continue</p>
          </div>

          {error && (
            <div className="bg-red-500/10 border border-red-500/30 text-red-400 px-4 py-3 rounded-lg mb-4">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-300 mb-2">
                Username
              </label>
              <div className="relative">
                <User className="absolute left-3 top-1/2 transform -translate-y-1/2 w-5 h-5 text-gray-400" />
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="w-full pl-10 pr-4 py-3 bg-[#0d1117] border border-gray-800 rounded-lg text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent"
                  placeholder={authInfo.username || "admin"}
                  autoComplete="username"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-300 mb-2">
                Password
              </label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 transform -translate-y-1/2 w-5 h-5 text-gray-400" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-10 pr-4 py-3 bg-[#0d1117] border border-gray-800 rounded-lg text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent"
                  placeholder="Enter password"
                  autoComplete="current-password"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-lg transition-colors font-medium"
            >
              {loading ? (
                <>
                  <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
                  Signing in...
                </>
              ) : (
                <>
                  <LogIn className="w-4 h-4" />
                  Sign In
                </>
              )}
            </button>
          </form>

          <div className="mt-6 pt-6 border-t border-gray-800">
            <p className="text-xs text-gray-500 text-center">
              Admin credentials are stored in Kubernetes Secret: <code className="bg-gray-800 px-1 rounded">ingress-manager-auth</code>
            </p>
            <p className="text-xs text-gray-500 text-center mt-2">
              To get the password: <code className="bg-gray-800 px-1 rounded">{`kubectl get secret ingress-manager-auth -n ingress-manager -o jsonpath='{.data.admin-password}' | base64 -d`}</code>
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}

