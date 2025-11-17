import { useEffect, useState } from 'react'
import { useParams, useNavigate, Link, useLocation } from 'react-router-dom'
import { ingressApi, ingressControllerApi, IngressResource, IngressRule, IngressPath, IngressTLS, DNSStatus, IngressStatus, IngressControllerInstallation } from '../api/client'
import { ArrowLeft, Edit, Trash2, Download, AlertTriangle, FileText, Copy, Lock, Globe, Tag, CheckCircle, Unlock, RefreshCw, Activity, ArrowRightLeft, X } from 'lucide-react'

export default function IngressDetail() {
  const { namespace, name } = useParams<{ namespace: string; name: string }>()
  const navigate = useNavigate()
  const location = useLocation()
  const showLogs = location.pathname.includes('/logs')
  const [ingress, setIngress] = useState<IngressResource | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [logs, setLogs] = useState<string[]>([])
  const [logsLoading, setLogsLoading] = useState(false)
  const [dnsChecking, setDnsChecking] = useState(false)
  const [dnsResults, setDnsResults] = useState<Record<string, DNSStatus>>({})
  const [status, setStatus] = useState<IngressStatus | null>(null)
  const [statusLoading, setStatusLoading] = useState(false)
  const [showMigrateModal, setShowMigrateModal] = useState(false)
  const [migrating, setMigrating] = useState(false)
  const [installedControllers, setInstalledControllers] = useState<IngressControllerInstallation[]>([])

  useEffect(() => {
    if (namespace && name) {
      loadIngress()
      loadStatus()
      loadInstalledControllers() // Load controllers to check if migration is available
      if (showLogs) {
        loadLogs()
      }
    }
  }, [namespace, name, showLogs])

  useEffect(() => {
    if (showMigrateModal) {
      loadInstalledControllers() // Refresh controllers when modal opens
    }
  }, [showMigrateModal])

  const loadIngress = async (force = false) => {
    if (!namespace || !name) return

    setLoading(true)
    setError(null)
    try {
      const response = await ingressApi.get(namespace, name, force)
      console.log('loadIngress - response data:', response.data)
      console.log('loadIngress - ingressClassName:', response.data.ingressClassName)
      setIngress(response.data)
      // Force re-render after setting ingress
      setTimeout(() => {
        console.log('loadIngress - ingress state after update:', ingress)
      }, 100)
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to load ingress')
    } finally {
      setLoading(false)
    }
  }

  const handleDelete = async () => {
    if (!namespace || !name) return
    if (!confirm(`Are you sure you want to delete ingress ${name}?`)) {
      return
    }

    try {
      await ingressApi.delete(namespace, name)
      navigate('/')
    } catch (err: any) {
      alert(err.response?.data?.error || 'Failed to delete ingress')
    }
  }

  const loadInstalledControllers = async () => {
    try {
      const response = await ingressControllerApi.getInstalled(true)
      const controllers = response.data || []
      setInstalledControllers(controllers)
      console.log('Loaded installed controllers:', controllers)
    } catch (err) {
      console.error('Failed to load installed controllers:', err)
      setInstalledControllers([])
    }
  }

  const handleMigrate = async (targetController: string) => {
    if (!namespace || !name) return

    setMigrating(true)
    try {
      const response = await ingressApi.migrate(namespace, name, { targetController })
      setShowMigrateModal(false)
      alert(response.data.message || 'Ingress migrated successfully')
      // Clear frontend cache and force refresh to get updated data
      const { cache, CacheKeys } = await import('../utils/cache')
      cache.invalidate(CacheKeys.ingress(namespace, name))
      cache.invalidate(CacheKeys.ingresses(namespace))
      cache.invalidate(CacheKeys.ingresses()) // Also clear all namespaces cache
      // Force refresh to get updated data from server
      await loadIngress(true)
    } catch (err: any) {
      alert(err.response?.data?.error || 'Failed to migrate ingress')
    } finally {
      setMigrating(false)
    }
  }

  const getCurrentController = (): string => {
    if (!ingress) {
      console.log('getCurrentController - ingress is null')
      return 'default'
    }
    console.log('getCurrentController - ingress:', {
      name: ingress.name,
      namespace: ingress.namespace,
      ingressClassName: ingress.ingressClassName,
      fullIngress: ingress
    })
    if (!ingress.ingressClassName) {
      console.log('getCurrentController - no ingressClassName, returning default')
      return 'default'
    }
    const className = String(ingress.ingressClassName).toLowerCase().trim()
    console.log('getCurrentController - className (normalized):', className)
    if (className.includes('haproxy')) {
      console.log('getCurrentController - detected HAProxy')
      return 'haproxy'
    }
    if (className.includes('nginx')) {
      console.log('getCurrentController - detected NGINX')
      return 'nginx'
    }
    if (className.includes('traefik')) {
      console.log('getCurrentController - detected Traefik')
      return 'traefik'
    }
    if (className.includes('contour')) {
      console.log('getCurrentController - detected Contour')
      return 'contour'
    }
    console.log('getCurrentController - unknown controller, returning default')
    return 'default'
  }

  const getAvailableControllers = (): Array<{id: string, name: string}> => {
    const current = getCurrentController()
    const available: Array<{id: string, name: string}> = []
    
    console.log('getAvailableControllers - current:', current, 'installedControllers:', installedControllers)
    
    // Filter only nginx and haproxy controllers (exclude cert-manager and others)
    const ingressControllers = installedControllers.filter((controller: IngressControllerInstallation) => {
      const controllerId = (controller.controllerId || controller.name.toLowerCase()).toLowerCase()
      const nameLower = controller.name.toLowerCase()
      
      // Exclude cert-manager and other non-ingress controllers
      if (controllerId.includes('cert-manager') || nameLower.includes('cert-manager')) {
        return false
      }
      
      // Include nginx, haproxy, traefik, and contour
      return controllerId.includes('nginx') || 
             controllerId.includes('haproxy') || 
             controllerId.includes('traefik') ||
             controllerId.includes('contour') ||
             nameLower.includes('nginx') || 
             nameLower.includes('haproxy') ||
             nameLower.includes('traefik') ||
             nameLower.includes('contour') ||
             nameLower.includes('ingress-nginx')
    })
    
    console.log('Filtered ingress controllers:', ingressControllers)
    
    // Check filtered controllers
    ingressControllers.forEach((controller: IngressControllerInstallation) => {
      // Try to determine controller ID from controllerId, name, or labels
      let controllerId = controller.controllerId || ''
      
      // If controllerId is empty, try to infer from name
      if (!controllerId) {
        const nameLower = controller.name.toLowerCase()
        if (nameLower.includes('haproxy') || nameLower.includes('haproxy-ingress')) {
          controllerId = 'haproxy'
        } else if (nameLower.includes('nginx') || nameLower.includes('ingress-nginx')) {
          controllerId = 'nginx'
        } else if (nameLower.includes('traefik')) {
          controllerId = 'traefik'
        } else if (nameLower.includes('contour')) {
          controllerId = 'contour'
        } else {
          controllerId = nameLower
        }
      }
      
      // Normalize controller ID
      const normalizedId = controllerId.toLowerCase()
      const isHaproxy = normalizedId === 'haproxy' || normalizedId.includes('haproxy')
      const isNginx = normalizedId === 'nginx' || normalizedId.includes('nginx') || normalizedId.includes('ingress-nginx')
      const isTraefik = normalizedId === 'traefik' || normalizedId.includes('traefik')
      const isContour = normalizedId === 'contour' || normalizedId.includes('contour')
      
      // Determine display name
      let controllerName = controller.name
      if (isHaproxy) {
        controllerName = 'HAProxy'
      } else if (isNginx) {
        controllerName = 'NGINX'
      } else if (isTraefik) {
        controllerName = 'Traefik'
      } else if (isContour) {
        controllerName = 'Contour'
      }
      
      // Add to available if it's different from current
      if (isHaproxy && current !== 'haproxy') {
        available.push({ id: 'haproxy', name: controllerName })
      } else if (isNginx && current !== 'nginx') {
        available.push({ id: 'nginx', name: controllerName })
      } else if (isTraefik && current !== 'traefik') {
        console.log('Adding Traefik to available controllers')
        available.push({ id: 'traefik', name: controllerName })
      } else if (isContour && current !== 'contour') {
        console.log('Adding Contour to available controllers')
        available.push({ id: 'contour', name: controllerName })
      }
    })

    // Remove duplicates
    return available.filter((item, index, self) => 
      index === self.findIndex(t => t.id === item.id)
    )
  }

  const handleDownloadYAML = async () => {
    if (!namespace || !name || !ingress) return

    try {
      const response = await ingressApi.getYAML(namespace, name)
      const blob = new Blob([response.data], { type: 'application/x-yaml' })
      const url = window.URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `${namespace}-${name}-ingress.yaml`
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      window.URL.revokeObjectURL(url)
    } catch (err: any) {
      alert(err.response?.data?.error || 'Failed to download YAML')
    }
  }

  const isManagedByArgoCD = (ingress: IngressResource | null): boolean => {
    if (!ingress) return false
    return !!(
      ingress.annotations?.['argocd.argoproj.io/instance'] ||
      ingress.labels?.['app.kubernetes.io/instance'] ||
      ingress.annotations?.['argocd.argoproj.io/sync-wave']
    )
  }

  const loadLogs = async () => {
    if (!namespace || !name) return
    
    setLogsLoading(true)
    try {
      const response = await ingressApi.getLogs(namespace, name)
      setLogs(response.data.logs || [])
    } catch (err: any) {
      console.error('Failed to load logs:', err)
      setLogs([])
    } finally {
      setLogsLoading(false)
    }
  }

  const loadStatus = async () => {
    if (!namespace || !name) return
    
    setStatusLoading(true)
    try {
      const response = await ingressApi.getStatus(namespace, name)
      setStatus(response.data)
    } catch (err: any) {
      console.error('Failed to load status:', err)
    } finally {
      setStatusLoading(false)
    }
  }

  const handleCheckDNS = async () => {
    if (!namespace || !name) return
    
    setDnsChecking(true)
    try {
      const response = await ingressApi.checkDNS(namespace, name)
      setDnsResults(response.data.dns || {})
      // Also update status if available
      if (status) {
        setStatus({ ...status, dnsStatus: response.data.dns })
      }
    } catch (err: any) {
      alert(`Failed to check DNS: ${err.response?.data?.error || err.message}`)
    } finally {
      setDnsChecking(false)
    }
  }

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text)
  }

  if (loading) {
    return (
      <div className="flex justify-center items-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
      </div>
    )
  }

  if (error || !ingress) {
    return (
      <div className="bg-red-500/10 border border-red-500/30 text-red-400 px-4 py-3 rounded-lg">
        {error || 'Ingress not found'}
      </div>
    )
  }

  const hasTLS = ingress.tls && ingress.tls.length > 0
  
  // Determine controller type from ingressClassName (same logic as IngressCard)
  const getControllerDisplayName = () => {
    if (!ingress.ingressClassName) {
      return 'Default'
    }
    const className = String(ingress.ingressClassName).toLowerCase().trim()
    if (className.includes('haproxy')) return 'HAProxy'
    if (className.includes('nginx')) return 'NGINX'
    if (className.includes('traefik')) return 'Traefik'
    if (className.includes('contour')) return 'Contour'
    if (className.includes('kong')) return 'Kong'
    return ingress.ingressClassName
  }
  
  const ingressClassName = getControllerDisplayName()

  return (
    <div className="space-y-6">
      <button
        onClick={() => navigate('/')}
        className="flex items-center gap-2 text-gray-400 hover:text-gray-200 transition-colors mb-6"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to Ingresses
      </button>

      {isManagedByArgoCD(ingress) && (
        <div className="bg-yellow-500/10 border border-yellow-500/30 text-yellow-400 px-4 py-3 rounded-lg flex items-start">
          <AlertTriangle className="h-5 w-5 mr-2 mt-0.5 flex-shrink-0" />
          <div>
            <p className="font-medium">Managed by ArgoCD</p>
            <p className="text-sm mt-1">
              This resource is managed by ArgoCD. Changes made through this UI may be reverted by ArgoCD if not committed to Git.
              Use "Export YAML" to download the manifest and commit it to your Git repository.
            </p>
          </div>
        </div>
      )}

      <div className="space-y-4">
        <div className="flex items-start justify-between">
          <div>
            <h1 className="text-3xl font-bold text-gray-100">{ingress.name}</h1>
            <p className="text-gray-400 mt-2">
              Kubernetes Ingress Resource • {ingress.namespace} namespace
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleDownloadYAML}
              className="flex items-center gap-2 px-4 py-2 bg-gray-800 hover:bg-gray-700 border border-gray-700 rounded-lg transition-colors text-gray-100"
            >
              <Download className="w-4 h-4" />
              Export YAML
            </button>
            <button
              onClick={handleCheckDNS}
              disabled={dnsChecking}
              className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 border border-blue-700 rounded-lg transition-colors text-white"
            >
              <RefreshCw className={`w-4 h-4 ${dnsChecking ? 'animate-spin' : ''}`} />
              Check DNS
            </button>
            <Link
              to={`/ingress/${ingress.namespace}/${ingress.name}/logs`}
              className="flex items-center gap-2 px-4 py-2 bg-gray-800 hover:bg-gray-700 border border-gray-700 rounded-lg transition-colors text-gray-100"
            >
              <FileText className="w-4 h-4" />
              Logs
            </Link>
            <Link
              to={`/ingress/${ingress.namespace}/${ingress.name}/edit`}
              className="flex items-center gap-2 px-4 py-2 bg-gray-800 hover:bg-gray-700 border border-gray-700 rounded-lg transition-colors text-gray-100"
            >
              <Edit className="w-4 h-4" />
              Edit
            </Link>
            <button
              onClick={() => {
                console.log('Migrate clicked - current:', getCurrentController(), 'installed:', installedControllers, 'available:', getAvailableControllers())
                setShowMigrateModal(true)
              }}
              className="flex items-center gap-2 px-4 py-2 bg-purple-600/10 hover:bg-purple-600/20 border border-purple-600/30 rounded-lg transition-colors text-purple-400"
              title="Migrate Ingress to another controller"
            >
              <ArrowRightLeft className="w-4 h-4" />
              Migrate
            </button>
            <button
              onClick={handleDelete}
              className="flex items-center gap-2 px-4 py-2 bg-red-600/10 hover:bg-red-600/20 border border-red-600/30 rounded-lg transition-colors text-red-400"
            >
              <Trash2 className="w-4 h-4" />
              Delete
            </button>
          </div>
        </div>

        <div className="grid grid-cols-4 gap-4">
          <div className="bg-[#161b22] border border-gray-800 rounded-lg p-4">
            <p className="text-xs text-gray-400 uppercase tracking-wide">Status</p>
            <div className="flex items-center gap-2 mt-2">
              <CheckCircle className="w-5 h-5 text-green-500" />
              <span className="font-semibold text-gray-100 capitalize">
                {status?.loadBalancerIP || status?.ingressIPs?.length ? 'Active' : 'Pending'}
              </span>
            </div>
            {status?.loadBalancerIP && (
              <p className="text-xs text-gray-400 mt-1 font-mono">{status.loadBalancerIP}</p>
            )}
          </div>

          <div className="bg-[#161b22] border border-gray-800 rounded-lg p-4">
            <p className="text-xs text-gray-400 uppercase tracking-wide">Ingress Class</p>
            <p className="font-semibold mt-2 font-mono text-gray-100">{ingressClassName}</p>
          </div>

          <div className="bg-[#161b22] border border-gray-800 rounded-lg p-4">
            <p className="text-xs text-gray-400 uppercase tracking-wide">TLS</p>
            <div className="flex items-center gap-2 mt-2">
              {hasTLS ? (
                <>
                  <Lock className="w-5 h-5 text-green-500" />
                  <span className="font-semibold text-gray-100">Enabled</span>
                </>
              ) : (
                <>
                  <Unlock className="w-5 h-5 text-yellow-500" />
                  <span className="font-semibold text-gray-100">Disabled</span>
                </>
              )}
            </div>
          </div>

          <div className="bg-[#161b22] border border-gray-800 rounded-lg p-4">
            <p className="text-xs text-gray-400 uppercase tracking-wide">Rules</p>
            <p className="font-semibold text-sm mt-2 text-gray-100">
              {ingress.rules.length} rule{ingress.rules.length !== 1 ? 's' : ''}
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-6">
        <div className="space-y-4">
          <div className="bg-[#161b22] border border-gray-800 rounded-lg p-6">
            <h2 className="text-lg font-semibold flex items-center gap-2 mb-4 text-gray-100">
              <Globe className="w-5 h-5 text-blue-400" />
              Routing Rules
            </h2>
            <div className="space-y-4">
              {ingress.rules.length > 0 ? (
                ingress.rules.map((rule: IngressRule, idx: number) => (
                  <div key={idx} className="space-y-3">
                    <div>
                      <p className="text-xs text-gray-400 uppercase tracking-wide">Host</p>
                      <div className="flex items-center gap-2 mt-1">
                        <code className="flex-1 bg-[#0d1117] border border-gray-800 rounded px-3 py-2 text-sm font-mono text-gray-100">
                          {rule.host || '*'}
                        </code>
                        <button
                          onClick={() => copyToClipboard(rule.host || '*')}
                          className="p-2 hover:bg-gray-800 rounded transition-colors"
                        >
                          <Copy className="w-4 h-4 text-gray-400" />
                        </button>
                      </div>
                    </div>

                    {rule.paths && rule.paths.length > 0 ? (
                      rule.paths.map((path: IngressPath, pidx: number) => (
                        <div key={pidx} className="bg-[#0d1117] border border-gray-800 rounded p-3 space-y-2">
                          <div className="grid grid-cols-2 gap-3">
                            <div>
                              <p className="text-xs text-gray-400">Path</p>
                              <p className="font-mono text-sm mt-1 text-gray-100">{path.path}</p>
                            </div>
                            <div>
                              <p className="text-xs text-gray-400">Type</p>
                              <p className="font-mono text-sm mt-1 text-gray-100">{path.pathType}</p>
                            </div>
                          </div>
                          <div className="grid grid-cols-2 gap-3">
                            <div>
                              <p className="text-xs text-gray-400">Service</p>
                              <p className="font-mono text-sm mt-1 text-gray-100">{path.service}</p>
                            </div>
                            <div>
                              <p className="text-xs text-gray-400">Port</p>
                              <p className="font-mono text-sm mt-1 text-gray-100">{path.port}</p>
                            </div>
                          </div>
                        </div>
                      ))
                    ) : (
                      <p className="text-gray-400 text-sm">No paths configured</p>
                    )}
                  </div>
                ))
              ) : (
                <p className="text-gray-400 text-sm">No rules configured</p>
              )}
            </div>
          </div>
        </div>

        <div className="space-y-4">
          {ingress.labels && Object.keys(ingress.labels).length > 0 && (
            <div className="bg-[#161b22] border border-gray-800 rounded-lg p-6">
              <h2 className="text-lg font-semibold flex items-center gap-2 mb-4 text-gray-100">
                <Tag className="w-5 h-5 text-purple-400" />
                Labels
              </h2>
              <div className="space-y-2">
                {Object.entries(ingress.labels).map(([key, value]) => (
                  <div key={key} className="flex items-center justify-between bg-[#0d1117] border border-gray-800 rounded px-3 py-2">
                    <div className="font-mono text-sm">
                      <span className="text-gray-400">{key}:</span>{' '}
                      <span className="text-green-400">{String(value)}</span>
                    </div>
                    <button
                      onClick={() => copyToClipboard(`${key}=${value}`)}
                      className="p-1 hover:bg-gray-800 rounded transition-colors"
                    >
                      <Copy className="w-3 h-3 text-gray-400" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {ingress.annotations && Object.keys(ingress.annotations).length > 0 && (
            <div className="bg-[#161b22] border border-gray-800 rounded-lg p-6">
              <h2 className="text-lg font-semibold flex items-center gap-2 mb-4 text-gray-100">
                <FileText className="w-5 h-5 text-orange-400" />
                Annotations
              </h2>
              <div className="space-y-2">
                {Object.entries(ingress.annotations).map(([key, value]) => (
                  <div key={key} className="bg-[#0d1117] border border-gray-800 rounded p-3">
                    <div className="font-mono text-xs text-gray-400 break-all">{key}</div>
                    <div className="font-mono text-sm text-green-400 mt-1 break-all">{String(value)}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {showLogs && (
        <div className="bg-[#161b22] border border-gray-800 rounded-lg p-6">
          <div className="flex justify-between items-center mb-4">
            <h2 className="text-xl font-semibold text-gray-100">Logs</h2>
            <div className="flex space-x-2">
              <button
                onClick={loadLogs}
                disabled={logsLoading}
                className="inline-flex items-center px-3 py-1 bg-gray-800 hover:bg-gray-700 border border-gray-700 rounded-lg text-gray-100 disabled:opacity-50 text-sm transition-colors"
              >
                {logsLoading ? 'Loading...' : 'Refresh'}
              </button>
              <button
                onClick={() => {
                  const logText = logs.join('\n')
                  const blob = new Blob([logText], { type: 'text/plain' })
                  const url = window.URL.createObjectURL(blob)
                  const link = document.createElement('a')
                  link.href = url
                  link.download = `${namespace}-${name}-logs.txt`
                  document.body.appendChild(link)
                  link.click()
                  document.body.removeChild(link)
                  window.URL.revokeObjectURL(url)
                }}
                disabled={logs.length === 0}
                className="inline-flex items-center px-3 py-1 bg-gray-800 hover:bg-gray-700 border border-gray-700 rounded-lg text-gray-100 disabled:opacity-50 text-sm transition-colors"
              >
                <Download className="h-4 w-4 mr-2" />
                Download
              </button>
            </div>
          </div>
          {logsLoading ? (
            <div className="flex justify-center items-center h-32">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
            </div>
          ) : logs.length === 0 ? (
            <p className="text-gray-400">No logs found</p>
          ) : (
            <div className="bg-[#0d1117] border border-gray-800 rounded p-4 font-mono text-sm overflow-auto max-h-96">
              {logs.map((log, idx) => (
                <div key={idx} className="mb-1 text-green-400">{log}</div>
              ))}
            </div>
          )}
        </div>
      )}

      {ingress.tls && ingress.tls.length > 0 && (
        <div className="bg-[#161b22] border border-gray-800 rounded-lg p-6">
          <h2 className="text-lg font-semibold flex items-center gap-2 mb-4 text-gray-100">
            <Lock className="w-5 h-5 text-green-400" />
            TLS Configuration
          </h2>
          <div className="space-y-4">
            {ingress.tls.map((tls: IngressTLS, idx: number) => (
              <div key={idx} className="bg-[#0d1117] border border-gray-800 rounded p-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <p className="text-xs text-gray-400 uppercase tracking-wide mb-1">Secret Name</p>
                    <p className="font-mono text-sm text-gray-100">{tls.secretName}</p>
                  </div>
                  <div>
                    <p className="text-xs text-gray-400 uppercase tracking-wide mb-1">Hosts</p>
                    <div className="flex flex-wrap gap-2">
                      {tls.hosts && tls.hosts.slice(0, 3).map((host: string, hostIdx: number) => (
                        <span key={hostIdx} className="px-2 py-1 bg-gray-800 text-gray-300 text-xs rounded font-mono">
                          {host}
                        </span>
                      ))}
                      {tls.hosts && tls.hosts.length > 3 && (
                        <span className="px-2 py-1 bg-gray-800 text-gray-400 text-xs rounded">
                          +{tls.hosts.length - 3} more
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Status and Activity Section */}
      <div className="bg-[#161b22] border border-gray-800 rounded-lg p-6">
        <h2 className="text-lg font-semibold flex items-center gap-2 mb-4 text-gray-100">
          <Activity className="w-5 h-5 text-blue-400" />
          Status & Activity
        </h2>
        
        {statusLoading && (
          <div className="flex justify-center py-4">
            <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-blue-600"></div>
          </div>
        )}

        {/* Load Balancer IPs */}
        {status?.ingressIPs && status.ingressIPs.length > 0 && (
          <div className="mb-6">
            <p className="text-xs text-gray-400 uppercase tracking-wide mb-2">Load Balancer IPs</p>
            <div className="flex flex-wrap gap-2">
              {status.ingressIPs.map((ip: string, idx: number) => (
                <span key={idx} className="px-3 py-1 bg-blue-600/20 text-blue-400 border border-blue-600/30 rounded-lg font-mono text-sm">
                  {ip}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Events */}
        {status?.events && status.events.length > 0 && (
          <div className="mb-6">
            <p className="text-xs text-gray-400 uppercase tracking-wide mb-2">Recent Events</p>
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {status.events.slice(0, 10).map((event, idx: number) => (
                <div key={idx} className="bg-[#0d1117] border border-gray-800 rounded p-3">
                  <div className="flex items-start justify-between">
                    <div className="flex-1">
                      <div className="flex items-center gap-2 mb-1">
                        <span className={`text-xs px-2 py-0.5 rounded ${
                          event.type === 'Warning' ? 'bg-yellow-500/20 text-yellow-400' : 'bg-green-500/20 text-green-400'
                        }`}>
                          {event.type}
                        </span>
                        <span className="text-xs text-gray-400 font-mono">{event.reason}</span>
                        {event.count > 1 && (
                          <span className="text-xs text-gray-500">({event.count}x)</span>
                        )}
                      </div>
                      <p className="text-sm text-gray-300 mt-1">{event.message}</p>
                      <p className="text-xs text-gray-500 mt-1">
                        First: {new Date(event.firstSeen).toLocaleString()} • 
                        Last: {new Date(event.lastSeen).toLocaleString()}
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* DNS Status */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <p className="text-xs text-gray-400 uppercase tracking-wide">DNS Resolution</p>
            <button
              onClick={handleCheckDNS}
              disabled={dnsChecking}
              className="flex items-center gap-1 px-2 py-1 text-xs bg-blue-600/20 hover:bg-blue-600/30 text-blue-400 border border-blue-600/30 rounded disabled:opacity-50"
            >
              <RefreshCw className={`w-3 h-3 ${dnsChecking ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
          
          {(() => {
            // Use DNS results from check or from status
            const dnsData = Object.keys(dnsResults).length > 0 ? dnsResults : (status?.dnsStatus || {})
            
            return Object.keys(dnsData).length > 0 ? (
            <div className="space-y-2">
              {Object.entries(dnsData).map(([host, dns]: [string, DNSStatus]) => (
                <div key={host} className="bg-[#0d1117] border border-gray-800 rounded p-3">
                  <div className="flex items-center justify-between mb-2">
                    <span className="font-mono text-sm text-gray-100">{host}</span>
                    <span className={`text-xs px-2 py-0.5 rounded ${
                      dns.resolved ? 'bg-green-500/20 text-green-400' : 'bg-red-500/20 text-red-400'
                    }`}>
                      {dns.resolved ? 'Resolved' : 'Failed'}
                    </span>
                  </div>
                  {dns.resolved && dns.ips && dns.ips.length > 0 && (
                    <div className="mt-2">
                      <p className="text-xs text-gray-400 mb-1">IP Addresses:</p>
                      <div className="flex flex-wrap gap-2">
                        {dns.ips.map((ip: string, idx: number) => (
                          <span key={idx} className="px-2 py-0.5 bg-gray-800 text-gray-300 text-xs rounded font-mono">
                            {ip}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                  {!dns.resolved && dns.error && (
                    <p className="text-xs text-red-400 mt-2">{dns.error}</p>
                  )}
                </div>
              ))}
            </div>
            ) : (
              <p className="text-gray-400 text-sm">No DNS information available. Click "Refresh" to check DNS.</p>
            )
          })()}
        </div>
      </div>

      {/* Migrate Modal */}
      {showMigrateModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-[#0d1117] border border-gray-800 rounded-lg p-6 max-w-md w-full mx-4">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-bold text-gray-100">Migrate Ingress</h2>
              <button
                onClick={() => setShowMigrateModal(false)}
                className="text-gray-400 hover:text-gray-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            
            <p className="text-gray-400 mb-4">
              Current controller: <span className="font-semibold text-gray-200 capitalize">{getCurrentController()}</span>
            </p>

            <p className="text-gray-400 mb-4">
              Select target controller to migrate to:
            </p>

            <div className="space-y-2 mb-6">
              {(() => {
                const availableControllers = getAvailableControllers()
                console.log('Modal - available controllers:', availableControllers)
                
                if (availableControllers.length === 0) {
                  return (
                    <p className="text-gray-400 text-sm mb-4">
                      No other ingress controllers available for migration.
                    </p>
                  )
                }
                
                return availableControllers.map(({ id, name }) => (
                  <button
                    key={id}
                    onClick={() => handleMigrate(id)}
                    disabled={migrating}
                    className="w-full px-4 py-3 bg-gray-800 hover:bg-gray-700 border border-gray-700 rounded-lg transition-colors text-gray-100 text-left disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <span className="font-semibold">{name}</span>
                        <span className="text-xs text-gray-400 ml-2">({id})</span>
                      </div>
                      {migrating && (
                        <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-purple-400"></div>
                      )}
                    </div>
                  </button>
                ))
              })()}
            </div>


            <div className="flex justify-end gap-2">
              <button
                onClick={() => setShowMigrateModal(false)}
                disabled={migrating}
                className="px-4 py-2 bg-gray-800 hover:bg-gray-700 border border-gray-700 rounded-lg transition-colors text-gray-100 disabled:opacity-50"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
