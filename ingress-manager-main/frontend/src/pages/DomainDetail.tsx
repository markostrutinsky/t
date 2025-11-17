import { useEffect, useState } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { ingressApi, certificateApi, IngressResource, CertificateResource } from '../api/client'
import { ArrowLeft, ExternalLink, Shield, AlertCircle, FileText, Download } from 'lucide-react'

interface DomainIngressInfo {
  ingress: IngressResource
  tls?: {
    secretName: string
    hosts: string[]
  }
  certificate?: CertificateResource
}

export default function DomainDetail() {
  const { domain } = useParams<{ domain: string }>()
  const navigate = useNavigate()
  const [domainDecoded, setDomainDecoded] = useState<string>('')
  const [ingresses, setIngresses] = useState<DomainIngressInfo[]>([])
  const [certificates, setCertificates] = useState<CertificateResource[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [logs, setLogs] = useState<string[]>([])
  const [logsLoading, setLogsLoading] = useState(false)

  useEffect(() => {
    if (domain) {
      const decoded = decodeURIComponent(domain)
      setDomainDecoded(decoded)
      loadDomainData(decoded)
    }
  }, [domain])

  const loadDomainData = async (domainName: string) => {
    setLoading(true)
    setError(null)
    try {
      const [ingressesResponse, certificatesResponse] = await Promise.all([
        ingressApi.getAll(),
        certificateApi.getAll(),
      ])

      // Filter ingresses that have this domain
      const domainIngresses: DomainIngressInfo[] = []
      for (const ingress of ingressesResponse.data) {
        if (ingress.hosts.includes(domainName)) {
          const info: DomainIngressInfo = { ingress }
          
          // Find TLS config for this domain
          if (ingress.tls) {
            for (const tls of ingress.tls) {
              if (tls.hosts.includes(domainName)) {
                info.tls = {
                  secretName: tls.secretName,
                  hosts: tls.hosts,
                }
                
                // Find certificate for this secret
                const cert = certificatesResponse.data.find(c => 
                  c.namespace === ingress.namespace && 
                  c.secretName === tls.secretName
                )
                if (cert) {
                  info.certificate = cert
                }
                break
              }
            }
          }
          
          domainIngresses.push(info)
        }
      }

      // Filter certificates that have this domain
      const domainCerts = certificatesResponse.data.filter(cert => 
        cert.dnsNames.includes(domainName)
      )

      setIngresses(domainIngresses)
      setCertificates(domainCerts)
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to load domain data')
    } finally {
      setLoading(false)
    }
  }

  const loadLogs = async () => {
    if (!domainDecoded) return
    
    setLogsLoading(true)
    try {
      const response = await ingressApi.getDomainLogs(domainDecoded)
      setLogs(response.data.logs || [])
    } catch (err: any) {
      console.error('Failed to load logs:', err)
      setLogs([])
    } finally {
      setLogsLoading(false)
    }
  }

  const getCertificateStatusColor = (status: string) => {
    switch (status) {
      case 'Ready':
        return 'bg-green-500/10 text-green-400 border border-green-500/30'
      case 'Pending':
        return 'bg-yellow-500/10 text-yellow-400 border border-yellow-500/30'
      default:
        return 'bg-gray-800 text-gray-400 border border-gray-700'
    }
  }

  if (loading) {
    return (
      <div className="flex justify-center items-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
      </div>
    )
  }

  if (error || !domainDecoded) {
    return (
      <div>
        <div className="mb-6">
          <button
            onClick={() => navigate('/domains')}
            className="flex items-center gap-2 text-gray-400 hover:text-gray-200 transition-colors mb-6"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Domains
          </button>
          <h1 className="text-3xl font-bold text-gray-100 mb-2">Domain Not Found</h1>
        </div>
        <div className="bg-red-500/10 border border-red-500/30 text-red-400 px-4 py-3 rounded">
          {error || 'Domain not found'}
        </div>
      </div>
    )
  }

  const hasTLS = ingresses.some(i => i.tls !== undefined)
  const readyCert = certificates.find(c => c.status === 'Ready')
  const certificateStatus = readyCert ? 'Ready' : certificates.length > 0 ? 'Pending' : 'No Certificate'

  return (
    <div>
      <div className="mb-6">
          <button
            onClick={() => navigate('/domains')}
            className="flex items-center gap-2 text-gray-400 hover:text-gray-200 transition-colors mb-6"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Domains
          </button>
        <div className="flex justify-between items-start">
          <div>
            <h1 className="text-3xl font-bold text-gray-100 mb-2 flex items-center">
              <ExternalLink className="h-8 w-8 mr-2 text-blue-400" />
              {domainDecoded}
            </h1>
            <p className="text-gray-400">Domain information and logs</p>
          </div>
          <div className="flex space-x-2">
            <button
              onClick={loadLogs}
              disabled={logsLoading}
              className="inline-flex items-center px-4 py-2 bg-gray-800 border border-gray-700 text-gray-100 rounded-lg hover:bg-gray-700 disabled:opacity-50 transition-colors"
            >
              <FileText className="h-4 w-4 mr-2" />
              {logsLoading ? 'Loading...' : 'Load Logs'}
            </button>
          </div>
        </div>
      </div>

      <div className="space-y-6">
        <div className="bg-[#161b22] border border-gray-800 rounded-lg p-6">
          <h2 className="text-xl font-semibold text-gray-100 mb-4">Domain Status</h2>
          <div className="grid grid-cols-3 gap-4">
            <div>
              <p className="text-sm text-gray-400">TLS Status</p>
              <div className="mt-2">
                {hasTLS ? (
                  <div className="flex items-center">
                    <Shield className="h-5 w-5 text-green-600 mr-2" />
                    <span className="text-green-600 font-medium">Enabled</span>
                  </div>
                ) : (
                  <div className="flex items-center">
                    <AlertCircle className="h-5 w-5 text-gray-400 mr-2" />
                    <span className="text-gray-400">Not Enabled</span>
                  </div>
                )}
              </div>
            </div>
            <div>
              <p className="text-sm text-gray-400">Certificate Status</p>
              <div className="mt-2">
                <span className={`inline-flex items-center px-3 py-1 rounded-full text-sm font-medium ${getCertificateStatusColor(certificateStatus)}`}>
                  {certificateStatus}
                </span>
              </div>
            </div>
            <div>
              <p className="text-sm text-gray-400">Associated Ingresses</p>
              <p className="text-2xl font-bold text-gray-100 mt-2">{ingresses.length}</p>
            </div>
          </div>
        </div>

        <div className="bg-[#161b22] border border-gray-800 rounded-lg p-6">
          <h2 className="text-xl font-semibold text-gray-100 mb-4">Associated Ingresses</h2>
          {ingresses.length === 0 ? (
            <p className="text-gray-400">No ingresses found for this domain</p>
          ) : (
            <div className="space-y-4">
              {ingresses.map((info, idx) => (
                <div key={idx} className="bg-[#0d1117] border border-gray-800 rounded-lg p-4">
                  <div className="flex justify-between items-start">
                    <div className="flex-1">
                      <Link
                        to={`/ingress/${info.ingress.namespace}/${info.ingress.name}`}
                        className="text-lg font-medium text-blue-400 hover:text-blue-300"
                      >
                        {info.ingress.namespace}/{info.ingress.name}
                      </Link>
                      <p className="text-sm text-gray-400 mt-1">
                        {info.ingress.rules.length} rule(s)
                      </p>
                      {info.tls && (
                        <div className="mt-2">
                          <p className="text-sm text-gray-400">TLS Secret: <span className="font-mono">{info.tls.secretName}</span></p>
                          {info.certificate && (
                            <Link
                              to={`/certificates/${info.certificate.namespace}/${info.certificate.name}`}
                              className="text-sm text-purple-400 hover:text-purple-300"
                            >
                              Certificate: {info.certificate.name} ({info.certificate.status})
                            </Link>
                          )}
                        </div>
                      )}
                    </div>
                    <div className="flex space-x-2">
                      <Link
                        to={`/ingress/${info.ingress.namespace}/${info.ingress.name}`}
                        className="text-blue-400 hover:text-blue-300 text-sm"
                      >
                        View
                      </Link>
                      <Link
                        to={`/ingress/${info.ingress.namespace}/${info.ingress.name}/logs`}
                        className="text-gray-400 hover:text-gray-800 text-sm"
                      >
                        Logs
                      </Link>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {certificates.length > 0 && (
          <div className="bg-[#161b22] border border-gray-800 rounded-lg p-6">
            <h2 className="text-xl font-semibold text-gray-100 mb-4">Certificates</h2>
            <div className="space-y-4">
              {certificates.map((cert) => (
                <div key={`${cert.namespace}-${cert.name}`} className="bg-[#0d1117] border border-gray-800 rounded-lg p-4">
                  <div className="flex justify-between items-start">
                    <div>
                      <Link
                        to={`/certificates/${cert.namespace}/${cert.name}`}
                        className="text-lg font-medium text-purple-400 hover:text-purple-300"
                      >
                        {cert.namespace}/{cert.name}
                      </Link>
                      <p className="text-sm text-gray-400 mt-1">
                        Issuer: {cert.issuer} | Secret: {cert.secretName}
                      </p>
                    </div>
                    <span className={`inline-flex items-center px-3 py-1 rounded-full text-sm font-medium ${getCertificateStatusColor(cert.status)}`}>
                      {cert.status}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {logs.length > 0 && (
          <div className="bg-[#161b22] border border-gray-800 rounded-lg p-6">
            <div className="flex justify-between items-center mb-4">
              <h2 className="text-xl font-semibold text-gray-100">Logs</h2>
              <button
                onClick={() => {
                  const logText = logs.join('\n')
                  const blob = new Blob([logText], { type: 'text/plain' })
                  const url = window.URL.createObjectURL(blob)
                  const link = document.createElement('a')
                  link.href = url
                  link.download = `${domainDecoded}-logs.txt`
                  document.body.appendChild(link)
                  link.click()
                  document.body.removeChild(link)
                  window.URL.revokeObjectURL(url)
                }}
                className="inline-flex items-center px-3 py-1 bg-gray-800 border border-gray-700 text-gray-100 rounded-lg hover:bg-gray-700 text-sm transition-colors"
              >
                <Download className="h-4 w-4 mr-2" />
                Download
              </button>
            </div>
            <div className="bg-gray-900 text-green-400 p-4 rounded font-mono text-sm overflow-auto max-h-96">
              {logs.map((log, idx) => (
                <div key={idx} className="mb-1">{log}</div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

