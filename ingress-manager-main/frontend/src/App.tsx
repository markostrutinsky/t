import { useEffect, useState } from 'react'
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom'
import Layout from './components/Layout'
import Login from './pages/Login'
import IngressList from './pages/IngressList'
import IngressDetail from './pages/IngressDetail'
import CreateIngress from './pages/CreateIngress'
import EditIngress from './pages/EditIngress'
import CertificateList from './pages/CertificateList'
import CertificateDetail from './pages/CertificateDetail'
import CreateCertificate from './pages/CreateCertificate'
import EditCertificate from './pages/EditCertificate'
import DomainList from './pages/DomainList'
import DomainDetail from './pages/DomainDetail'
import NetworkMap from './pages/NetworkMap'
import CloudflareIntegration from './pages/CloudflareIntegration'
import DNSManager from './pages/DNSManager'
import Settings from './pages/Settings'
import APIDocs from './pages/APIDocs'
import IngressControllers from './pages/IngressControllers'
import { authApi } from './api/client'

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const [isAuthenticated, setIsAuthenticated] = useState<boolean | null>(null)

  useEffect(() => {
    checkAuth()
  }, [])

  const checkAuth = async () => {
    const token = localStorage.getItem('auth-token')
    if (!token) {
      setIsAuthenticated(false)
      return
    }

    // Check if token is expired
    const expiresAt = localStorage.getItem('auth-expires')
    if (expiresAt && new Date(expiresAt) < new Date()) {
      localStorage.removeItem('auth-token')
      localStorage.removeItem('auth-expires')
      setIsAuthenticated(false)
      return
    }

    try {
      const info = await authApi.getInfo()
      if (!info.data.enabled) {
        setIsAuthenticated(true)
        return
      }
      // Token exists and not expired, assume authenticated
      // Will be validated by API interceptor
      setIsAuthenticated(true)
    } catch (err) {
      setIsAuthenticated(false)
    }
  }

  if (isAuthenticated === null) {
    return (
      <div className="flex justify-center items-center h-screen bg-[#0d1117]">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
      </div>
    )
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />
  }

  return <>{children}</>
}

function App() {
  return (
    <Router>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route
          path="/*"
          element={
            <ProtectedRoute>
              <Layout>
                <Routes>
                  <Route path="/" element={<IngressList />} />
                  <Route path="/ingress/:namespace/:name" element={<IngressDetail />} />
                  <Route path="/ingress/:namespace/:name/edit" element={<EditIngress />} />
                  <Route path="/ingress/:namespace/:name/logs" element={<IngressDetail />} />
                  <Route path="/create" element={<CreateIngress />} />
                  <Route path="/certificates" element={<CertificateList />} />
                  <Route path="/certificates/:namespace/:name" element={<CertificateDetail />} />
                  <Route path="/certificates/:namespace/:name/edit" element={<EditCertificate />} />
                  <Route path="/certificates/create" element={<CreateCertificate />} />
                    <Route path="/domains" element={<DomainList />} />
                    <Route path="/domain/:domain" element={<DomainDetail />} />
                    <Route path="/network-map" element={<NetworkMap />} />
                    <Route path="/cloudflare" element={<CloudflareIntegration />} />
                  <Route path="/ingress-controllers" element={<IngressControllers />} />
                    <Route path="/dns" element={<DNSManager />} />
                    <Route path="/settings" element={<Settings />} />
                    <Route path="/settings/:tab" element={<Settings />} />
                    <Route path="/api-docs" element={<APIDocs />} />
                </Routes>
              </Layout>
            </ProtectedRoute>
          }
        />
      </Routes>
    </Router>
  )
}

export default App

