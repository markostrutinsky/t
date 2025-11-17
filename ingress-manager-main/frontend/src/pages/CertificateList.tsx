import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { certificateApi, namespaceApi, CertificateResource, Namespace } from '../api/client'
import { Search, Trash2, Edit, Plus, Shield } from 'lucide-react'
import Pagination from '../components/Pagination'

export default function CertificateList() {
  const [certificates, setCertificates] = useState<CertificateResource[]>([])
  const [namespaces, setNamespaces] = useState<Namespace[]>([])
  const [selectedNamespace, setSelectedNamespace] = useState<string>('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [searchTerm, setSearchTerm] = useState('')
  const [currentPage, setCurrentPage] = useState(1)
  const itemsPerPage = 10

  useEffect(() => {
    loadNamespaces()
    loadCertificates()
  }, [])

  useEffect(() => {
    loadCertificates()
  }, [selectedNamespace])

  const loadNamespaces = async () => {
    try {
      const response = await namespaceApi.getAll()
      setNamespaces(response.data)
    } catch (err) {
      console.error('Failed to load namespaces:', err)
    }
  }

  const loadCertificates = async () => {
    setLoading(true)
    setError(null)
    try {
      const response = await certificateApi.getAll(selectedNamespace || undefined)
      setCertificates(response.data)
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to load certificates')
    } finally {
      setLoading(false)
    }
  }

  const handleDelete = async (namespace: string, name: string) => {
    if (!confirm(`Are you sure you want to delete certificate ${name} in namespace ${namespace}?`)) {
      return
    }

    try {
      await certificateApi.delete(namespace, name)
      loadCertificates()
    } catch (err: any) {
      alert(err.response?.data?.error || 'Failed to delete certificate')
    }
  }

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'Ready':
        return 'bg-green-500/10 text-green-400 border border-green-500/30'
      case 'Pending':
        return 'bg-yellow-500/10 text-yellow-400 border border-yellow-500/30'
      default:
        return 'bg-gray-800 text-gray-400 border border-gray-700'
    }
  }

  const filteredCertificates = certificates.filter((cert) => {
    const matchesSearch = 
      cert.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      cert.namespace.toLowerCase().includes(searchTerm.toLowerCase()) ||
      cert.dnsNames.some((dns: string) => dns.toLowerCase().includes(searchTerm.toLowerCase()))
    return matchesSearch
  })

  // Reset to page 1 when search or filter changes
  useEffect(() => {
    setCurrentPage(1)
  }, [searchTerm, selectedNamespace])

  const totalPages = Math.ceil(filteredCertificates.length / itemsPerPage)
  const startIndex = (currentPage - 1) * itemsPerPage
  const endIndex = startIndex + itemsPerPage
  const paginatedCertificates = filteredCertificates.slice(startIndex, endIndex)

  if (loading && certificates.length === 0) {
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
          <h2 className="text-2xl font-bold text-gray-100">Certificates</h2>
          <p className="text-sm text-gray-400 mt-1">
            Manage your cert-manager Certificate resources
          </p>
        </div>
        <Link
          to="/certificates/create"
          className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors font-medium text-white"
        >
          <Plus className="w-4 h-4" />
          Create Certificate
        </Link>
      </div>

      <div className="bg-[#161b22] border border-gray-800 rounded-lg p-4">
        <div className="flex flex-col sm:flex-row gap-4">
          <div className="flex-1 relative">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-5 w-5 text-gray-400" />
            <input
              type="text"
              placeholder="Search certificates..."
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
            onClick={loadCertificates}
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

      {filteredCertificates.length === 0 ? (
        <div className="bg-[#161b22] border border-gray-800 rounded-lg p-12 text-center">
          <Shield className="w-12 h-12 text-gray-600 mx-auto mb-4" />
          <h3 className="text-lg font-medium text-gray-400">No certificates found</h3>
          <p className="text-sm text-gray-500 mt-1">
            {searchTerm ? 'Try adjusting your search query' : 'Create your first certificate to get started'}
          </p>
        </div>
      ) : (
        <div className="bg-[#161b22] border border-gray-800 rounded-lg overflow-hidden">
          <table className="min-w-full divide-y divide-gray-800">
            <thead className="bg-[#0d1117]">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase tracking-wider">
                  Name
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase tracking-wider">
                  Namespace
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase tracking-wider">
                  DNS Names
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase tracking-wider">
                  Issuer
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase tracking-wider">
                  Status
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase tracking-wider">
                  Expires
                </th>
                <th className="px-6 py-3 text-right text-xs font-medium text-gray-400 uppercase tracking-wider">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="bg-[#161b22] divide-y divide-gray-800">
              {paginatedCertificates.map((cert) => (
                <tr key={`${cert.namespace}-${cert.name}`} className="hover:bg-[#0d1117] transition-colors">
                  <td className="px-6 py-4 whitespace-nowrap">
                    <Link
                      to={`/certificates/${cert.namespace}/${cert.name}`}
                      className="text-blue-400 hover:text-blue-300 font-medium"
                    >
                      {cert.name}
                    </Link>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-400">
                    {cert.namespace}
                  </td>
                  <td className="px-6 py-4">
                    <div className="flex flex-wrap gap-2">
                      {cert.dnsNames.length > 0 ? (
                        <>
                          {cert.dnsNames.slice(0, 3).map((dns: string, idx: number) => (
                            <span
                              key={idx}
                              className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-600/20 text-blue-400 border border-blue-600/30"
                            >
                              {dns}
                            </span>
                          ))}
                          {cert.dnsNames.length > 3 && (
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-gray-800 text-gray-400">
                              +{cert.dnsNames.length - 3} more
                            </span>
                          )}
                        </>
                      ) : (
                        <span className="text-gray-400 text-sm">No DNS names</span>
                      )}
                    </div>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-400 font-mono">
                    {cert.issuer}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${getStatusColor(cert.status)}`}>
                      {cert.status}
                    </span>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    {cert.notAfter ? (
                      <div className="text-sm">
                        <div className={`${
                          cert.daysUntilExpiry !== undefined && cert.daysUntilExpiry < 30 ? 'text-red-400' :
                          cert.daysUntilExpiry !== undefined && cert.daysUntilExpiry < 60 ? 'text-yellow-400' :
                          'text-gray-400'
                        }`}>
                          {new Date(cert.notAfter).toLocaleDateString()}
                        </div>
                        {cert.daysUntilExpiry !== undefined && (
                          <div className="text-xs text-gray-500 mt-1">
                            {cert.daysUntilExpiry} days left
                          </div>
                        )}
                      </div>
                    ) : (
                      <span className="text-gray-500 text-sm">N/A</span>
                    )}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                    <div className="flex justify-end space-x-2">
                      <Link
                        to={`/certificates/${cert.namespace}/${cert.name}`}
                        className="text-blue-400 hover:text-blue-300"
                      >
                        <Edit className="h-5 w-5" />
                      </Link>
                      <button
                        onClick={() => handleDelete(cert.namespace, cert.name)}
                        className="text-red-400 hover:text-red-300"
                      >
                        <Trash2 className="h-5 w-5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          
          {totalPages > 1 && (
            <div className="p-4">
              <Pagination
                currentPage={currentPage}
                totalPages={totalPages}
                onPageChange={setCurrentPage}
                itemsPerPage={itemsPerPage}
                totalItems={filteredCertificates.length}
              />
            </div>
          )}
        </div>
      )}
    </div>
  )
}

