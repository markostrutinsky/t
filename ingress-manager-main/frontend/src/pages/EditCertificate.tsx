import { useState, useEffect } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { certificateApi, issuerApi, namespaceApi, CreateCertificateRequest, CertificateResource, Namespace, Issuer } from '../api/client'
import { ArrowLeft, Plus, Trash2, AlertTriangle } from 'lucide-react'

export default function EditCertificate() {
  const { namespace, name } = useParams<{ namespace: string; name: string }>()
  const navigate = useNavigate()
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [namespaces, setNamespaces] = useState<Namespace[]>([])
  const [issuers, setIssuers] = useState<Issuer[]>([])
  const [formData, setFormData] = useState<CreateCertificateRequest>({
    name: '',
    namespace: '',
    dnsNames: [],
    issuerRef: {
      name: '',
      kind: 'ClusterIssuer',
    },
    secretName: '',
    annotations: {},
    labels: {},
  })
  const [dnsNameInput, setDnsNameInput] = useState('')
  const [annotations, setAnnotations] = useState<Array<{key: string, value: string}>>([])
  const [labels, setLabels] = useState<Array<{key: string, value: string}>>([])
  const [originalCertificate, setOriginalCertificate] = useState<CertificateResource | null>(null)

  useEffect(() => {
    if (namespace && name) {
      loadCertificate()
      loadNamespaces()
    }
  }, [namespace, name])

  useEffect(() => {
    if (formData.namespace) {
      loadIssuers()
    }
  }, [formData.namespace])

  const loadNamespaces = async () => {
    try {
      const response = await namespaceApi.getAll()
      setNamespaces(response.data)
    } catch (err) {
      console.error('Failed to load namespaces:', err)
    }
  }

  const loadIssuers = async () => {
    try {
      const [issuersResponse, clusterIssuersResponse] = await Promise.all([
        issuerApi.getAll(formData.namespace),
        issuerApi.getClusterIssuers()
      ])
      const issuers = Array.isArray(issuersResponse.data) ? issuersResponse.data : []
      const clusterIssuers = Array.isArray(clusterIssuersResponse.data) ? clusterIssuersResponse.data : []
      const allIssuers = [...issuers, ...clusterIssuers]
      setIssuers(allIssuers)
    } catch (err) {
      console.error('Failed to load issuers:', err)
      // Try to load cluster issuers separately if combined request fails
      try {
        const clusterIssuersResponse = await issuerApi.getClusterIssuers()
        const clusterIssuers = Array.isArray(clusterIssuersResponse.data) ? clusterIssuersResponse.data : []
        setIssuers(clusterIssuers)
      } catch (clusterErr) {
        console.error('Failed to load cluster issuers:', clusterErr)
        setIssuers([])
      }
    }
  }

  const loadCertificate = async () => {
    if (!namespace || !name) return

    setLoading(true)
    setError(null)
    try {
      const response = await certificateApi.get(namespace, name)
      const cert = response.data
      setOriginalCertificate(cert)
      
      setFormData({
        name: cert.name,
        namespace: cert.namespace,
        dnsNames: cert.dnsNames || [],
        issuerRef: cert.issuerRef,
        secretName: cert.secretName,
        annotations: cert.annotations || {},
        labels: cert.labels || {},
      })
      
      // Initialize annotations and labels arrays for editing
      setAnnotations(
        Object.entries(cert.annotations || {}).map(([key, value]) => ({ key, value: String(value) }))
      )
      setLabels(
        Object.entries(cert.labels || {}).map(([key, value]) => ({ key, value: String(value) }))
      )
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to load certificate')
    } finally {
      setLoading(false)
    }
  }

  const isManagedByArgoCD = (): boolean => {
    if (!originalCertificate) return false
    return !!(
      originalCertificate.annotations?.['argocd.argoproj.io/instance'] ||
      originalCertificate.labels?.['app.kubernetes.io/instance'] ||
      originalCertificate.annotations?.['argocd.argoproj.io/sync-wave']
    )
  }

  const addDNSName = () => {
    if (dnsNameInput.trim()) {
      setFormData({
        ...formData,
        dnsNames: [...formData.dnsNames, dnsNameInput.trim()],
      })
      setDnsNameInput('')
    }
  }

  const removeDNSName = (index: number) => {
    const newDNSNames = formData.dnsNames.filter((_, i) => i !== index)
    setFormData({ ...formData, dnsNames: newDNSNames })
  }

  const addAnnotation = () => {
    setAnnotations([...annotations, { key: '', value: '' }])
  }

  const updateAnnotation = (index: number, key: string, value: string) => {
    const newAnnotations = [...annotations]
    newAnnotations[index] = { key, value }
    setAnnotations(newAnnotations)
    setFormData({
      ...formData,
      annotations: Object.fromEntries(
        newAnnotations.filter((a: {key: string, value: string}) => a.key).map((a: {key: string, value: string}) => [a.key, a.value])
      ),
    })
  }

  const removeAnnotation = (index: number) => {
    const newAnnotations = annotations.filter((_, i) => i !== index)
    setAnnotations(newAnnotations)
    setFormData({
      ...formData,
      annotations: Object.fromEntries(
        newAnnotations.filter((a: {key: string, value: string}) => a.key).map((a: {key: string, value: string}) => [a.key, a.value])
      ),
    })
  }

  const addLabel = () => {
    setLabels([...labels, { key: '', value: '' }])
  }

  const updateLabel = (index: number, key: string, value: string) => {
    const newLabels = [...labels]
    newLabels[index] = { key, value }
    setLabels(newLabels)
    setFormData({
      ...formData,
      labels: Object.fromEntries(
        newLabels.filter((l: {key: string, value: string}) => l.key).map((l: {key: string, value: string}) => [l.key, l.value])
      ),
    })
  }

  const removeLabel = (index: number) => {
    const newLabels = labels.filter((_, i) => i !== index)
    setLabels(newLabels)
    setFormData({
      ...formData,
      labels: Object.fromEntries(
        newLabels.filter((l: {key: string, value: string}) => l.key).map((l: {key: string, value: string}) => [l.key, l.value])
      ),
    })
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!namespace || !name) return

    if (!formData.name || !formData.namespace || formData.dnsNames.length === 0 || !formData.issuerRef.name || !formData.secretName) {
      alert('Please fill in all required fields')
      return
    }

    setSaving(true)
    setError(null)

    try {
      await certificateApi.update(namespace, name, formData)
      navigate(`/certificates/${namespace}/${name}`)
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to update certificate')
    } finally {
      setSaving(false)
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
    <div>
      <div className="mb-6">
        <button
          onClick={() => navigate(`/certificates/${namespace}/${name}`)}
          className="inline-flex items-center text-blue-600 hover:text-blue-800 mb-4"
        >
          <ArrowLeft className="h-4 w-4 mr-2" />
          Back to Certificate
        </button>
        <h1 className="text-3xl font-bold text-gray-100 mb-2">Edit Certificate</h1>
        <p className="text-gray-400">
          {formData.name} in namespace {formData.namespace}
        </p>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded mb-4">
          {error}
        </div>
      )}

      {isManagedByArgoCD() && (
        <div className="bg-yellow-50 border border-yellow-200 text-yellow-800 px-4 py-3 rounded-lg flex items-start mb-4">
          <AlertTriangle className="h-5 w-5 mr-2 mt-0.5 flex-shrink-0" />
          <div>
            <p className="font-medium">Warning: This resource is managed by ArgoCD</p>
            <p className="text-sm mt-1">
              Changes made here may be reverted by ArgoCD if not committed to Git. 
              Consider exporting the YAML and committing changes to your Git repository instead.
            </p>
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} className="bg-[#161b22] rounded-lg shadow p-6 space-y-6">
        <div>
          <label className="block text-sm font-medium text-gray-300 mb-2">
            Name *
          </label>
          <input
            type="text"
            required
            value={formData.name}
            onChange={(e) => setFormData({ ...formData, name: e.target.value })}
            className="w-full px-3 py-2 bg-[#0d1117] border border-gray-800 rounded-lg text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent"
            placeholder="my-certificate"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-300 mb-2">
            Namespace *
          </label>
          <select
            required
            value={formData.namespace}
            onChange={(e) => setFormData({ ...formData, namespace: e.target.value })}
            className="w-full px-3 py-2 bg-[#0d1117] border border-gray-800 rounded-lg text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent"
          >
            <option value="">Select namespace...</option>
            {namespaces.map((ns) => (
              <option key={ns.name} value={ns.name}>
                {ns.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-300 mb-2">
            DNS Names *
          </label>
          <div className="flex gap-2 mb-2">
            <input
              type="text"
              value={dnsNameInput}
              onChange={(e) => setDnsNameInput(e.target.value)}
              onKeyPress={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  addDNSName()
                }
              }}
              className="flex-1 px-3 py-2 border border-gray-800 rounded-lg focus:ring-blue-500 focus:border-blue-500"
              placeholder="example.com"
            />
            <button
              type="button"
              onClick={addDNSName}
              className="inline-flex items-center px-3 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700"
            >
              <Plus className="h-4 w-4 mr-1" />
              Add
            </button>
          </div>
          {formData.dnsNames.length === 0 ? (
            <p className="text-gray-500 text-sm">No DNS names added. Add at least one DNS name.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {formData.dnsNames.map((dns: string, index: number) => (
                <span
                  key={index}
                  className="inline-flex items-center px-3 py-1 rounded-full text-sm font-medium bg-blue-100 text-blue-800"
                >
                  {dns}
                  <button
                    type="button"
                    onClick={() => removeDNSName(index)}
                    className="ml-2 text-blue-600 hover:text-blue-800"
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-300 mb-2">
            Issuer Type *
          </label>
          <select
            value={formData.issuerRef.kind}
            onChange={(e) => setFormData({
              ...formData,
              issuerRef: { ...formData.issuerRef, kind: e.target.value as 'Issuer' | 'ClusterIssuer', name: '' }
            })}
            className="w-full px-3 py-2 bg-[#0d1117] border border-gray-800 rounded-lg text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent"
          >
            <option value="ClusterIssuer">ClusterIssuer</option>
            <option value="Issuer">Issuer</option>
          </select>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-300 mb-2">
            Issuer Name *
          </label>
          <select
            required
            value={formData.issuerRef.name}
            onChange={(e) => setFormData({
              ...formData,
              issuerRef: { ...formData.issuerRef, name: e.target.value }
            })}
            className="w-full px-3 py-2 bg-[#0d1117] border border-gray-800 rounded-lg text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent"
          >
            <option value="">Select Issuer...</option>
            {issuers
              .filter(issuer => issuer.kind === formData.issuerRef.kind)
              .map((issuer) => (
                <option key={issuer.name} value={issuer.name}>
                  {issuer.name} {issuer.namespace && `(${issuer.namespace})`}
                </option>
              ))}
          </select>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-300 mb-2">
            Secret Name *
          </label>
          <input
            type="text"
            required
            value={formData.secretName}
            onChange={(e) => setFormData({ ...formData, secretName: e.target.value })}
            className="w-full px-3 py-2 bg-[#0d1117] border border-gray-800 rounded-lg text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent"
            placeholder="tls-secret"
          />
          <p className="text-xs text-gray-500 mt-1">
            Name of the Secret where the certificate will be stored
          </p>
        </div>

        <div>
          <div className="flex justify-between items-center mb-4">
            <label className="block text-sm font-medium text-gray-300">
              Annotations
            </label>
            <button
              type="button"
              onClick={addAnnotation}
              className="inline-flex items-center px-3 py-1 bg-gray-600 text-white rounded-lg hover:bg-gray-700 text-sm"
            >
              <Plus className="h-4 w-4 mr-1" />
              Add Annotation
            </button>
          </div>

          {annotations.length === 0 ? (
            <p className="text-gray-500 text-sm">No annotations added. Click "Add Annotation" to add one.</p>
          ) : (
            <div className="space-y-2">
              {annotations.map((ann, index) => (
                <div key={index} className="flex gap-2">
                  <input
                    type="text"
                    value={ann.key}
                    onChange={(e) => updateAnnotation(index, e.target.value, ann.value)}
                    className="flex-1 px-3 py-2 border border-gray-800 rounded-lg focus:ring-blue-500 focus:border-blue-500"
                    placeholder="Key"
                  />
                  <input
                    type="text"
                    value={ann.value}
                    onChange={(e) => updateAnnotation(index, ann.key, e.target.value)}
                    className="flex-1 px-3 py-2 border border-gray-800 rounded-lg focus:ring-blue-500 focus:border-blue-500"
                    placeholder="Value"
                  />
                  <button
                    type="button"
                    onClick={() => removeAnnotation(index)}
                    className="text-red-600 hover:text-red-800 px-2"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div>
          <div className="flex justify-between items-center mb-4">
            <label className="block text-sm font-medium text-gray-300">
              Labels
            </label>
            <button
              type="button"
              onClick={addLabel}
              className="inline-flex items-center px-3 py-1 bg-gray-600 text-white rounded-lg hover:bg-gray-700 text-sm"
            >
              <Plus className="h-4 w-4 mr-1" />
              Add Label
            </button>
          </div>

          {labels.length === 0 ? (
            <p className="text-gray-500 text-sm">No labels added. Click "Add Label" to add one.</p>
          ) : (
            <div className="space-y-2">
              {labels.map((label, index) => (
                <div key={index} className="flex gap-2">
                  <input
                    type="text"
                    value={label.key}
                    onChange={(e) => updateLabel(index, e.target.value, label.value)}
                    className="flex-1 px-3 py-2 border border-gray-800 rounded-lg focus:ring-blue-500 focus:border-blue-500"
                    placeholder="Key"
                  />
                  <input
                    type="text"
                    value={label.value}
                    onChange={(e) => updateLabel(index, label.key, e.target.value)}
                    className="flex-1 px-3 py-2 border border-gray-800 rounded-lg focus:ring-blue-500 focus:border-blue-500"
                    placeholder="Value"
                  />
                  <button
                    type="button"
                    onClick={() => removeLabel(index)}
                    className="text-red-600 hover:text-red-800 px-2"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex justify-end space-x-4 pt-4 border-t border-gray-200">
          <button
            type="button"
            onClick={() => navigate(`/certificates/${namespace}/${name}`)}
            className="px-4 py-2 border border-gray-800 rounded-lg text-gray-300 hover:bg-gray-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </form>
    </div>
  )
}

