import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ingressApi, namespaceApi, ingressControllerApi, IngressResource, Namespace, IngressControllerInstallation } from '../api/client'
import { Search, Plus, Globe, CheckCircle, AlertCircle, Filter } from 'lucide-react'
import IngressCard from '../components/IngressCard'
import Pagination from '../components/Pagination'

export default function IngressList() {
  const [ingresses, setIngresses] = useState<IngressResource[]>([])
  const [namespaces, setNamespaces] = useState<Namespace[]>([])
  const [selectedNamespace, setSelectedNamespace] = useState<string>('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [searchTerm, setSearchTerm] = useState('')
  const [selectedController, setSelectedController] = useState<string>('')
  const [installedControllers, setInstalledControllers] = useState<IngressControllerInstallation[]>([])
  const [loadingControllers, setLoadingControllers] = useState(false)
  const [currentPage, setCurrentPage] = useState(1)
  const itemsPerPage = 10

  useEffect(() => {
    loadNamespaces()
    loadIngresses()
    loadInstalledControllers()
  }, [])

  useEffect(() => {
    loadIngresses()
  }, [selectedNamespace])

  const loadNamespaces = async () => {
    try {
      const response = await namespaceApi.getAll()
      setNamespaces(response.data)
    } catch (err) {
      console.error('Failed to load namespaces:', err)
    }
  }

  const loadIngresses = async () => {
    setLoading(true)
    setError(null)
    try {
      const response = await ingressApi.getAll(selectedNamespace || undefined)
      setIngresses(response.data)
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to load ingresses')
    } finally {
      setLoading(false)
    }
  }

  const loadInstalledControllers = async () => {
    setLoadingControllers(true)
    try {
      const response = await ingressControllerApi.getInstalled(true)
      setInstalledControllers(response.data || [])
    } catch (err) {
      console.error('Failed to load installed controllers:', err)
      setInstalledControllers([])
    } finally {
      setLoadingControllers(false)
    }
  }

  const filteredIngresses = ingresses.filter((ingress) => {
    const matchesSearch = 
      ingress.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      ingress.namespace.toLowerCase().includes(searchTerm.toLowerCase()) ||
      ingress.hosts.some((host: string) => host.toLowerCase().includes(searchTerm.toLowerCase()))
    
    // Filter by controller type
    if (selectedController) {
      // Special case: filter for ingresses without controller
      if (selectedController === '__no_controller__') {
        return !ingress.ingressClassName || ingress.ingressClassName === ''
      }
      
      const ingressClassName = ingress.ingressClassName?.toLowerCase() || ''
      const controllerId = selectedController.toLowerCase()
      
      // If ingress has no ingressClassName and we're filtering by specific controller, exclude it
      if (!ingressClassName) {
        return false
      }
      
      // Match by controller ID in ingressClassName
      // e.g., "haproxy" matches "haproxy" or "haproxy-ingress"
      if (!ingressClassName.includes(controllerId)) {
        return false
      }
    }
    
    return matchesSearch
  })

  // Reset to page 1 when search or filter changes
  useEffect(() => {
    setCurrentPage(1)
  }, [searchTerm, selectedNamespace, selectedController])

  const totalPages = Math.ceil(filteredIngresses.length / itemsPerPage)
  const startIndex = (currentPage - 1) * itemsPerPage
  const endIndex = startIndex + itemsPerPage
  const paginatedIngresses = filteredIngresses.slice(startIndex, endIndex)

  const stats = {
    total: ingresses.length,
    withTLS: ingresses.filter((i) => i.tls && i.tls.length > 0).length,
    withoutTLS: ingresses.filter((i) => !i.tls || i.tls.length === 0).length,
  }

  if (loading && ingresses.length === 0) {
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
          <h2 className="text-2xl font-bold text-gray-100">Ingresses</h2>
          <p className="text-sm text-gray-400 mt-1">
            Manage your Kubernetes ingress resources
          </p>
        </div>
        <Link
          to="/create"
          className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors font-medium text-white"
        >
          <Plus className="w-4 h-4" />
          Create Ingress
        </Link>
      </div>

      <div className="grid grid-cols-3 gap-4">
        <div className="bg-[#161b22] border border-gray-800 rounded-lg p-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs text-gray-400 uppercase tracking-wide">Total</p>
              <p className="text-2xl font-bold mt-1 text-gray-100">{stats.total}</p>
            </div>
            <Globe className="w-8 h-8 text-gray-600" />
          </div>
        </div>

        <div className="bg-[#161b22] border border-gray-800 rounded-lg p-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs text-gray-400 uppercase tracking-wide">With TLS</p>
              <p className="text-2xl font-bold mt-1 text-green-500">{stats.withTLS}</p>
            </div>
            <CheckCircle className="w-8 h-8 text-green-600" />
          </div>
        </div>

        <div className="bg-[#161b22] border border-gray-800 rounded-lg p-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs text-gray-400 uppercase tracking-wide">Without TLS</p>
              <p className="text-2xl font-bold mt-1 text-yellow-500">{stats.withoutTLS}</p>
            </div>
            <AlertCircle className="w-8 h-8 text-yellow-600" />
          </div>
        </div>
      </div>

      <div className="bg-[#161b22] border border-gray-800 rounded-lg p-4">
        <div className="flex flex-col sm:flex-row gap-4">
          <div className="flex-1 relative">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-5 w-5 text-gray-400" />
            <input
              type="text"
              placeholder="Search ingresses by name, host, or namespace..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full bg-[#0d1117] border border-gray-800 rounded-lg pl-10 pr-4 py-3 text-sm text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent placeholder-gray-500"
            />
          </div>
          <select
            value={selectedNamespace}
            onChange={(e) => setSelectedNamespace(e.target.value)}
            className="px-4 py-2 bg-[#0d1117] border border-gray-800 rounded-lg text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent"
          >
            <option value="">All Namespaces</option>
            {namespaces.map((ns) => (
              <option key={ns.name} value={ns.name}>
                {ns.name}
              </option>
            ))}
          </select>
          <div className="relative">
            <Filter className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400 pointer-events-none" />
            <select
              value={selectedController}
              onChange={(e) => setSelectedController(e.target.value)}
              disabled={loadingControllers}
              className="pl-9 pr-4 py-2 bg-[#0d1117] border border-gray-800 rounded-lg text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <option value="">{loadingControllers ? 'Loading...' : 'All Controllers'}</option>
              <option value="__no_controller__">No Controller (Default)</option>
              {loadingControllers ? (
                <option value="" disabled>Loading controllers...</option>
              ) : (
                installedControllers.map((controller) => {
                const controllerId = controller.controllerId || ''
                const displayName = controller.controllerId 
                  ? `${controller.name} (${controller.controllerId})`
                  : controller.name
                return (
                  <option key={controller.id} value={controllerId}>
                    {displayName}
                  </option>
                )
              }))}
            </select>
          </div>
          <button
            onClick={() => {
              loadIngresses()
              loadInstalledControllers()
            }}
            className="px-4 py-2 bg-gray-800 hover:bg-gray-700 border border-gray-700 rounded-lg text-gray-100 transition-colors"
          >
            Refresh
          </button>
        </div>
      </div>

      {error && (
        <div className="bg-red-500/10 border border-red-500/30 text-red-400 px-4 py-3 rounded-lg mb-4">
          {error}
        </div>
      )}

      {filteredIngresses.length === 0 ? (
        <div className="bg-[#161b22] border border-gray-800 rounded-lg p-12 text-center">
          <Globe className="w-12 h-12 text-gray-600 mx-auto mb-4" />
          <h3 className="text-lg font-medium text-gray-400">No ingresses found</h3>
          <p className="text-sm text-gray-500 mt-1">
            {searchTerm ? 'Try adjusting your search query' : 'Create your first ingress to get started'}
          </p>
        </div>
      ) : (
        <>
          <div className="grid gap-4">
            {paginatedIngresses.map((ingress) => (
              <IngressCard key={`${ingress.namespace}-${ingress.name}`} ingress={ingress} />
            ))}
          </div>
          
          {totalPages > 1 && (
            <div className="bg-[#161b22] border border-gray-800 rounded-lg p-4">
              <Pagination
                currentPage={currentPage}
                totalPages={totalPages}
                onPageChange={setCurrentPage}
                itemsPerPage={itemsPerPage}
                totalItems={filteredIngresses.length}
              />
            </div>
          )}
        </>
      )}
    </div>
  )
}

