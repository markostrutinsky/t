import { useEffect, useState } from 'react'
import { ingressApi, certificateApi, namespaceApi, IngressResource, CertificateResource, Namespace } from '../api/client'
import { Search, Globe, Shield, AlertTriangle, CheckCircle, RefreshCw } from 'lucide-react'
import DomainCard from '../components/DomainCard'
import Pagination from '../components/Pagination'

interface DomainInfo {
  domain: string
  ingresses: Array<{
    name: string
    namespace: string
    tls?: {
      secretName: string
      hasCert: boolean
    }
  }>
  certificates: Array<{
    name: string
    namespace: string
    status: string
    issuer: string
  }>
  hasTLS: boolean
  certificateStatus: string
}

export default function DomainList() {
  const [domains, setDomains] = useState<DomainInfo[]>([])
  const [namespaces, setNamespaces] = useState<Namespace[]>([])
  const [selectedNamespace, setSelectedNamespace] = useState<string>('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [searchTerm, setSearchTerm] = useState('')
  const [currentPage, setCurrentPage] = useState(1)
  const itemsPerPage = 10

  useEffect(() => {
    loadNamespaces()
    loadData()
  }, [])

  useEffect(() => {
    loadData()
  }, [selectedNamespace])

  const loadNamespaces = async () => {
    try {
      const response = await namespaceApi.getAll()
      setNamespaces(response.data)
    } catch (err) {
      console.error('Failed to load namespaces:', err)
    }
  }

  const loadData = async () => {
    setLoading(true)
    setError(null)
    try {
      const [ingressesResponse, certificatesResponse] = await Promise.all([
        ingressApi.getAll(selectedNamespace || undefined),
        certificateApi.getAll(selectedNamespace || undefined),
      ])
      processDomains(ingressesResponse.data, certificatesResponse.data)
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to load data')
    } finally {
      setLoading(false)
    }
  }

  const processDomains = (ingressList: IngressResource[], certList: CertificateResource[]) => {
    const domainMap = new Map<string, DomainInfo>()

    // Process ingresses
    for (const ingress of ingressList) {
      for (const host of ingress.hosts) {
        if (!domainMap.has(host)) {
          domainMap.set(host, {
            domain: host,
            ingresses: [],
            certificates: [],
            hasTLS: false,
            certificateStatus: 'Unknown',
          })
        }

        const domainInfo = domainMap.get(host)!
        
        // Check if this ingress has TLS for this host
        let tlsConfig = undefined
        if (ingress.tls) {
          for (const tls of ingress.tls) {
            if (tls.hosts.includes(host)) {
              tlsConfig = {
                secretName: tls.secretName,
                hasCert: false,
              }
              
              // Check if certificate exists for this secret
              const cert = certList.find(c => 
                c.namespace === ingress.namespace && 
                c.secretName === tls.secretName
              )
              if (cert) {
                tlsConfig.hasCert = true
                if (!domainInfo.certificates.find(c => c.name === cert.name)) {
                  domainInfo.certificates.push({
                    name: cert.name,
                    namespace: cert.namespace,
                    status: cert.status,
                    issuer: cert.issuer,
                  })
                }
              }
              break
            }
          }
        }

        domainInfo.ingresses.push({
          name: ingress.name,
          namespace: ingress.namespace,
          tls: tlsConfig,
        })

        if (tlsConfig) {
          domainInfo.hasTLS = true
        }
      }
    }

    // Set certificate status
    for (const [, domainInfo] of domainMap) {
      if (domainInfo.certificates.length > 0) {
        const readyCert = domainInfo.certificates.find(c => c.status === 'Ready')
        if (readyCert) {
          domainInfo.certificateStatus = 'Ready'
        } else {
          domainInfo.certificateStatus = 'Pending'
        }
      } else if (domainInfo.hasTLS) {
        domainInfo.certificateStatus = 'No Certificate'
      }
    }

    const domainsArray = Array.from(domainMap.values())
    domainsArray.sort((a, b) => a.domain.localeCompare(b.domain))
    setDomains(domainsArray)
  }

  const filteredDomains = domains.filter((domainInfo) => {
    const matchesSearch = 
      domainInfo.domain.toLowerCase().includes(searchTerm.toLowerCase()) ||
      domainInfo.ingresses.some(i => 
        i.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        i.namespace.toLowerCase().includes(searchTerm.toLowerCase())
      )
    return matchesSearch
  })

  // Reset to page 1 when search or filter changes
  useEffect(() => {
    setCurrentPage(1)
  }, [searchTerm, selectedNamespace])

  const totalPages = Math.ceil(filteredDomains.length / itemsPerPage)
  const startIndex = (currentPage - 1) * itemsPerPage
  const endIndex = startIndex + itemsPerPage
  const paginatedDomains = filteredDomains.slice(startIndex, endIndex)

  if (loading && domains.length === 0) {
    return (
      <div className="flex justify-center items-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
      </div>
    )
  }

  const stats = {
    total: domains.length,
    active: domains.length, // All domains are considered active
    sslValid: domains.filter((d) => d.certificateStatus === 'Ready').length,
    sslExpiring: domains.filter((d) => d.certificateStatus === 'Pending').length,
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-gray-100">Domains</h2>
          <p className="text-sm text-gray-400 mt-1">
            Monitor and manage your domain certificates
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={loadData}
            className="flex items-center gap-2 px-4 py-2 bg-[#161b22] border border-gray-800 hover:border-gray-700 rounded-lg transition-colors font-medium text-gray-100"
          >
            <RefreshCw className="w-4 h-4" />
            Sync All
          </button>
        </div>
      </div>

      <div className="grid grid-cols-4 gap-4">
        <div className="bg-[#161b22] border border-gray-800 rounded-lg p-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs text-gray-400 uppercase tracking-wide">Total Domains</p>
              <p className="text-2xl font-bold mt-1 text-gray-100">{stats.total}</p>
            </div>
            <Globe className="w-8 h-8 text-gray-600" />
          </div>
        </div>

        <div className="bg-[#161b22] border border-gray-800 rounded-lg p-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs text-gray-400 uppercase tracking-wide">Active</p>
              <p className="text-2xl font-bold mt-1 text-green-500">{stats.active}</p>
            </div>
            <CheckCircle className="w-8 h-8 text-green-600" />
          </div>
        </div>

        <div className="bg-[#161b22] border border-gray-800 rounded-lg p-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs text-gray-400 uppercase tracking-wide">SSL Valid</p>
              <p className="text-2xl font-bold mt-1 text-green-500">{stats.sslValid}</p>
            </div>
            <Shield className="w-8 h-8 text-green-600" />
          </div>
        </div>

        <div className="bg-[#161b22] border border-gray-800 rounded-lg p-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs text-gray-400 uppercase tracking-wide">Expiring Soon</p>
              <p className="text-2xl font-bold mt-1 text-yellow-500">{stats.sslExpiring}</p>
            </div>
            <AlertTriangle className="w-8 h-8 text-yellow-600" />
          </div>
        </div>
      </div>

      <div className="bg-[#161b22] border border-gray-800 rounded-lg p-4">
        <div className="flex flex-col sm:flex-row gap-4">
          <div className="flex-1 relative">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-5 h-5 text-gray-400" />
            <input
              type="text"
              placeholder="Search domains..."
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
          <button
            onClick={loadData}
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

      {filteredDomains.length === 0 ? (
        <div className="bg-[#161b22] border border-gray-800 rounded-lg p-12 text-center">
          <Globe className="w-12 h-12 text-gray-600 mx-auto mb-4" />
          <h3 className="text-lg font-medium text-gray-400">No domains found</h3>
          <p className="text-sm text-gray-500 mt-1">
            {searchTerm ? 'Try adjusting your search query' : 'No domains configured yet'}
          </p>
        </div>
      ) : (
        <>
          <div className="grid gap-4">
            {paginatedDomains.map((domain) => (
              <DomainCard key={domain.domain} domain={domain} />
            ))}
          </div>
          
          {totalPages > 1 && (
            <div className="bg-[#161b22] border border-gray-800 rounded-lg p-4">
              <Pagination
                currentPage={currentPage}
                totalPages={totalPages}
                onPageChange={setCurrentPage}
                itemsPerPage={itemsPerPage}
                totalItems={filteredDomains.length}
              />
            </div>
          )}
        </>
      )}
    </div>
  )
}

