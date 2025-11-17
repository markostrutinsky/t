import axios from 'axios'
import { cache, CacheKeys } from '../utils/cache'

// Use relative URL - proxied through nginx
// Nginx will proxy /api requests to backend service using Kubernetes DNS
const API_BASE_URL = import.meta.env.VITE_API_URL || '/api/v1'

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
})

// Add auth token and cluster ID to requests
apiClient.interceptors.request.use((config) => {
  const token = localStorage.getItem('auth-token')
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  // Add cluster ID if selected
  const clusterId = localStorage.getItem('selected-cluster-id')
  if (clusterId) {
    config.headers['X-Cluster-ID'] = clusterId
  }
  // Log request for debugging
  if (config.url?.includes('/dns/')) {
    console.log('API Request:', config.method?.toUpperCase(), config.url, config.data)
  }
  return config
})

// Handle 401 unauthorized - redirect to login
apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401 && !error.config.url?.includes('/auth/login')) {
      localStorage.removeItem('auth-token')
      localStorage.removeItem('auth-expires')
      // Only redirect if not already on login page
      if (!window.location.pathname.includes('/login')) {
        window.location.href = '/login'
      }
    }
    return Promise.reject(error)
  }
)

// Cache TTL in milliseconds
// Shorter TTL for dynamic data like status, longer for static data
const CACHE_TTL = 30000 // 30 seconds for lists
const STATUS_CACHE_TTL = 60000 // 60 seconds for status (more stable)

export interface IngressResource {
  name: string
  namespace: string
  hosts: string[]
  paths: IngressPath[]
  rules: IngressRule[]
  tls?: IngressTLS[]
  annotations: Record<string, string>
  labels: Record<string, string>
  createdAt: string
  ingressClassName?: string
  status?: IngressStatus
}

export interface IngressStatus {
  loadBalancerIP?: string
  ingressIPs?: string[]
  events?: IngressEvent[]
  lastEventTime?: string
  dnsStatus?: Record<string, DNSStatus>
}

export interface IngressEvent {
  type: string
  reason: string
  message: string
  firstSeen: string
  lastSeen: string
  count: number
}

export interface DNSStatus {
  resolved: boolean
  ips?: string[]
  error?: string
  resolvedAt?: string
}

export interface IngressControllerHelmSpec {
  repository: string
  chart: string
  version: string
  values?: Record<string, unknown>
  notes?: Record<string, string>
}

export interface IngressControllerManifestSpec {
  url: string
  version?: string
}

export interface IngressControllerCatalogItem {
  id: string
  name: string
  description: string
  provider: string
  category: string
  homepage: string
  documentationUrl: string
  defaultNamespace: string
  supportsProtocols?: string[]
  tags?: string[]
  helm?: IngressControllerHelmSpec
  manifests?: IngressControllerManifestSpec[]
  requires?: string[]
  notes?: string[]
}

export interface IngressControllerInstallation {
  id: string
  name: string
  namespace: string
  controllerId: string
  version?: string
  replicas: number
  ready: number
  status: string
  labels?: Record<string, string>
  conditions?: string[]
  notes?: string[]
}

export interface InstallIngressControllerRequest {
  controllerId: string
  namespace?: string
  values?: Record<string, unknown>
  options?: Record<string, string>
}

export interface UninstallIngressControllerRequest {
  controllerId: string
  namespace?: string
  purge?: boolean
}

export interface InstallIngressControllerResponse {
  message: string
  controllerId: string
  installed?: IngressControllerInstallation[]
}

export interface UninstallIngressControllerResponse {
  message: string
  controllerId: string
  installed?: IngressControllerInstallation[]
}

export interface IngressTLS {
  hosts: string[]
  secretName: string
  certManager?: {
    enabled: boolean
    certificateName?: string
    issuerRef?: CertificateIssuerRef
  }
}

export interface IngressPath {
  path: string
  pathType: string
  service: string
  port: number
}

export interface IngressRule {
  host: string
  paths: IngressPath[]
}

export interface Namespace {
  name: string
  status: string
}

export const ingressApi = {
  getAll: async (namespace?: string, options?: { force?: boolean }) => {
    const force = options?.force || false
    const cacheKey = CacheKeys.ingresses(namespace)
    
    // Only use frontend cache if not forcing refresh
    if (!force) {
      const cached = cache.get<IngressResource[]>(cacheKey)
      if (cached) {
        return { data: cached }
      }
    }

    const params: any = {}
    if (namespace) {
      params.namespace = namespace
    }
    if (force) {
      params.force = 'true'
    }
    
    const response = await apiClient.get<IngressResource[]>('/ingresses', { params })
    
    // Update frontend cache
    cache.set(cacheKey, response.data, CACHE_TTL)
    return response
  },
  get: async (namespace: string, name: string, force = false) => {
    const cacheKey = CacheKeys.ingress(namespace, name)
    
    // Only use frontend cache if not forcing refresh
    if (!force) {
      const cached = cache.get<IngressResource>(cacheKey)
      if (cached) {
        return { data: cached }
      }
    }

    const params: any = {}
    if (force) {
      params.force = 'true'
    }
    
    const response = await apiClient.get<IngressResource>(`/ingresses/${namespace}/${name}`, { params })
    
    // Update frontend cache
    cache.set(cacheKey, response.data, CACHE_TTL)
    return response
  },
  getYAML: async (namespace: string, name: string) => {
    const response = await apiClient.get(`/ingresses/${namespace}/${name}/yaml`, {
      responseType: 'blob',
    })
    return response
  },
  create: async (data: CreateIngressRequest) => {
    const response = await apiClient.post<IngressResource>('/ingresses', data)
    // Invalidate caches
    cache.invalidatePattern('^ingresses:')
    return response
  },
  update: async (namespace: string, name: string, data: CreateIngressRequest) => {
    const response = await apiClient.put<IngressResource>(`/ingresses/${namespace}/${name}`, data)
    // Invalidate caches
    cache.invalidate(CacheKeys.ingress(namespace, name))
    cache.invalidatePattern('^ingresses:')
    return response
  },
  delete: async (namespace: string, name: string) => {
    const response = await apiClient.delete(`/ingresses/${namespace}/${name}`)
    // Invalidate caches
    cache.invalidate(CacheKeys.ingress(namespace, name))
    cache.invalidatePattern('^ingresses:')
    return response
  },
  getLogs: async (namespace: string, name: string) => {
    const response = await apiClient.get<{logs: string[]}>(`/ingresses/${namespace}/${name}/logs`)
    return response
  },
  getDomainLogs: async (domain: string) => {
    const response = await apiClient.get<{logs: string[]}>(`/ingresses/logs/${encodeURIComponent(domain)}`)
    return response
  },
  getStatus: async (namespace: string, name: string) => {
    const cacheKey = CacheKeys.ingressStatus(namespace, name)
    const cached = cache.get<IngressStatus>(cacheKey)
    if (cached) {
      return { data: cached }
    }

    const response = await apiClient.get<IngressStatus>(`/ingresses/${namespace}/${name}/status`)
    cache.set(cacheKey, response.data, STATUS_CACHE_TTL)
    return response
  },
  checkDNS: async (namespace: string, name: string) => {
    const response = await apiClient.post<{ingress: string, hosts: string[], dns: Record<string, DNSStatus>}>(`/ingresses/${namespace}/${name}/dns-check`)
    return response
  },
  migrate: async (namespace: string, name: string, data: MigrateIngressRequest) => {
    const response = await apiClient.post<{message: string, ingress: IngressResource}>(`/ingresses/${namespace}/${name}/migrate`, data)
    // Invalidate caches
    cache.invalidate(CacheKeys.ingress(namespace, name))
    cache.invalidatePattern('^ingresses:')
    return response
  },
}

export const namespaceApi = {
  getAll: async () => {
    const cacheKey = CacheKeys.namespaces
    const cached = cache.get<Namespace[]>(cacheKey)
    if (cached) {
      return { data: cached }
    }

    const response = await apiClient.get<Namespace[]>('/namespaces')
    cache.set(cacheKey, response.data, CACHE_TTL)
    return response
  },
}

export const certificateApi = {
  getAll: async (namespace?: string) => {
    const cacheKey = CacheKeys.certificates(namespace)
    const cached = cache.get<CertificateResource[]>(cacheKey)
    if (cached) {
      return { data: cached }
    }

    const params = namespace ? { namespace } : {}
    const response = await apiClient.get<CertificateResource[]>('/certificates', { params })
    cache.set(cacheKey, response.data, CACHE_TTL)
    return response
  },
  get: async (namespace: string, name: string) => {
    const cacheKey = CacheKeys.certificate(namespace, name)
    const cached = cache.get<CertificateResource>(cacheKey)
    if (cached) {
      return { data: cached }
    }

    const response = await apiClient.get<CertificateResource>(`/certificates/${namespace}/${name}`)
    cache.set(cacheKey, response.data, CACHE_TTL)
    return response
  },
  getYAML: async (namespace: string, name: string) => {
    const response = await apiClient.get(`/certificates/${namespace}/${name}/yaml`, {
      responseType: 'blob',
    })
    return response
  },
  create: async (data: CreateCertificateRequest) => {
    const response = await apiClient.post<CertificateResource>('/certificates', data)
    // Invalidate caches
    cache.invalidatePattern('^certificates:')
    return response
  },
  update: async (namespace: string, name: string, data: CreateCertificateRequest) => {
    const response = await apiClient.put<CertificateResource>(`/certificates/${namespace}/${name}`, data)
    // Invalidate caches
    cache.invalidate(CacheKeys.certificate(namespace, name))
    cache.invalidatePattern('^certificates:')
    return response
  },
  delete: async (namespace: string, name: string) => {
    const response = await apiClient.delete(`/certificates/${namespace}/${name}`)
    // Invalidate caches
    cache.invalidate(CacheKeys.certificate(namespace, name))
    cache.invalidatePattern('^certificates:')
    return response
  },
  renew: async (namespace: string, name: string) => {
    const response = await apiClient.post<{message: string, note: string}>(`/certificates/${namespace}/${name}/renew`)
    // Invalidate caches to refresh certificate data
    cache.invalidate(CacheKeys.certificate(namespace, name))
    cache.invalidatePattern('^certificates:')
    return response
  },
}

export const authApi = {
  login: async (username: string, password: string) => {
    const response = await apiClient.post<{token: string, expiresAt: string}>('/auth/login', {
      username,
      password,
    })
    return response
  },
  logout: async () => {
    const response = await apiClient.post('/auth/logout')
    localStorage.removeItem('auth-token')
    localStorage.removeItem('auth-expires')
    return response
  },
  getInfo: async () => {
    const response = await apiClient.get<{enabled: boolean, username?: string, sessionTimeout?: number}>('/auth/info')
    return response
  },
}

export interface APIToken {
  id: string
  name: string
  tokenPrefix: string
  createdAt: string
  expiresAt?: string
  lastUsedAt?: string
  scopes: string[]
  active: boolean
}

export interface CreateTokenRequest {
  name: string
  expiresAt?: string
  scopes?: string[]
}

export interface CreateTokenResponse {
  token: APIToken
  fullToken: string
}

export const apiTokenApi = {
  create: async (req: CreateTokenRequest) => {
    const response = await apiClient.post<CreateTokenResponse>('/api-tokens', req)
    return response
  },
  list: async () => {
    const response = await apiClient.get<{tokens: APIToken[]}>('/api-tokens')
    return response
  },
  get: async (id: string) => {
    const response = await apiClient.get<APIToken>(`/api-tokens/${id}`)
    return response
  },
  delete: async (id: string) => {
    const response = await apiClient.delete(`/api-tokens/${id}`)
    return response
  },
  revoke: async (id: string) => {
    const response = await apiClient.post(`/api-tokens/${id}/revoke`)
    return response
  },
}

export interface ClusterConfig {
  id: string
  name: string
  endpoint?: string
  kubeconfig?: string
  inCluster?: boolean
  isActive?: boolean
  description?: string
}

export interface CreateClusterRequest {
  name: string
  kubeconfig: string
  endpoint?: string
  description?: string
  inCluster?: boolean
}

export const clusterApi = {
  list: async () => {
    const response = await apiClient.get<{clusters: ClusterConfig[], current: string}>('/clusters')
    return response
  },
  get: async (id: string) => {
    const response = await apiClient.get<ClusterConfig>(`/clusters/${id}`)
    return response
  },
  create: async (req: CreateClusterRequest) => {
    const response = await apiClient.post<ClusterConfig>('/clusters', req)
    return response
  },
  update: async (id: string, req: Partial<CreateClusterRequest>) => {
    const response = await apiClient.put<ClusterConfig>(`/clusters/${id}`, req)
    return response
  },
  delete: async (id: string) => {
    const response = await apiClient.delete(`/clusters/${id}`)
    return response
  },
  switch: async (id: string) => {
    const response = await apiClient.post<{message: string, cluster: string}>(`/clusters/${id}/switch`)
    // Update localStorage
    localStorage.setItem('selected-cluster-id', id)
    return response
  },
}

export const ingressControllerApi = {
  getCatalog: async (force = false) => {
    const cacheKey = CacheKeys.ingressControllerCatalog
    const cached = force ? null : cache.get<IngressControllerCatalogItem[]>(cacheKey)
    if (cached) {
      return { data: cached }
    }

    const response = await apiClient.get<{ catalog: IngressControllerCatalogItem[] }>('/ingress-controllers/catalog')
    const data = Array.isArray(response.data.catalog) ? response.data.catalog : []
    cache.set(cacheKey, data, CACHE_TTL)
    return { data }
  },
  getInstalled: async (force = false) => {
    const cacheKey = CacheKeys.ingressControllerInstalled
    const cached = force ? null : cache.get<IngressControllerInstallation[]>(cacheKey)
    if (cached) {
      return { data: cached }
    }

    const response = await apiClient.get<{ installed: IngressControllerInstallation[] }>('/ingress-controllers/installed')
    const data = Array.isArray(response.data.installed) ? response.data.installed : []
    cache.set(cacheKey, data, CACHE_TTL)
    return { data }
  },
  install: async (req: InstallIngressControllerRequest) => {
    const response = await apiClient.post<InstallIngressControllerResponse>('/ingress-controllers/install', req)
    cache.invalidate(CacheKeys.ingressControllerInstalled)
    if (response.data?.installed) {
      cache.set(CacheKeys.ingressControllerInstalled, response.data.installed, CACHE_TTL)
    }
    return response
  },
  uninstall: async (req: UninstallIngressControllerRequest) => {
    const response = await apiClient.post<UninstallIngressControllerResponse>('/ingress-controllers/uninstall', req)
    cache.invalidate(CacheKeys.ingressControllerInstalled)
    if (response.data?.installed) {
      cache.set(CacheKeys.ingressControllerInstalled, response.data.installed, CACHE_TTL)
    }
    return response
  },
}

export const issuerApi = {
  getAll: async (namespace?: string, force = false) => {
    const cacheKey = CacheKeys.issuers(namespace)
    const cached = force ? null : cache.get<Issuer[]>(cacheKey)
    if (cached) {
      return { data: cached }
    }

    const params = namespace ? { namespace } : {}
    const response = await apiClient.get<Issuer[]>('/issuers', { params })
    // Ensure response.data is an array
    const data = Array.isArray(response.data) ? response.data : []
    cache.set(cacheKey, data, CACHE_TTL)
    return { data }
  },
  getClusterIssuers: async (force = false) => {
    const cacheKey = CacheKeys.clusterIssuers
    const cached = force ? null : cache.get<Issuer[]>(cacheKey)
    if (cached) {
      return { data: cached }
    }

    const response = await apiClient.get<Issuer[]>('/clusterissuers')
    // Ensure response.data is an array
    const data = Array.isArray(response.data) ? response.data : []
    cache.set(cacheKey, data, CACHE_TTL)
    return { data }
  },
  create: async (data: CreateIssuerRequest) => {
    const response = await apiClient.post<Issuer>('/issuers', data)
    cache.invalidate(CacheKeys.issuers(data.namespace))
    cache.invalidate(CacheKeys.clusterIssuers)
    return response
  },
  update: async (kind: string, namespace: string, name: string, data: UpdateIssuerRequest) => {
    const kindPath = kind.toLowerCase()
    const namespacePath = namespace || '-'
    const response = await apiClient.put<Issuer>(`/issuers/${kindPath}/${namespacePath}/${name}`, data)
    cache.invalidate(CacheKeys.issuers(namespace))
    cache.invalidate(CacheKeys.clusterIssuers)
    return response
  },
  delete: async (kind: string, namespace: string, name: string) => {
    const kindPath = kind.toLowerCase()
    const namespacePath = namespace || '-'
    const response = await apiClient.delete(`/issuers/${kindPath}/${namespacePath}/${name}`)
    cache.invalidate(CacheKeys.issuers(namespace))
    cache.invalidate(CacheKeys.clusterIssuers)
    return response
  },
}

export interface CreateIngressRequest {
  name: string
  namespace: string
  rules: IngressRule[]
  tls?: IngressTLS[]
  annotations?: Record<string, string>
  labels?: Record<string, string>
  ingressClassName?: string
}

export interface MigrateIngressRequest {
  targetController: string // "nginx", "haproxy", "traefik", or "contour"
}

export interface CertificateResource {
  name: string
  namespace: string
  issuer: string
  issuerRef: CertificateIssuerRef
  secretName: string
  dnsNames: string[]
  status: string
  annotations: Record<string, string>
  labels: Record<string, string>
  createdAt: string
  notBefore?: string
  notAfter?: string
  renewalTime?: string
  daysUntilExpiry?: number
}

export interface CertificateIssuerRef {
  name: string
  kind: string
  group?: string
}

export interface CreateCertificateRequest {
  name: string
  namespace: string
  dnsNames: string[]
  issuerRef: CertificateIssuerRef
  secretName: string
  ingressClassName?: string // For cert-manager HTTP-01 challenge
  annotations?: Record<string, string>
  labels?: Record<string, string>
}

export interface Issuer {
  name: string
  namespace?: string
  kind: string
  spec?: Record<string, any>
  status?: Record<string, any>
}

export interface CreateIssuerRequest {
  name: string
  namespace?: string
  kind: 'Issuer' | 'ClusterIssuer'
  spec: Record<string, any>
}

export interface UpdateIssuerRequest {
  spec: Record<string, any>
}

// Network Topology interfaces
export interface NetworkPort {
  port: number
  protocol: string
  name?: string
  targetPort?: string | number
}

export interface NetworkNode {
  id: string
  type: 'ingress' | 'service' | 'pod' | 'endpoint'
  name: string
  namespace: string
  labels?: Record<string, string>
  annotations?: Record<string, string>
  status?: string
  ip?: string
  ports?: NetworkPort[]
  hosts?: string[]
}

export interface NetworkEdge {
  id: string
  from: string
  to: string
  type: string
  label?: string
  port?: number
  protocol?: string
}

export interface NetworkTopology {
  nodes: NetworkNode[]
  edges: NetworkEdge[]
}

export const networkApi = {
  getTopology: async (namespace?: string) => {
    const params = namespace ? { namespace } : {}
    const response = await apiClient.get<NetworkTopology>('/network/topology', { params })
    return response
  },
}

// Cloudflare interfaces
export interface CloudflareConfig {
  id: string
  name: string
  apiToken?: string
  zoneId?: string
  enabled: boolean
  description?: string
}

export interface CreateCloudflareConfigRequest {
  name: string
  apiToken: string
  zoneId?: string
  enabled?: boolean
  description?: string
}

export interface UpdateCloudflareConfigRequest {
  name?: string
  apiToken?: string
  zoneId?: string
  enabled?: boolean
  description?: string
}

export interface CloudflareZone {
  id: string
  name: string
  status: string
  plan: string
  nameServers: string[]
}

export interface CloudflareDNSRecord {
  id: string
  type: string
  name: string
  content: string
  ttl: number
  proxied: boolean
  zoneId: string
  zoneName?: string
}

export interface CreateDNSRecordRequest {
  type: string
  name: string
  content: string
  ttl?: number
  proxied?: boolean
  zoneId?: string
}

export interface UpdateDNSRecordRequest {
  type?: string
  name?: string
  content?: string
  ttl?: number
  proxied?: boolean
}

export const cloudflareApi = {
  // Config management
  getConfigs: async () => {
    const response = await apiClient.get<{ configs: CloudflareConfig[] }>('/cloudflare/configs')
    return response
  },
  getConfig: async (id: string) => {
    const response = await apiClient.get<CloudflareConfig>(`/cloudflare/configs/${id}`)
    return response
  },
  createConfig: async (data: CreateCloudflareConfigRequest) => {
    const response = await apiClient.post<CloudflareConfig>('/cloudflare/configs', data)
    return response
  },
  updateConfig: async (id: string, data: UpdateCloudflareConfigRequest) => {
    const response = await apiClient.put<CloudflareConfig>(`/cloudflare/configs/${id}`, data)
    return response
  },
  deleteConfig: async (id: string) => {
    const response = await apiClient.delete(`/cloudflare/configs/${id}`)
    return response
  },
  // Zone management
  getZones: async (configId: string) => {
    const response = await apiClient.get<{ zones: CloudflareZone[] }>(`/cloudflare/zones?configId=${configId}`)
    return response
  },
  // DNS record management
  getDNSRecords: async (zoneId: string, configId: string) => {
    const response = await apiClient.get<{ records: CloudflareDNSRecord[] }>(`/cloudflare/zones/${zoneId}/dns?configId=${configId}`)
    return response
  },
  createDNSRecord: async (zoneId: string, configId: string, data: CreateDNSRecordRequest) => {
    const response = await apiClient.post<CloudflareDNSRecord>(`/cloudflare/zones/${zoneId}/dns?configId=${configId}`, data)
    return response
  },
  updateDNSRecord: async (zoneId: string, recordId: string, configId: string, data: UpdateDNSRecordRequest) => {
    const response = await apiClient.put<CloudflareDNSRecord>(`/cloudflare/zones/${zoneId}/dns/${recordId}?configId=${configId}`, data)
    return response
  },
  deleteDNSRecord: async (zoneId: string, recordId: string, configId: string) => {
    const response = await apiClient.delete(`/cloudflare/zones/${zoneId}/dns/${recordId}?configId=${configId}`)
    return response
  },
}

export type NameServerMode = 'shared' | 'dedicated' | 'custom'

// DNS Management (own DNS server) interfaces
export interface DNSZone {
  id: string
  name: string
  description?: string
  nameServers: string[]
  nameServerIps?: string[]
  enabled: boolean
  createdAt: string
  updatedAt: string
  labels?: Record<string, string>
  nameServerMode?: NameServerMode
  customNameServers?: string[]
}

export interface DNSRecord {
  id: string
  zoneId: string
  type: string
  name: string
  content: string
  ttl: number
  priority?: number
  createdAt: string
  updatedAt: string
  ingress?: DNSRecordIngressRef
}

export interface DNSRecordIngressRef {
  namespace: string
  name: string
  host?: string
  serviceName?: string
  servicePort?: number
}

export interface CreateDNSZoneRequest {
  name: string
  description?: string
  // nameServers are automatically assigned by the system
  enabled?: boolean
  labels?: Record<string, string>
  nameServerMode?: NameServerMode
  customNameServers?: string[]
}

export interface UpdateDNSZoneRequest {
  name?: string
  description?: string
  // nameServers cannot be updated - they are managed by the system
  enabled?: boolean
  labels?: Record<string, string>
  nameServerMode?: NameServerMode
  customNameServers?: string[]
}

export interface CreateDNSZoneRecordRequest {
  zoneId: string
  type: string
  name: string
  content: string
  ttl?: number
  priority?: number
  ingress?: DNSRecordIngressRef
}

export interface UpdateDNSZoneRecordRequest {
  type?: string
  name?: string
  content?: string
  ttl?: number
  priority?: number
  ingress?: DNSRecordIngressRef | null
  clearIngress?: boolean
}

export const dnsApi = {
  // Zone management
  getZones: async () => {
    const response = await apiClient.get<DNSZone[]>('/dns/zones')
    return response
  },
  getZone: async (id: string) => {
    const response = await apiClient.get<DNSZone>(`/dns/zones/${id}`)
    return response
  },
  createZone: async (data: CreateDNSZoneRequest) => {
    console.log('dnsApi.createZone called with data:', data)
    console.log('API base URL:', API_BASE_URL)
    try {
      const response = await apiClient.post<DNSZone>('/dns/zones', data)
      console.log('dnsApi.createZone response:', response)
      return response
    } catch (error: any) {
      console.error('dnsApi.createZone error:', error)
      console.error('Error config:', error.config)
      console.error('Error response:', error.response)
      throw error
    }
  },
  updateZone: async (id: string, data: UpdateDNSZoneRequest) => {
    const response = await apiClient.put<DNSZone>(`/dns/zones/${id}`, data)
    return response
  },
  deleteZone: async (id: string) => {
    const response = await apiClient.delete(`/dns/zones/${id}`)
    return response
  },
  // Record management
  getRecords: async (zoneId: string) => {
    const response = await apiClient.get<DNSRecord[]>(`/dns/zones/${zoneId}/records`)
    return response
  },
  getRecord: async (id: string) => {
    const response = await apiClient.get<DNSRecord>(`/dns/records/${id}`)
    return response
  },
  createRecord: async (zoneId: string, data: CreateDNSZoneRecordRequest) => {
    const response = await apiClient.post<DNSRecord>(`/dns/zones/${zoneId}/records`, { ...data, zoneId })
    return response
  },
  updateRecord: async (id: string, data: UpdateDNSZoneRecordRequest) => {
    const response = await apiClient.put<DNSRecord>(`/dns/records/${id}`, data)
    return response
  },
  deleteRecord: async (id: string) => {
    const response = await apiClient.delete(`/dns/records/${id}`)
    return response
  },
}

