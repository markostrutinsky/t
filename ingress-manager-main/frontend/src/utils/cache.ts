// Simple in-memory cache with TTL
interface CacheEntry<T> {
  data: T
  timestamp: number
  ttl: number // Time to live in milliseconds
}

class Cache {
  private cache = new Map<string, CacheEntry<any>>()

  set<T>(key: string, data: T, ttl: number = 30000): void {
    this.cache.set(key, {
      data,
      timestamp: Date.now(),
      ttl,
    })
  }

  get<T>(key: string): T | null {
    const entry = this.cache.get(key)
    if (!entry) {
      return null
    }

    const now = Date.now()
    if (now - entry.timestamp > entry.ttl) {
      this.cache.delete(key)
      return null
    }

    return entry.data as T
  }

  invalidate(key: string): void {
    this.cache.delete(key)
  }

  invalidatePattern(pattern: string): void {
    const regex = new RegExp(pattern)
    for (const key of this.cache.keys()) {
      if (regex.test(key)) {
        this.cache.delete(key)
      }
    }
  }

  clear(): void {
    this.cache.clear()
  }
}

export const cache = new Cache()

// Cache keys
export const CacheKeys = {
  namespaces: 'namespaces',
  issuers: (namespace?: string) => `issuers:${namespace || 'all'}`,
  clusterIssuers: 'clusterissuers',
  ingresses: (namespace?: string) => `ingresses:${namespace || 'all'}`,
  ingress: (namespace: string, name: string) => `ingress:${namespace}:${name}`,
  ingressStatus: (namespace: string, name: string) => `ingress:status:${namespace}:${name}`,
  certificates: (namespace?: string) => `certificates:${namespace || 'all'}`,
  certificate: (namespace: string, name: string) => `certificate:${namespace}:${name}`,
  ingressControllerCatalog: 'ingress-controllers:catalog',
  ingressControllerInstalled: 'ingress-controllers:installed',
} as const

