import { useEffect, useMemo, useState } from 'react'
import {
  ingressControllerApi,
  IngressControllerCatalogItem,
  IngressControllerInstallation,
} from '../api/client'
import {
  RefreshCw,
  Layers,
  CheckCircle,
  AlertTriangle,
  ExternalLink,
  Info,
  DownloadCloud,
  UploadCloud,
  Hammer,
} from 'lucide-react'

const defaultInstallState = {
  controllerId: null as string | null,
  namespace: '',
  submitting: false,
}

export default function IngressControllers() {
  const [catalog, setCatalog] = useState<IngressControllerCatalogItem[]>([])
  const [installed, setInstalled] = useState<IngressControllerInstallation[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [actionMessage, setActionMessage] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [installState, setInstallState] = useState(defaultInstallState)
  const [uninstallingId, setUninstallingId] = useState<string | null>(null)

  useEffect(() => {
    fetchData()
  }, [])

  const fetchData = async (options?: { force?: boolean; showSpinner?: boolean }) => {
    const force = options?.force ?? false
    const showSpinner = options?.showSpinner ?? false

    setError(null)
    if (showSpinner) {
      setRefreshing(true)
    } else {
      setLoading(true)
    }

    try {
      const [catalogRes, installedRes] = await Promise.all([
        ingressControllerApi.getCatalog(force),
        ingressControllerApi.getInstalled(force),
      ])
      setCatalog(catalogRes.data)
      setInstalled(installedRes.data)
    } catch (err: any) {
      setError(err.response?.data?.error || err.message || 'Failed to load ingress controllers')
    } finally {
      if (showSpinner) {
        setRefreshing(false)
      } else {
        setLoading(false)
      }
    }
  }

  const stats = useMemo(() => {
    const healthy = installed.filter((item) => item.status === 'Available').length
    const degraded = installed.filter((item) => item.status !== 'Available').length
    return {
      available: catalog.length,
      installed: installed.length,
      healthy,
      degraded,
    }
  }, [catalog.length, installed])

  const handleRefresh = async () => {
    setActionMessage(null)
    setActionError(null)
    await fetchData({ force: true, showSpinner: true })
  }

  const handleInstallClick = (item: IngressControllerCatalogItem) => {
    setActionMessage(null)
    setActionError(null)
    setInstallState({
      controllerId: item.id,
      namespace: item.defaultNamespace || '',
      submitting: false,
    })
  }

  const handleInstallSubmit = async () => {
    if (!installState.controllerId) {
      return
    }

    setActionMessage(null)
    setActionError(null)
    setInstallState((prev) => ({ ...prev, submitting: true }))

    try {
      const response = await ingressControllerApi.install({
        controllerId: installState.controllerId,
        namespace: installState.namespace || undefined,
      })

      if (response.data?.installed) {
        setInstalled(response.data.installed)
      } else {
        const installedRes = await ingressControllerApi.getInstalled(true)
        setInstalled(installedRes.data)
      }

      setActionMessage(response.data?.message || 'Controller installation requested')
      setInstallState(defaultInstallState)
    } catch (err: any) {
      setActionError(err.response?.data?.error || err.message || 'Failed to install controller')
      setInstallState((prev) => ({ ...prev, submitting: false }))
    }
  }

  const handleCancelInstall = () => {
    setInstallState(defaultInstallState)
  }

  const handleUninstall = async (controller: IngressControllerInstallation) => {
    const confirmed = window.confirm(
      `Uninstall ${controller.name} (${controller.namespace})? This will remove controller resources.`
    )
    if (!confirmed) {
      return
    }

    setActionMessage(null)
    setActionError(null)
    setUninstallingId(controller.id)

    try {
      const response = await ingressControllerApi.uninstall({
        controllerId: controller.id,
        namespace: controller.namespace,
      })

      if (response.data?.installed) {
        setInstalled(response.data.installed)
      } else {
        const installedRes = await ingressControllerApi.getInstalled(true)
        setInstalled(installedRes.data)
      }

      setActionMessage(response.data?.message || 'Controller uninstall requested')
    } catch (err: any) {
      setActionError(err.response?.data?.error || err.message || 'Failed to uninstall controller')
    } finally {
      setUninstallingId(null)
    }
  }

  if (loading) {
    return (
      <div className="flex justify-center items-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-gray-100">Ingress Controllers</h2>
          <p className="text-sm text-gray-400 mt-1">
            Discover, install, and manage ingress controllers across your cluster
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={handleRefresh}
            disabled={refreshing}
            className="flex items-center gap-2 px-4 py-2 bg-[#161b22] border border-gray-800 hover:border-gray-700 rounded-lg transition-colors font-medium text-gray-100 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <StatCard
          title="Available Controllers"
          value={stats.available}
          icon={Layers}
          color="text-blue-400"
        />
        <StatCard
          title="Installed"
          value={stats.installed}
          icon={DownloadCloud}
          color="text-green-400"
        />
        <StatCard
          title="Healthy"
          value={stats.healthy}
          icon={CheckCircle}
          color="text-emerald-400"
        />
        <StatCard
          title="Attention Needed"
          value={stats.degraded}
          icon={AlertTriangle}
          color="text-orange-400"
        />
      </div>

      {error && (
        <div className="bg-red-500/10 border border-red-500/30 text-red-400 px-4 py-3 rounded-lg">
          {error}
        </div>
      )}

      {actionError && (
        <div className="bg-red-500/10 border border-red-500/30 text-red-400 px-4 py-3 rounded-lg">
          {actionError}
        </div>
      )}

      {actionMessage && (
        <div className="bg-green-500/10 border border-green-500/30 text-green-400 px-4 py-3 rounded-lg">
          {actionMessage}
        </div>
      )}

      <section className="space-y-4">
        <div className="flex items-center gap-3">
          <h3 className="text-xl font-semibold text-gray-100">Installed Controllers</h3>
          <span className="text-xs px-2 py-1 bg-blue-500/10 border border-blue-500/30 text-blue-300 rounded-full uppercase tracking-wide">
            {installed.length}
          </span>
        </div>

        {installed.length === 0 ? (
          <div className="bg-[#161b22] border border-gray-800 rounded-lg p-8 text-center">
            <DownloadCloud className="w-12 h-12 text-gray-600 mx-auto mb-4" />
            <h3 className="text-lg font-medium text-gray-300">No ingress controllers detected</h3>
            <p className="text-sm text-gray-500 mt-1">
              Install one from the catalog below to start routing traffic.
            </p>
          </div>
        ) : (
          <div className="grid gap-4">
            {installed.map((controller) => (
              <div
                key={`${controller.id}-${controller.namespace}-${controller.name}`}
                className="bg-[#161b22] border border-gray-800 rounded-lg p-5"
              >
                <div className="flex flex-col lg:flex-row gap-4 lg:items-center lg:justify-between">
                  <div>
                    <div className="flex items-center gap-3">
                      <h4 className="text-lg font-semibold text-gray-100">
                        {controller.name}
                        <span className="ml-2 text-xs font-medium text-gray-500 bg-gray-800 px-2 py-0.5 rounded">
                          {controller.namespace}
                        </span>
                      </h4>
                      <StatusBadge status={controller.status} />
                    </div>
                    <div className="mt-2 text-sm text-gray-400 space-y-1">
                      <div>
                        <span className="text-gray-500">Version:</span>{' '}
                        <span className="text-gray-300">
                          {controller.version || 'Unknown'}
                        </span>
                      </div>
                      <div>
                        <span className="text-gray-500">Replicas:</span>{' '}
                        <span className="text-gray-300">
                          {controller.ready}/{controller.replicas} ready
                        </span>
                      </div>
                      {controller.conditions && controller.conditions.length > 0 && (
                        <div className="flex items-start gap-1">
                          <Info className="w-4 h-4 mt-0.5 text-gray-500" />
                          <span className="text-gray-400">
                            {controller.conditions.join(', ')}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2">
                    <button
                      onClick={() => handleUninstall(controller)}
                      disabled={uninstallingId === controller.id}
                      className="flex items-center justify-center gap-2 px-4 py-2 bg-red-500/10 border border-red-500/30 text-red-300 hover:bg-red-500/20 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <UploadCloud className="w-4 h-4" />
                      {uninstallingId === controller.id ? 'Uninstalling...' : 'Uninstall'}
                    </button>
                    <button
                      onClick={() => handleRefresh()}
                      className="flex items-center justify-center gap-2 px-4 py-2 bg-gray-800 border border-gray-700 hover:bg-gray-700 text-gray-100 rounded-lg transition-colors"
                    >
                      <Hammer className="w-4 h-4" />
                      Check Status
                    </button>
                  </div>
                </div>

                {controller.notes && controller.notes.length > 0 && (
                  <div className="mt-4 bg-blue-500/5 border border-blue-500/20 rounded-lg p-3 text-sm text-blue-200 flex gap-2">
                    <Info className="w-4 h-4 mt-0.5 flex-shrink-0" />
                    <div className="space-y-1">
                      {controller.notes.map((note, index) => (
                        <p key={index}>{note}</p>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-4">
        <div className="flex items-center gap-3">
          <h3 className="text-xl font-semibold text-gray-100">Controller Catalog</h3>
          <span className="text-xs px-2 py-1 bg-gray-500/10 border border-gray-500/30 text-gray-300 rounded-full uppercase tracking-wide">
            {catalog.length}
          </span>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          {catalog.map((item) => {
            const installOpen = installState.controllerId === item.id
            const isSubmitting = installOpen && installState.submitting
            return (
              <div key={item.id} className="bg-[#161b22] border border-gray-800 rounded-lg p-5 space-y-4">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h4 className="text-lg font-semibold text-gray-100">{item.name}</h4>
                    <p className="text-sm text-gray-400 mt-1">{item.description}</p>
                    <div className="mt-2 flex flex-wrap gap-2 text-xs text-gray-500">
                      <span className="bg-gray-800 px-2 py-1 rounded-full">
                        {item.provider}
                      </span>
                      <span className="bg-gray-800 px-2 py-1 rounded-full">
                        {item.category}
                      </span>
                      {item.tags?.map((tag) => (
                        <span key={tag} className="bg-gray-800 px-2 py-1 rounded-full">
                          #{tag}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <a
                      href={item.documentationUrl || item.homepage}
                      target="_blank"
                      rel="noreferrer"
                      className="text-gray-400 hover:text-gray-200 transition-colors"
                    >
                      <ExternalLink className="w-5 h-5" />
                    </a>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm text-gray-400">
                  <div>
                    <span className="text-gray-500 block text-xs uppercase tracking-wide">
                      Default Namespace
                    </span>
                    <span className="text-gray-200">{item.defaultNamespace || 'N/A'}</span>
                  </div>
                  <div>
                    <span className="text-gray-500 block text-xs uppercase tracking-wide">
                      Protocols
                    </span>
                    <span className="text-gray-200">
                      {item.supportsProtocols?.join(', ') || 'HTTP, HTTPS'}
                    </span>
                  </div>
                </div>

                {item.requires && item.requires.length > 0 && (
                  <div className="bg-amber-500/5 border border-amber-500/20 rounded-lg p-3 text-sm text-amber-200 flex gap-2">
                    <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" />
                    <div className="space-y-1">
                      {item.requires.map((req, index) => (
                        <p key={index}>{req}</p>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex flex-col gap-3">
                  {installOpen ? (
                    <div className="bg-[#0d1117] border border-gray-800 rounded-lg p-4 space-y-3">
                      <div>
                        <label className="text-xs uppercase tracking-wide text-gray-500 block mb-1">
                          Target Namespace
                        </label>
                        <input
                          type="text"
                          value={installState.namespace}
                          onChange={(e) =>
                            setInstallState((prev) => ({
                              ...prev,
                              namespace: e.target.value,
                            }))
                          }
                          placeholder={item.defaultNamespace || 'kube-system'}
                          className="w-full bg-[#161b22] border border-gray-800 rounded-lg px-3 py-2 text-sm text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent"
                        />
                      </div>
                      <div className="flex items-center gap-2 text-xs text-gray-500">
                        <Info className="w-4 h-4" />
                        Leave empty to use the default namespace for this controller.
                      </div>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <button
                          onClick={handleInstallSubmit}
                          disabled={isSubmitting}
                          className="flex-1 flex items-center justify-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          <DownloadCloud className="w-4 h-4" />
                          {isSubmitting ? 'Installing...' : 'Confirm Install'}
                        </button>
                        <button
                          onClick={handleCancelInstall}
                          disabled={isSubmitting}
                          className="flex-1 flex items-center justify-center gap-2 px-4 py-2 bg-gray-800 hover:bg-gray-700 text-gray-200 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      onClick={() => handleInstallClick(item)}
                      className="flex items-center justify-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg transition-colors"
                    >
                      <DownloadCloud className="w-4 h-4" />
                      Install Controller
                    </button>
                  )}
                </div>

                {item.notes && item.notes.length > 0 && (
                  <div className="bg-blue-500/5 border border-blue-500/20 rounded-lg p-3 text-sm text-blue-200 flex gap-2">
                    <Info className="w-4 h-4 mt-0.5 flex-shrink-0" />
                    <div className="space-y-1">
                      {item.notes.map((note, index) => (
                        <p key={index}>{note}</p>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </section>
    </div>
  )
}

function StatCard({
  title,
  value,
  icon: Icon,
  color,
}: {
  title: string
  value: number
  icon: typeof Layers
  color: string
}) {
  return (
    <div className="bg-[#161b22] border border-gray-800 rounded-lg p-4 flex items-center justify-between">
      <div>
        <p className="text-xs text-gray-500 uppercase tracking-wide">{title}</p>
        <p className="text-2xl font-bold mt-1 text-gray-100">{value}</p>
      </div>
      <Icon className={`w-8 h-8 ${color}`} />
    </div>
  )
}

function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    Available: 'bg-green-500/10 border-green-500/30 text-green-300',
    Degraded: 'bg-amber-500/10 border-amber-500/30 text-amber-200',
    Unknown: 'bg-gray-500/10 border-gray-500/30 text-gray-300',
  }
  const className =
    styles[status] || 'bg-gray-500/10 border-gray-500/30 text-gray-300'

  return (
    <span className={`text-xs px-2 py-1 border rounded-full ${className}`}>
      {status}
    </span>
  )
}

