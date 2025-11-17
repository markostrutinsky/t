import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { ingressApi, namespaceApi, issuerApi, certificateApi, cloudflareApi, ingressControllerApi, CreateIngressRequest, CreateCertificateRequest, IngressRule, IngressPath, IngressTLS, Namespace, Issuer, CloudflareConfig, CloudflareZone, CloudflareDNSRecord, IngressControllerInstallation } from '../api/client'
import { ArrowLeft, Plus, Trash2, Globe } from 'lucide-react'

export default function CreateIngress() {
  const navigate = useNavigate()
  const [namespaces, setNamespaces] = useState<Namespace[]>([])
  const [issuers, setIssuers] = useState<Issuer[]>([])
  const [loading, setLoading] = useState(false)
  const [formData, setFormData] = useState<CreateIngressRequest>({
    name: '',
    namespace: '',
    rules: [],
    tls: [],
    annotations: {},
    labels: {},
  })
  const [annotations, setAnnotations] = useState<Array<{key: string, value: string}>>([])
  const [labels, setLabels] = useState<Array<{key: string, value: string}>>([])
  const [cloudflareConfigs, setCloudflareConfigs] = useState<CloudflareConfig[]>([])
  const [cloudflareZones, setCloudflareZones] = useState<CloudflareZone[]>([])
  const [cloudflareDnsRecords, setCloudflareDnsRecords] = useState<CloudflareDNSRecord[]>([])
  const [hostInputMode, setHostInputMode] = useState<Record<number, 'custom' | 'cloudflare'>>({})
  const [installedControllers, setInstalledControllers] = useState<IngressControllerInstallation[]>([])
  const [loadingControllers, setLoadingControllers] = useState(false)

  useEffect(() => {
    loadNamespaces()
    loadCloudflareConfigs()
    loadInstalledControllers()
  }, [])

  useEffect(() => {
    // Always load cluster issuers, and namespace issuers if namespace is selected
    loadIssuers()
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

  const loadCloudflareConfigs = async () => {
    try {
      const response = await cloudflareApi.getConfigs()
      setCloudflareConfigs(response.data.configs)
    } catch (err) {
      console.error('Failed to load Cloudflare configs:', err)
    }
  }

  const loadCloudflareZones = async (configId: string) => {
    try {
      const response = await cloudflareApi.getZones(configId)
      setCloudflareZones(response.data.zones)
    } catch (err) {
      console.error('Failed to load Cloudflare zones:', err)
      setCloudflareZones([])
    }
  }

  const loadCloudflareDnsRecords = async (configId: string, zoneId: string) => {
    try {
      const response = await cloudflareApi.getDNSRecords(zoneId, configId)
      setCloudflareDnsRecords(response.data.records)
    } catch (err) {
      console.error('Failed to load Cloudflare DNS records:', err)
      setCloudflareDnsRecords([])
    }
  }

  const loadInstalledControllers = async () => {
    setLoadingControllers(true)
    try {
      // Force refresh to get latest controllers
      const response = await ingressControllerApi.getInstalled(true)
      const controllers = response.data || []
      console.log('Loaded installed controllers:', controllers)
      console.log('Controllers count:', controllers.length)
      if (controllers.length > 0) {
        controllers.forEach((controller, index) => {
          console.log(`Controller ${index + 1}:`, {
            id: controller.id,
            name: controller.name,
            controllerId: controller.controllerId,
            namespace: controller.namespace
          })
        })
      } else {
        console.warn('No controllers found in response')
      }
      setInstalledControllers(controllers)
    } catch (err: any) {
      console.error('Failed to load installed controllers:', err)
      console.error('Error details:', err.response?.data || err.message)
      setInstalledControllers([])
    } finally {
      setLoadingControllers(false)
    }
  }

  const addTLS = () => {
    setFormData({
      ...formData,
      tls: [
        ...(formData.tls || []),
        {
          hosts: [],
          secretName: '',
        },
      ],
    })
  }

  const updateTLS = (index: number, tls: IngressTLS) => {
    const newTLS = [...(formData.tls || [])]
    newTLS[index] = tls
    setFormData({ ...formData, tls: newTLS })
  }

  const removeTLS = (index: number) => {
    const newTLS = (formData.tls || []).filter((_, i) => i !== index)
    setFormData({ ...formData, tls: newTLS })
  }

  const addTLSHost = (tlsIndex: number) => {
    const newTLS = [...(formData.tls || [])]
    newTLS[tlsIndex].hosts = [...newTLS[tlsIndex].hosts, '']
    setFormData({ ...formData, tls: newTLS })
  }

  const updateTLSHost = (tlsIndex: number, hostIndex: number, host: string) => {
    const newTLS = [...(formData.tls || [])]
    newTLS[tlsIndex].hosts[hostIndex] = host
    setFormData({ ...formData, tls: newTLS })
  }

  const removeTLSHost = (tlsIndex: number, hostIndex: number) => {
    const newTLS = [...(formData.tls || [])]
    newTLS[tlsIndex].hosts = newTLS[tlsIndex].hosts.filter((_, i) => i !== hostIndex)
    setFormData({ ...formData, tls: newTLS })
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

  const addRule = () => {
    setFormData({
      ...formData,
      rules: [
        ...formData.rules,
        {
          host: '',
          paths: [],
        },
      ],
    })
  }

  const updateRule = (index: number, rule: IngressRule) => {
    const newRules = [...formData.rules]
    newRules[index] = rule
    setFormData({ ...formData, rules: newRules })
  }

  const removeRule = (index: number) => {
    const newRules = formData.rules.filter((_, i) => i !== index)
    setFormData({ ...formData, rules: newRules })
  }

  const addPath = (ruleIndex: number) => {
    const newRules = [...formData.rules]
    newRules[ruleIndex].paths = [
      ...newRules[ruleIndex].paths,
      {
        path: '/',
        pathType: 'Prefix',
        service: '',
        port: 80,
      },
    ]
    setFormData({ ...formData, rules: newRules })
  }

  const updatePath = (ruleIndex: number, pathIndex: number, path: IngressPath) => {
    const newRules = [...formData.rules]
    newRules[ruleIndex].paths[pathIndex] = path
    setFormData({ ...formData, rules: newRules })
  }

  const removePath = (ruleIndex: number, pathIndex: number) => {
    const newRules = [...formData.rules]
    newRules[ruleIndex].paths = newRules[ruleIndex].paths.filter((_, i) => i !== pathIndex)
    setFormData({ ...formData, rules: newRules })
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    
    if (!formData.name || !formData.namespace || formData.rules.length === 0) {
      alert('Please fill in all required fields')
      return
    }

    setLoading(true)
    try {
      // First, create certificates if cert-manager is enabled
      if (formData.tls) {
        for (const tls of formData.tls) {
          if (tls.certManager?.enabled && tls.certManager.certificateName && tls.certManager.issuerRef?.name) {
            // Collect hosts from TLS config or from Ingress rules
            let dnsNames: string[] = []
            
            // First, try to use hosts from TLS config
            if (tls.hosts && tls.hosts.length > 0) {
              dnsNames = tls.hosts.filter((h: string) => h.trim() !== '')
            } else {
              // If no hosts in TLS, collect from Ingress rules
              const hostsFromRules = new Set<string>()
              for (const rule of formData.rules) {
                if (rule.host && rule.host.trim() !== '') {
                  hostsFromRules.add(rule.host.trim())
                }
              }
              dnsNames = Array.from(hostsFromRules)
            }
            
            // Validate that we have at least one host
            if (dnsNames.length === 0) {
              throw new Error('At least one host must be specified for the certificate. Please add hosts in the TLS section or in the Ingress rules.')
            }
            
            const certRequest: CreateCertificateRequest = {
              name: tls.certManager.certificateName,
              namespace: formData.namespace,
              dnsNames: dnsNames,
              issuerRef: tls.certManager.issuerRef,
              secretName: tls.certManager.certificateName,
              // Use ingressClassName from Ingress if available
              ingressClassName: formData.ingressClassName || undefined,
            }
            try {
              await certificateApi.create(certRequest)
            } catch (err: any) {
              // If certificate already exists, that's okay
              if (err.response?.status !== 409) {
                throw err
              }
            }
            // Set secretName to match certificate name
            tls.secretName = tls.certManager.certificateName
            
            // Also update TLS hosts if they were empty (so Ingress has correct TLS config)
            if (!tls.hosts || tls.hosts.length === 0) {
              tls.hosts = dnsNames
            }
          }
        }
      }

      // Create annotations for cert-manager if needed
      const finalData = { ...formData }
      if (finalData.tls) {
        finalData.tls = finalData.tls.map((tls: IngressTLS) => {
          if (tls.certManager?.enabled) {
            // Add cert-manager annotation if using ClusterIssuer
            if (tls.certManager.issuerRef?.kind === 'ClusterIssuer') {
              if (!finalData.annotations) {
                finalData.annotations = {}
              }
              if (finalData.annotations) {
                finalData.annotations['cert-manager.io/cluster-issuer'] = tls.certManager.issuerRef.name
              }
            }
            // Remove certManager from the TLS object before sending
            const { certManager, ...tlsWithoutCertManager } = tls
            return tlsWithoutCertManager
          }
          return tls
        })
      }

      const response = await ingressApi.create(finalData)
      navigate(`/ingress/${response.data.namespace}/${response.data.name}`)
    } catch (err: any) {
      alert(err.response?.data?.error || 'Failed to create ingress')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div>
      <div className="mb-6">
        <button
          onClick={() => navigate('/')}
          className="flex items-center gap-2 text-gray-400 hover:text-gray-200 transition-colors mb-6"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Ingresses
        </button>
        <h1 className="text-3xl font-bold text-gray-100 mb-2">Create Ingress</h1>
        <p className="text-gray-400">Create a new Kubernetes Ingress resource</p>
      </div>

      <form onSubmit={handleSubmit} className="bg-[#161b22] border border-gray-800 rounded-lg p-6 space-y-6">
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
            placeholder="my-ingress"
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
            <option value="">Select namespace</option>
            {namespaces.map((ns) => (
              <option key={ns.name} value={ns.name}>
                {ns.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-300 mb-2">
            Ingress Controller (optional)
          </label>
          <select
            value={formData.ingressClassName || ''}
            onChange={(e) => setFormData({ ...formData, ingressClassName: e.target.value || undefined })}
            disabled={loadingControllers}
            className="w-full px-3 py-2 bg-[#0d1117] border border-gray-800 rounded-lg text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <option value="">{loadingControllers ? 'Loading controllers...' : 'Auto-detect (default)'}</option>
            {loadingControllers ? (
              <option value="" disabled>Loading...</option>
            ) : installedControllers && installedControllers.length > 0 ? (
              installedControllers.map((controller) => {
                // Map controller ID to ingress class name
                // Standard ingress class names: nginx -> "nginx", haproxy -> "haproxy"
                let className = controller.controllerId || ''
                const nameLower = controller.name.toLowerCase()
                
                // If controllerId is missing, try to determine from name
                if (!className) {
                  if (nameLower.includes('haproxy')) {
                    className = 'haproxy'
                  } else if (nameLower.includes('nginx')) {
                    className = 'nginx'
                  } else if (nameLower.includes('traefik')) {
                    className = 'traefik'
                  } else if (nameLower.includes('contour')) {
                    className = 'contour'
                  } else if (nameLower.includes('kong')) {
                    className = 'kong'
                  } else {
                    // Use name as fallback if we can't determine
                    className = nameLower.replace(/\s+/g, '-')
                  }
                } else {
                  // Use controllerId directly as it should match ingressClassName
                  className = controller.controllerId
                }
                
                const displayName = controller.controllerId 
                  ? `${controller.name} (${controller.controllerId})`
                  : controller.name
                
                // Only render if we have a valid className
                if (!className) {
                  console.warn('Controller without className:', controller)
                  return null
                }
                
                return (
                  <option key={controller.id} value={className}>
                    {displayName}
                  </option>
                )
              }).filter(Boolean)
            ) : (
              <option value="" disabled>No controllers installed</option>
            )}
          </select>
          <p className="text-gray-400 text-xs mt-1">
            Select which ingress controller should handle this ingress. Leave empty for auto-detection.
          </p>
        </div>

        <div>
          <div className="flex justify-between items-center mb-4">
            <label className="block text-sm font-medium text-gray-300">
              Rules *
            </label>
            <button
              type="button"
              onClick={addRule}
              className="inline-flex items-center px-3 py-1 bg-blue-600 text-white rounded-lg hover:bg-blue-700 text-sm"
            >
              <Plus className="h-4 w-4 mr-1" />
              Add Rule
            </button>
          </div>

          {formData.rules.length === 0 ? (
            <p className="text-gray-400 text-sm">No rules added. Click "Add Rule" to add one.</p>
          ) : (
            <div className="space-y-4">
              {formData.rules.map((rule: IngressRule, ruleIndex: number) => (
                <div key={ruleIndex} className="bg-[#0d1117] border border-gray-800 rounded-lg p-4">
                  <div className="flex justify-between items-start mb-4">
                    <h3 className="text-lg font-semibold text-gray-100">Rule {ruleIndex + 1}</h3>
                    <button
                      type="button"
                      onClick={() => removeRule(ruleIndex)}
                      className="text-red-400 hover:text-red-300 transition-colors"
                    >
                      <Trash2 className="h-5 w-5" />
                    </button>
                  </div>

                  <div className="mb-4">
                    <label className="block text-sm font-medium text-gray-300 mb-2">
                      Host (optional)
                    </label>
                    <div className="flex gap-2 mb-2">
                      <button
                        type="button"
                        onClick={() => {
                          setHostInputMode({ ...hostInputMode, [ruleIndex]: 'custom' })
                          updateRule(ruleIndex, { ...rule, host: '' })
                        }}
                        className={`px-3 py-1 text-sm rounded-lg transition-colors ${
                          hostInputMode[ruleIndex] !== 'cloudflare'
                            ? 'bg-blue-600 text-white'
                            : 'bg-gray-800 text-gray-300 hover:bg-gray-700'
                        }`}
                      >
                        Custom
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setHostInputMode({ ...hostInputMode, [ruleIndex]: 'cloudflare' })
                          updateRule(ruleIndex, { ...rule, host: '' })
                        }}
                        className={`px-3 py-1 text-sm rounded-lg transition-colors flex items-center gap-1 ${
                          hostInputMode[ruleIndex] === 'cloudflare'
                            ? 'bg-blue-600 text-white'
                            : 'bg-gray-800 text-gray-300 hover:bg-gray-700'
                        }`}
                        disabled={cloudflareConfigs.length === 0}
                      >
                        <Globe className="w-4 h-4" />
                        Cloudflare
                      </button>
                    </div>
                    {hostInputMode[ruleIndex] === 'cloudflare' ? (
                      <CloudflareHostSelector
                        ruleIndex={ruleIndex}
                        rule={rule}
                        updateRule={updateRule}
                        cloudflareConfigs={cloudflareConfigs}
                        loadCloudflareZones={loadCloudflareZones}
                        loadCloudflareDnsRecords={loadCloudflareDnsRecords}
                        cloudflareZones={cloudflareZones}
                        cloudflareDnsRecords={cloudflareDnsRecords}
                      />
                    ) : (
                      <input
                        type="text"
                        value={rule.host}
                        onChange={(e) =>
                          updateRule(ruleIndex, { ...rule, host: e.target.value })
                        }
                        className="w-full px-3 py-2 bg-[#0d1117] border border-gray-800 rounded-lg text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent"
                        placeholder="example.com"
                      />
                    )}
                  </div>

                  <div>
                    <div className="flex justify-between items-center mb-2">
                      <label className="block text-sm font-medium text-gray-300">
                        Paths
                      </label>
                      <button
                        type="button"
                        onClick={() => addPath(ruleIndex)}
                        className="inline-flex items-center px-2 py-1 bg-gray-800 text-gray-300 rounded-lg hover:bg-gray-200 text-sm"
                      >
                        <Plus className="h-3 w-3 mr-1" />
                        Add Path
                      </button>
                    </div>

                    {rule.paths.length === 0 ? (
                      <p className="text-gray-400 text-sm mb-2">No paths added. Click "Add Path" to add one.</p>
                    ) : (
                      <div className="space-y-2">
                        {rule.paths.map((path: IngressPath, pathIndex: number) => (
                          <div key={pathIndex} className="bg-[#161b22] border border-gray-800 rounded-lg p-3">
                            <div className="grid grid-cols-2 gap-4 mb-2">
                              <div>
                                <label className="block text-xs font-medium text-gray-300 mb-1">
                                  Path
                                </label>
                                <input
                                  type="text"
                                  required
                                  value={path.path}
                                  onChange={(e) =>
                                    updatePath(ruleIndex, pathIndex, { ...path, path: e.target.value })
                                  }
                                  className="w-full px-2 py-1 text-sm bg-[#0d1117] border border-gray-800 rounded-lg text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent"
                                  placeholder="/"
                                />
                              </div>
                              <div>
                                <label className="block text-xs font-medium text-gray-300 mb-1">
                                  Path Type
                                </label>
                                <select
                                  required
                                  value={path.pathType}
                                  onChange={(e) =>
                                    updatePath(ruleIndex, pathIndex, { ...path, pathType: e.target.value })
                                  }
                                  className="w-full px-2 py-1 text-sm bg-[#0d1117] border border-gray-800 rounded-lg text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent"
                                >
                                  <option value="Prefix">Prefix</option>
                                  <option value="Exact">Exact</option>
                                  <option value="ImplementationSpecific">ImplementationSpecific</option>
                                </select>
                              </div>
                              <div>
                                <label className="block text-xs font-medium text-gray-300 mb-1">
                                  Service Name
                                </label>
                                <input
                                  type="text"
                                  required
                                  value={path.service}
                                  onChange={(e) =>
                                    updatePath(ruleIndex, pathIndex, { ...path, service: e.target.value })
                                  }
                                  className="w-full px-2 py-1 text-sm bg-[#0d1117] border border-gray-800 rounded-lg text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent"
                                  placeholder="my-service"
                                />
                              </div>
                              <div>
                                <label className="block text-xs font-medium text-gray-300 mb-1">
                                  Port
                                </label>
                                <input
                                  type="number"
                                  required
                                  value={path.port}
                                  onChange={(e) =>
                                    updatePath(ruleIndex, pathIndex, { ...path, port: parseInt(e.target.value) })
                                  }
                                  className="w-full px-2 py-1 text-sm bg-[#0d1117] border border-gray-800 rounded-lg text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent"
                                  min="1"
                                  max="65535"
                                />
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => removePath(ruleIndex, pathIndex)}
                              className="text-red-600 hover:text-red-800 text-xs"
                            >
                              Remove Path
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div>
          <div className="flex justify-between items-center mb-4">
            <label className="block text-sm font-medium text-gray-300">
              TLS (SSL/TLS Configuration)
            </label>
            <button
              type="button"
              onClick={addTLS}
              className="inline-flex items-center px-3 py-1 bg-blue-600 text-white rounded-lg hover:bg-blue-700 text-sm"
            >
              <Plus className="h-4 w-4 mr-1" />
              Add TLS
            </button>
          </div>

          {formData.tls && formData.tls.length > 0 ? (
            <div className="space-y-4">
              {formData.tls.map((tls, tlsIndex) => (
                <div key={tlsIndex} className="bg-[#0d1117] border border-gray-800 rounded-lg p-4">
                  <div className="flex justify-between items-start mb-4">
                    <h3 className="text-lg font-semibold text-gray-100">TLS {tlsIndex + 1}</h3>
                    <button
                      type="button"
                      onClick={() => removeTLS(tlsIndex)}
                      className="text-red-400 hover:text-red-300 transition-colors"
                    >
                      <Trash2 className="h-5 w-5" />
                    </button>
                  </div>

                  <div className="mb-4">
                    <div className="flex justify-between items-center mb-2">
                      <label className="block text-sm font-medium text-gray-300">
                        Hosts
                      </label>
                      <button
                        type="button"
                        onClick={() => addTLSHost(tlsIndex)}
                        className="inline-flex items-center px-2 py-1 bg-gray-800 text-gray-300 rounded-lg hover:bg-gray-200 text-sm"
                      >
                        <Plus className="h-3 w-3 mr-1" />
                        Add Host
                      </button>
                    </div>
                    {tls.hosts.length === 0 ? (
                      <p className="text-gray-400 text-sm mb-2">No hosts added. Click "Add Host" to add one.</p>
                    ) : (
                      <div className="space-y-2">
                            {tls.hosts.map((host: string, hostIndex: number) => (
                          <div key={hostIndex} className="flex gap-2">
                            <input
                              type="text"
                              required
                              value={host}
                              onChange={(e) => updateTLSHost(tlsIndex, hostIndex, e.target.value)}
                              className="flex-1 px-3 py-2 bg-[#0d1117] border border-gray-800 rounded-lg text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent"
                              placeholder="example.com"
                            />
                            <button
                              type="button"
                              onClick={() => removeTLSHost(tlsIndex, hostIndex)}
                              className="text-red-400 hover:text-red-300 px-2 transition-colors"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-300 mb-2">
                      TLS Certificate Source
                    </label>
                    <div className="space-y-3">
                      <div className="flex items-center">
                        <input
                          type="radio"
                          id={`tls-manual-${tlsIndex}`}
                          name={`tls-source-${tlsIndex}`}
                          checked={!tls.certManager?.enabled}
                          onChange={() => updateTLS(tlsIndex, {
                            ...tls,
                            certManager: { enabled: false }
                          })}
                          className="h-4 w-4 text-blue-600 focus:ring-blue-500 border-gray-800"
                        />
                        <label htmlFor={`tls-manual-${tlsIndex}`} className="ml-2 text-sm text-gray-300">
                          Use existing Secret
                        </label>
                      </div>
                      <div className="flex items-center">
                        <input
                          type="radio"
                          id={`tls-certmanager-${tlsIndex}`}
                          name={`tls-source-${tlsIndex}`}
                          checked={tls.certManager?.enabled || false}
                          onChange={() => updateTLS(tlsIndex, {
                            ...tls,
                            certManager: {
                              enabled: true,
                              certificateName: tls.certManager?.certificateName || `${formData.name}-tls`,
                              issuerRef: tls.certManager?.issuerRef || { name: '', kind: 'ClusterIssuer' }
                            }
                          })}
                          className="h-4 w-4 text-blue-600 focus:ring-blue-500 border-gray-800"
                        />
                        <label htmlFor={`tls-certmanager-${tlsIndex}`} className="ml-2 text-sm text-gray-300">
                          Generate via cert-manager
                        </label>
                      </div>
                    </div>

                    {!tls.certManager?.enabled ? (
                      <div className="mt-3">
                        <label className="block text-sm font-medium text-gray-300 mb-2">
                          Secret Name *
                        </label>
                        <input
                          type="text"
                          required
                          value={tls.secretName}
                          onChange={(e) => updateTLS(tlsIndex, { ...tls, secretName: e.target.value })}
                          className="w-full px-3 py-2 bg-[#0d1117] border border-gray-800 rounded-lg text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent"
                          placeholder="tls-secret"
                        />
                        <p className="text-xs text-gray-400 mt-1">
                          Name of the existing Secret containing TLS certificate
                        </p>
                      </div>
                    ) : (
                      <div className="mt-3 space-y-3">
                        <div>
                          <label className="block text-sm font-medium text-gray-300 mb-2">
                            Certificate Name *
                          </label>
                          <input
                            type="text"
                            required
                            value={tls.certManager?.certificateName || ''}
                            onChange={(e) => updateTLS(tlsIndex, {
                              ...tls,
                              certManager: {
                                ...tls.certManager,
                                enabled: true,
                                certificateName: e.target.value,
                                issuerRef: tls.certManager?.issuerRef || { name: '', kind: 'ClusterIssuer' }
                              },
                              secretName: e.target.value || ''
                            })}
                            className="w-full px-3 py-2 bg-[#0d1117] border border-gray-800 rounded-lg text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent"
                            placeholder="my-certificate"
                          />
                          <p className="text-xs text-gray-400 mt-1">
                            Name for the Certificate resource (Secret will be created with the same name)
                          </p>
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-gray-300 mb-2">
                            Issuer Type
                          </label>
                          <select
                            value={tls.certManager?.issuerRef?.kind || 'ClusterIssuer'}
                            onChange={(e) => updateTLS(tlsIndex, {
                              ...tls,
                              certManager: {
                                ...tls.certManager,
                                enabled: true,
                                certificateName: tls.certManager?.certificateName,
                                issuerRef: {
                                  ...tls.certManager?.issuerRef,
                                  kind: e.target.value as 'Issuer' | 'ClusterIssuer',
                                  name: tls.certManager?.issuerRef?.name || ''
                                }
                              }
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
                            value={tls.certManager?.issuerRef?.name || ''}
                            onChange={(e) => updateTLS(tlsIndex, {
                              ...tls,
                              certManager: {
                                ...tls.certManager,
                                enabled: true,
                                certificateName: tls.certManager?.certificateName,
                                issuerRef: {
                                  ...tls.certManager?.issuerRef,
                                  name: e.target.value,
                                  kind: tls.certManager?.issuerRef?.kind || 'ClusterIssuer'
                                }
                              }
                            })}
                            className="w-full px-3 py-2 bg-[#0d1117] border border-gray-800 rounded-lg text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent"
                            required
                          >
                            <option value="">Select Issuer...</option>
                            {issuers
                              .filter(issuer => issuer.kind === (tls.certManager?.issuerRef?.kind || 'ClusterIssuer'))
                              .map((issuer) => (
                                <option key={issuer.name} value={issuer.name}>
                                  {issuer.name} {issuer.namespace && `(${issuer.namespace})`}
                                </option>
                              ))}
                          </select>
                          <p className="text-xs text-gray-400 mt-1">
                            Select the Issuer or ClusterIssuer to use for certificate generation
                          </p>
                        </div>
                        <input
                          type="hidden"
                          value={tls.certManager?.certificateName || ''}
                          onChange={(e) => {
                            // Secret name will be set to certificate name
                            const certName = e.target.value
                            updateTLS(tlsIndex, {
                              ...tls,
                              secretName: certName
                            })
                          }}
                        />
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-gray-400 text-sm">No TLS configuration added. Click "Add TLS" to add one.</p>
          )}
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
            <p className="text-gray-400 text-sm">No annotations added. Click "Add Annotation" to add one.</p>
          ) : (
            <div className="space-y-2">
              {annotations.map((ann, index) => (
                <div key={index} className="flex gap-2">
                  <input
                    type="text"
                    value={ann.key}
                    onChange={(e) => updateAnnotation(index, e.target.value, ann.value)}
                    className="flex-1 px-3 py-2 bg-[#0d1117] border border-gray-800 rounded-lg text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent"
                    placeholder="Key (e.g., cert-manager.io/cluster-issuer)"
                  />
                  <input
                    type="text"
                    value={ann.value}
                    onChange={(e) => updateAnnotation(index, ann.key, e.target.value)}
                    className="flex-1 px-3 py-2 bg-[#0d1117] border border-gray-800 rounded-lg text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent"
                    placeholder="Value"
                  />
                  <button
                    type="button"
                    onClick={() => removeAnnotation(index)}
                    className="text-red-400 hover:text-red-300 px-2 transition-colors"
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
            <p className="text-gray-400 text-sm">No labels added. Click "Add Label" to add one.</p>
          ) : (
            <div className="space-y-2">
              {labels.map((label, index) => (
                <div key={index} className="flex gap-2">
                  <input
                    type="text"
                    value={label.key}
                    onChange={(e) => updateLabel(index, e.target.value, label.value)}
                    className="flex-1 px-3 py-2 bg-[#0d1117] border border-gray-800 rounded-lg text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent"
                    placeholder="Key"
                  />
                  <input
                    type="text"
                    value={label.value}
                    onChange={(e) => updateLabel(index, label.key, e.target.value)}
                    className="flex-1 px-3 py-2 bg-[#0d1117] border border-gray-800 rounded-lg text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent"
                    placeholder="Value"
                  />
                  <button
                    type="button"
                    onClick={() => removeLabel(index)}
                    className="text-red-400 hover:text-red-300 px-2 transition-colors"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex justify-end space-x-4 pt-4 border-t border-gray-800">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="px-4 py-2 border border-gray-800 rounded-lg text-gray-300 hover:bg-[#0d1117]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={loading}
            className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50"
          >
            {loading ? 'Creating...' : 'Create Ingress'}
          </button>
        </div>
      </form>
    </div>
  )
}

// Cloudflare Host Selector Component
function CloudflareHostSelector({
  ruleIndex,
  rule,
  updateRule,
  cloudflareConfigs,
  loadCloudflareZones,
  loadCloudflareDnsRecords,
  cloudflareZones,
  cloudflareDnsRecords,
}: {
  ruleIndex: number
  rule: IngressRule
  updateRule: (index: number, rule: IngressRule) => void
  cloudflareConfigs: CloudflareConfig[]
  loadCloudflareZones: (configId: string) => Promise<void>
  loadCloudflareDnsRecords: (configId: string, zoneId: string) => Promise<void>
  cloudflareZones: CloudflareZone[]
  cloudflareDnsRecords: CloudflareDNSRecord[]
}) {
  const [selectedConfigId, setSelectedConfigId] = useState<string>('')
  const [selectedZoneId, setSelectedZoneId] = useState<string>('')
  const [selectedDnsRecordId, setSelectedDnsRecordId] = useState<string>('')

  useEffect(() => {
    if (selectedConfigId) {
      loadCloudflareZones(selectedConfigId)
      setSelectedZoneId('')
      setSelectedDnsRecordId('')
      updateRule(ruleIndex, { ...rule, host: '' })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedConfigId])

  useEffect(() => {
    if (selectedConfigId && selectedZoneId) {
      loadCloudflareDnsRecords(selectedConfigId, selectedZoneId)
      setSelectedDnsRecordId('')
      updateRule(ruleIndex, { ...rule, host: '' })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedConfigId, selectedZoneId])

  useEffect(() => {
    if (selectedDnsRecordId) {
      const record = cloudflareDnsRecords.find(r => r.id === selectedDnsRecordId)
      if (record) {
        // Remove trailing dot if present
        const hostname = record.name.endsWith('.') ? record.name.slice(0, -1) : record.name
        updateRule(ruleIndex, { ...rule, host: hostname })
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedDnsRecordId, cloudflareDnsRecords])

  // Filter DNS records to show only A, AAAA, and CNAME records
  const filteredDnsRecords = cloudflareDnsRecords.filter(r => 
    ['A', 'AAAA', 'CNAME'].includes(r.type.toUpperCase())
  )

  return (
    <div className="space-y-3">
      <select
        value={selectedConfigId}
        onChange={(e) => setSelectedConfigId(e.target.value)}
        className="w-full px-3 py-2 bg-[#0d1117] border border-gray-800 rounded-lg text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent"
      >
        <option value="">Select Cloudflare Configuration</option>
        {cloudflareConfigs.map((config) => (
          <option key={config.id} value={config.id}>
            {config.name} {config.enabled ? '(Enabled)' : '(Disabled)'}
          </option>
        ))}
      </select>

      {selectedConfigId && (
        <select
          value={selectedZoneId}
          onChange={(e) => setSelectedZoneId(e.target.value)}
          className="w-full px-3 py-2 bg-[#0d1117] border border-gray-800 rounded-lg text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent"
        >
          <option value="">Select Zone</option>
          {cloudflareZones.map((zone) => (
            <option key={zone.id} value={zone.id}>
              {zone.name}
            </option>
          ))}
        </select>
      )}

      {selectedConfigId && selectedZoneId && (
        <select
          value={selectedDnsRecordId}
          onChange={(e) => setSelectedDnsRecordId(e.target.value)}
          className="w-full px-3 py-2 bg-[#0d1117] border border-gray-800 rounded-lg text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent"
        >
          <option value="">Select DNS Record</option>
          {filteredDnsRecords.map((record) => (
            <option key={record.id} value={record.id}>
              {record.name} ({record.type}) - {record.content}
            </option>
          ))}
        </select>
      )}

      {selectedConfigId && selectedZoneId && filteredDnsRecords.length === 0 && (
        <p className="text-sm text-gray-400">No A, AAAA, or CNAME records found in this zone.</p>
      )}
    </div>
  )
}

