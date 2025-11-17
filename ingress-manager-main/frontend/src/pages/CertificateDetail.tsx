import { useEffect, useState } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { certificateApi, CertificateResource } from '../api/client'
import { ArrowLeft, Edit, Trash2, Shield, Download, AlertTriangle, Globe, RefreshCw, Clock } from 'lucide-react'

export default function CertificateDetail() {
  const { namespace, name } = useParams<{ namespace: string; name: string }>()
  const navigate = useNavigate()
  const [certificate, setCertificate] = useState<CertificateResource | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (namespace && name) {
      loadCertificate()
    }
  }, [namespace, name])

  const loadCertificate = async () => {
    if (!namespace || !name) return

    setLoading(true)
    setError(null)
    try {
      const response = await certificateApi.get(namespace, name)
      setCertificate(response.data)
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to load certificate')
    } finally {
      setLoading(false)
    }
  }

  const handleDelete = async () => {
    if (!namespace || !name) return

    if (!confirm(`Are you sure you want to delete certificate ${name} in namespace ${namespace}?`)) {
      return
    }

    try {
      await certificateApi.delete(namespace, name)
      navigate('/certificates')
    } catch (err: any) {
      alert(err.response?.data?.error || 'Failed to delete certificate')
    }
  }

  const handleDownloadYAML = async () => {
    if (!namespace || !name) return
    try {
      const response = await certificateApi.getYAML(namespace, name)
      const blob = new Blob([response.data], { type: 'application/x-yaml' })
      const url = window.URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `${namespace}-${name}-certificate.yaml`
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      window.URL.revokeObjectURL(url)
    } catch (err: any) {
      alert(err.response?.data?.error || 'Failed to download YAML')
    }
  }

  const handleRenew = async () => {
    if (!namespace || !name) return

    if (!confirm(`Are you sure you want to renew certificate ${name}? This will trigger cert-manager to issue a new certificate.`)) {
      return
    }

    try {
      const response = await certificateApi.renew(namespace, name)
      alert(response.data.message + '\n\n' + (response.data.note || ''))
      // Reload certificate to get updated info
      setTimeout(() => {
        loadCertificate()
      }, 2000)
    } catch (err: any) {
      alert(err.response?.data?.error || 'Failed to renew certificate')
    }
  }

  const isManagedByArgoCD = (cert: CertificateResource | null): boolean => {
    if (!cert) return false
    // ArgoCD typically adds these annotations/labels
    return !!(
      cert.annotations?.['argocd.argoproj.io/instance'] ||
      cert.labels?.['app.kubernetes.io/instance'] ||
      cert.annotations?.['argocd.argoproj.io/sync-wave']
    )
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

  if (loading) {
    return (
      <div className="flex justify-center items-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
      </div>
    )
  }

  if (error || !certificate) {
    return (
      <div>
        <div className="mb-6">
          <button
            onClick={() => navigate('/certificates')}
            className="inline-flex items-center text-blue-400 hover:text-blue-300 mb-4"
          >
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back to Certificates
          </button>
          <h1 className="text-3xl font-bold text-gray-100 mb-2">Certificate Not Found</h1>
        </div>
        <div className="bg-red-500/10 border border-red-500/30 text-red-400 px-4 py-3 rounded">
          {error || 'Certificate not found'}
        </div>
      </div>
    )
  }

  return (
    <div>
      <div className="mb-6">
        <button
          onClick={() => navigate('/certificates')}
          className="inline-flex items-center text-blue-400 hover:text-blue-300 mb-4"
        >
          <ArrowLeft className="h-4 w-4 mr-2" />
          Back to Certificates
        </button>
        <div className="flex justify-between items-start">
          <div>
            <h1 className="text-3xl font-bold text-gray-100 mb-2">{certificate.name}</h1>
            <p className="text-gray-400">
              Namespace: <span className="font-mono">{certificate.namespace}</span>
            </p>
          </div>
          <div className="flex space-x-2">
            <button
              onClick={handleDownloadYAML}
              className="inline-flex items-center px-4 py-2 bg-gray-800 border border-gray-700 text-gray-100 rounded-lg hover:bg-gray-700"
            >
              <Download className="h-4 w-4 mr-2" />
              Export YAML
            </button>
            <button
              onClick={handleRenew}
              className="inline-flex items-center px-4 py-2 bg-green-600/10 border border-green-600/30 text-green-400 rounded-lg hover:bg-green-600/20"
            >
              <RefreshCw className="h-4 w-4 mr-2" />
              Renew Certificate
            </button>
            <Link
              to={`/certificates/${certificate.namespace}/${certificate.name}/edit`}
              className="inline-flex items-center px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700"
            >
              <Edit className="h-4 w-4 mr-2" />
              Edit
            </Link>
            <button
              onClick={handleDelete}
              className="inline-flex items-center px-4 py-2 bg-red-600/10 border border-red-600/30 text-red-400 rounded-lg hover:bg-red-600/20"
            >
              <Trash2 className="h-4 w-4 mr-2" />
              Delete
            </button>
          </div>
        </div>
      </div>

      {isManagedByArgoCD(certificate) && (
        <div className="bg-yellow-500/10 border border-yellow-500/30 text-yellow-400 px-4 py-3 rounded-md flex items-start">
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

      <div className="space-y-6">
        <div className="grid grid-cols-4 gap-4">
          <div className="bg-[#161b22] border border-gray-800 rounded-lg p-4">
            <p className="text-xs text-gray-400 uppercase tracking-wide">Status</p>
            <div className="flex items-center gap-2 mt-2">
              <Shield className="w-5 h-5 text-green-500" />
              <span className={`font-semibold ${getStatusColor(certificate.status)} inline-flex items-center px-2 py-1 rounded text-xs`}>
                {certificate.status}
              </span>
            </div>
          </div>
          
          {certificate.daysUntilExpiry !== undefined && (
            <div className="bg-[#161b22] border border-gray-800 rounded-lg p-4">
              <p className="text-xs text-gray-400 uppercase tracking-wide">Days Until Expiry</p>
              <div className="flex items-center gap-2 mt-2">
                <Clock className={`w-5 h-5 ${
                  certificate.daysUntilExpiry < 30 ? 'text-red-500' :
                  certificate.daysUntilExpiry < 60 ? 'text-yellow-500' :
                  'text-green-500'
                }`} />
                <span className={`font-semibold text-lg ${
                  certificate.daysUntilExpiry < 30 ? 'text-red-400' :
                  certificate.daysUntilExpiry < 60 ? 'text-yellow-400' :
                  'text-green-400'
                }`}>
                  {certificate.daysUntilExpiry}
                </span>
              </div>
            </div>
          )}
        </div>

        <div className="bg-[#161b22] border border-gray-800 rounded-lg p-6">
          <h2 className="text-lg font-semibold flex items-center gap-2 mb-4 text-gray-100">
            <Globe className="w-5 h-5 text-blue-400" />
            DNS Names
          </h2>
          {certificate.dnsNames.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {certificate.dnsNames.map((dns: string, idx: number) => (
                <span
                  key={idx}
                  className="inline-flex items-center px-3 py-1 rounded-full text-sm font-medium bg-blue-600/20 text-blue-400 border border-blue-600/30"
                >
                  {dns}
                </span>
              ))}
            </div>
          ) : (
            <p className="text-gray-400">No DNS names configured</p>
          )}
        </div>

        <div className="bg-[#161b22] rounded-lg shadow p-6">
          <h2 className="text-xl font-semibold text-gray-100 mb-4">Issuer Information</h2>
          <div className="space-y-2">
            <div className="bg-[#0d1117] border border-gray-800 rounded p-3 mb-2">
              <div className="text-xs text-gray-400 mb-1">Issuer</div>
              <div className="text-gray-100 font-mono">{certificate.issuer}</div>
            </div>
            <div className="bg-[#0d1117] border border-gray-800 rounded p-3 mb-2">
              <div className="text-xs text-gray-400 mb-1">Issuer Kind</div>
              <div className="text-gray-100 font-mono">{certificate.issuerRef.kind}</div>
            </div>
            <div className="bg-[#0d1117] border border-gray-800 rounded p-3 mb-2">
              <div className="text-xs text-gray-400 mb-1">Issuer Name</div>
              <div className="text-gray-100 font-mono">{certificate.issuerRef.name}</div>
            </div>
            {certificate.issuerRef.group && (
              <div className="bg-[#0d1117] border border-gray-800 rounded p-3">
                <div className="text-xs text-gray-400 mb-1">Issuer Group</div>
                <div className="text-gray-100 font-mono">{certificate.issuerRef.group}</div>
              </div>
            )}
          </div>
        </div>

        <div className="bg-[#161b22] rounded-lg shadow p-6">
          <h2 className="text-xl font-semibold text-gray-100 mb-4">Secret Information</h2>
          <div className="flex border-b border-gray-100 pb-2">
            <div className="font-medium text-gray-400 w-1/3">Secret Name:</div>
            <div className="text-gray-100 flex-1 font-mono">{certificate.secretName}</div>
          </div>
        </div>

        {certificate.annotations && Object.keys(certificate.annotations).length > 0 && (
          <div className="bg-[#161b22] rounded-lg shadow p-6">
            <h2 className="text-xl font-semibold text-gray-100 mb-4">Annotations</h2>
            <div className="space-y-2">
              {Object.entries(certificate.annotations).map(([key, value]) => (
                <div key={key} className="flex border-b border-gray-100 pb-2">
                  <div className="font-mono text-sm text-gray-400 w-1/3">{key}:</div>
                  <div className="font-mono text-sm text-gray-100 flex-1">{String(value)}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {certificate.labels && Object.keys(certificate.labels).length > 0 && (
          <div className="bg-[#161b22] rounded-lg shadow p-6">
            <h2 className="text-xl font-semibold text-gray-100 mb-4">Labels</h2>
            <div className="flex flex-wrap gap-2">
              {Object.entries(certificate.labels).map(([key, value]) => (
                <span
                  key={key}
                  className="inline-flex items-center px-3 py-1 rounded-full text-sm font-medium bg-gray-800 text-gray-400"
                >
                  {key}: {String(value)}
                </span>
              ))}
            </div>
          </div>
        )}

        <div className="bg-[#161b22] rounded-lg shadow p-6">
          <h2 className="text-xl font-semibold text-gray-100 mb-4 flex items-center gap-2">
            <Clock className="w-5 h-5 text-blue-400" />
            Certificate Validity
          </h2>
          <div className="space-y-3">
            {certificate.notBefore && (
              <div className="bg-[#0d1117] border border-gray-800 rounded p-3">
                <div className="text-xs text-gray-400 mb-1">Valid From (Not Before)</div>
                <div className="text-gray-100 font-mono">{new Date(certificate.notBefore).toLocaleString()}</div>
              </div>
            )}
            {certificate.notAfter && (
              <div className="bg-[#0d1117] border border-gray-800 rounded p-3">
                <div className="text-xs text-gray-400 mb-1">Expires At (Not After)</div>
                <div className={`font-mono ${
                  certificate.daysUntilExpiry !== undefined && certificate.daysUntilExpiry < 30 ? 'text-red-400' :
                  certificate.daysUntilExpiry !== undefined && certificate.daysUntilExpiry < 60 ? 'text-yellow-400' :
                  'text-gray-100'
                }`}>
                  {new Date(certificate.notAfter).toLocaleString()}
                  {certificate.daysUntilExpiry !== undefined && (
                    <span className="ml-2 text-sm">
                      ({certificate.daysUntilExpiry} days remaining)
                    </span>
                  )}
                </div>
              </div>
            )}
            {!certificate.notBefore && !certificate.notAfter && (
              <div className="bg-yellow-500/10 border border-yellow-500/30 rounded p-3">
                <div className="text-yellow-400 text-sm font-medium mb-1">
                  Certificate validity information not available
                </div>
                <div className="text-gray-400 text-xs space-y-1">
                  {certificate.status === 'Pending' ? (
                    <p>• Certificate is still being issued by cert-manager. Please wait a few minutes.</p>
                  ) : certificate.status === 'Ready' ? (
                    <>
                      <p>• The certificate is marked as Ready, but the secret may not contain the certificate data yet.</p>
                      <p>• Secret name: <span className="font-mono text-gray-300">{certificate.secretName}</span></p>
                      <p>• Check if the secret exists: <code className="bg-gray-800 px-1 rounded">kubectl get secret {certificate.secretName} -n {certificate.namespace}</code></p>
                    </>
                  ) : (
                    <>
                      <p>• The certificate may not be issued yet or the secret may not exist.</p>
                      <p>• Secret name: <span className="font-mono text-gray-300">{certificate.secretName}</span></p>
                      <p>• Certificate status: <span className="font-mono text-gray-300">{certificate.status}</span></p>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {certificate.createdAt && (
          <div className="bg-[#161b22] rounded-lg shadow p-6">
            <h2 className="text-xl font-semibold text-gray-100 mb-4">Metadata</h2>
            <div className="flex border-b border-gray-100 pb-2">
              <div className="font-medium text-gray-400 w-1/3">Created At:</div>
              <div className="text-gray-100 flex-1">{new Date(certificate.createdAt).toLocaleString()}</div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

