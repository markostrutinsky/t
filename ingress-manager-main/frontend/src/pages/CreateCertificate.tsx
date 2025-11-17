import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { certificateApi, namespaceApi, issuerApi, CreateCertificateRequest, Namespace, Issuer } from '../api/client'
import { ArrowLeft, Plus } from 'lucide-react'

export default function CreateCertificate() {
  const navigate = useNavigate()
  const [namespaces, setNamespaces] = useState<Namespace[]>([])
  const [issuers, setIssuers] = useState<Issuer[]>([])
  const [loading, setLoading] = useState(false)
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

  useEffect(() => {
    loadNamespaces()
  }, [])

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
        newAnnotations.filter(a => a.key).map(a => [a.key, a.value])
      ),
    })
  }

  const removeAnnotation = (index: number) => {
    const newAnnotations = annotations.filter((_, i) => i !== index)
    setAnnotations(newAnnotations)
    setFormData({
      ...formData,
      annotations: Object.fromEntries(
        newAnnotations.filter(a => a.key).map(a => [a.key, a.value])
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
        newLabels.filter(l => l.key).map(l => [l.key, l.value])
      ),
    })
  }

  const removeLabel = (index: number) => {
    const newLabels = labels.filter((_, i) => i !== index)
    setLabels(newLabels)
    setFormData({
      ...formData,
      labels: Object.fromEntries(
        newLabels.filter(l => l.key).map(l => [l.key, l.value])
      ),
    })
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    
    if (!formData.name || !formData.namespace || formData.dnsNames.length === 0 || !formData.issuerRef.name || !formData.secretName) {
      alert('Please fill in all required fields')
      return
    }

    setLoading(true)
    try {
      const response = await certificateApi.create(formData)
      navigate(`/certificates/${response.data.namespace}/${response.data.name}`)
    } catch (err: any) {
      alert(err.response?.data?.error || 'Failed to create certificate')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div>
      <div className="mb-6">
        <button
          onClick={() => navigate('/certificates')}
          className="inline-flex items-center text-blue-600 hover:text-blue-800 mb-4"
        >
          <ArrowLeft className="h-4 w-4 mr-2" />
          Back to Certificates
        </button>
        <h1 className="text-3xl font-bold text-gray-100 mb-2">Create Certificate</h1>
        <p className="text-gray-400">Create a new cert-manager Certificate resource</p>
      </div>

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
          <p className="text-xs text-gray-500 mt-1">
            {formData.issuerRef.kind === 'ClusterIssuer' && formData.issuerRef.name.toLowerCase().includes('letsencrypt') && (
              <span className="text-blue-400">💡 This looks like a Let's Encrypt issuer. Certificates will be automatically renewed by cert-manager.</span>
            )}
            {formData.issuerRef.kind === 'ClusterIssuer' && formData.issuerRef.name.toLowerCase().includes('prod') && (
              <span className="text-green-400">✓ Production Let's Encrypt issuer selected.</span>
            )}
            {formData.issuerRef.kind === 'ClusterIssuer' && formData.issuerRef.name.toLowerCase().includes('staging') && (
              <span className="text-yellow-400">⚠ Staging Let's Encrypt issuer selected (for testing only).</span>
            )}
          </p>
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
            Name of the Secret where the certificate will be stored. cert-manager will automatically create this secret with the certificate and private key.
          </p>
        </div>

        <div className="bg-blue-600/10 border border-blue-600/30 rounded-lg p-4">
          <h3 className="text-sm font-semibold text-blue-400 mb-2">ℹ️ About Let's Encrypt Certificates</h3>
          <ul className="text-xs text-gray-400 space-y-1 list-disc list-inside">
            <li>Let's Encrypt certificates are valid for 90 days</li>
            <li>cert-manager automatically renews certificates 30 days before expiration</li>
            <li>You can manually trigger renewal using the "Renew Certificate" button</li>
            <li>Make sure your DNS names are correctly configured and accessible</li>
            <li>Production issuers have rate limits (50 certificates per registered domain per week)</li>
          </ul>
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
                    ×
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
                    ×
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex justify-end space-x-4 pt-4 border-t border-gray-200">
          <button
            type="button"
            onClick={() => navigate('/certificates')}
            className="px-4 py-2 border border-gray-800 rounded-lg text-gray-300 hover:bg-gray-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={loading}
            className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50"
          >
            {loading ? 'Creating...' : 'Create Certificate'}
          </button>
        </div>
      </form>
    </div>
  )
}

