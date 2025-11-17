import { useState, useEffect, useMemo } from 'react'
import { Link } from 'react-router-dom'
import { dnsApi, DNSZone, DNSRecord, CreateDNSZoneRequest, UpdateDNSZoneRequest, CreateDNSZoneRecordRequest, UpdateDNSZoneRecordRequest, NameServerMode, ingressApi, CreateIngressRequest, IngressResource, Namespace, namespaceApi } from '../api/client'
import { Loader2, RefreshCw, Plus, Edit, Trash2, Server, Copy, Check } from 'lucide-react'

type ZoneModeMeta = {
  mode: NameServerMode
  customNS: string[]
}

type CreateRecordPayload = {
  record: CreateDNSZoneRecordRequest
  ingressRequest?: CreateIngressRequest
}

type UpdateRecordPayload = {
  record: UpdateDNSZoneRecordRequest
  ingressRequest?: CreateIngressRequest
}

const buildHostFromRecordName = (zone: DNSZone, name: string): string => {
  const trimmed = name.trim()
  if (trimmed === '' || trimmed === '@') {
    return zone.name
  }
  return `${trimmed}.${zone.name}`
}

const deriveRecordNameFromHost = (zone: DNSZone, host: string): string => {
  const normalizedHost = host.trim().toLowerCase()
  const zoneName = zone.name.toLowerCase()
  if (normalizedHost === zoneName) {
    return '@'
  }
  if (normalizedHost.endsWith(`.${zoneName}`)) {
    return normalizedHost.slice(0, normalizedHost.length - zoneName.length - 1)
  }
  return host
}

export default function DNSManager() {
  const [zones, setZones] = useState<DNSZone[]>([])
  const [selectedZone, setSelectedZone] = useState<string | null>(null)
  const [records, setRecords] = useState<DNSRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [loadingRecords, setLoadingRecords] = useState(false)
  const [showAddZoneModal, setShowAddZoneModal] = useState(false)
  const [editingZone, setEditingZone] = useState<DNSZone | null>(null)
  const [showAddRecordModal, setShowAddRecordModal] = useState(false)
  const [editingRecord, setEditingRecord] = useState<DNSRecord | null>(null)
  const [copiedNS, setCopiedNS] = useState<string | null>(null)
  const [zoneModeMap, setZoneModeMap] = useState<Record<string, ZoneModeMeta>>({})
  const [ingresses, setIngresses] = useState<IngressResource[]>([])
  const [namespaces, setNamespaces] = useState<Namespace[]>([])

  useEffect(() => {
    fetchZones()
    fetchIngresses()
    fetchNamespaces()
  }, [])

  useEffect(() => {
    if (selectedZone) {
      fetchRecords(selectedZone)
    } else {
      setRecords([])
    }
  }, [selectedZone])

  const fetchZones = async () => {
    try {
      setLoading(true)
      const response = await dnsApi.getZones()
      const zonesData: DNSZone[] = Array.isArray(response.data) ? response.data : []
      const map: Record<string, ZoneModeMeta> = {}
      zonesData.forEach((zone) => {
        const mode = normalizeZoneMode(zone.nameServerMode)
        const custom = Array.isArray(zone.customNameServers) ? zone.customNameServers : []
        map[zone.id] = {
          mode,
          customNS: custom.map((ns: string) => ns.toLowerCase()),
        }
      })
      setZoneModeMap(map)
      setZones(zonesData)
      if (zonesData.length > 0 && !selectedZone) {
        setSelectedZone(zonesData[0].id)
      }
    } catch (err: any) {
      console.error('Error fetching DNS zones:', err)
      console.error('Error details:', err.response?.data || err.message)
      setZones([])
      alert(err.response?.data?.error || err.message || 'Failed to fetch DNS zones')
    } finally {
      setLoading(false)
    }
  }

  const fetchIngresses = async () => {
    try {
      const response = await ingressApi.getAll()
      const data = Array.isArray(response.data) ? response.data : []
      setIngresses(data)
    } catch (err) {
      console.error('Error fetching ingresses:', err)
      setIngresses([])
    }
  }

  const fetchNamespaces = async () => {
    try {
      const response = await namespaceApi.getAll()
      const data = Array.isArray(response.data) ? response.data : []
      setNamespaces(data)
    } catch (err) {
      console.error('Error fetching namespaces:', err)
      setNamespaces([])
    }
  }

  const fetchRecords = async (zoneId: string) => {
    try {
      setLoadingRecords(true)
      const response = await dnsApi.getRecords(zoneId)
      setRecords(response.data)
    } catch (err) {
      console.error('Error fetching DNS records:', err)
    } finally {
      setLoadingRecords(false)
    }
  }

  const handleAddZone = async (data: CreateDNSZoneRequest | UpdateDNSZoneRequest) => {
    try {
      const createData = data as CreateDNSZoneRequest
      const response = await dnsApi.createZone(createData)
      await fetchZones()
      if (response?.data) {
        setZoneModeMap((prev) => ({
          ...prev,
          [response.data.id]: {
            mode: normalizeZoneMode(response.data.nameServerMode || createData.nameServerMode),
            customNS: Array.isArray(response.data.customNameServers)
              ? response.data.customNameServers.map((ns: string) => ns.toLowerCase())
              : createData.customNameServers?.map((ns: string) => ns.toLowerCase()) || [],
          },
        }))
      }
      setShowAddZoneModal(false)
    } catch (err: any) {
      const errorMessage = err.response?.data?.error || err.message || 'Failed to create DNS zone'
      alert(errorMessage)
      throw err
    }
  }

  const handleUpdateZone = async (id: string, data: CreateDNSZoneRequest | UpdateDNSZoneRequest) => {
    try {
      const updateData = data as UpdateDNSZoneRequest
      const response = await dnsApi.updateZone(id, updateData)
      await fetchZones()
      if (response.data) {
        setZoneModeMap((prev) => ({
          ...prev,
          [id]: {
            mode: normalizeZoneMode(response.data.nameServerMode || updateData.nameServerMode || prev[id]?.mode),
            customNS: Array.isArray(response.data.customNameServers)
              ? response.data.customNameServers.map((ns: string) => ns.toLowerCase())
              : (updateData.customNameServers ? validateCustomNameServers(updateData.customNameServers) : prev[id]?.customNS || []),
          },
        }))
      }
      setEditingZone(null)
    } catch (err: any) {
      alert(err.response?.data?.error || 'Failed to update DNS zone')
    }
  }

  const handleDeleteZone = async (id: string) => {
    if (!confirm('Are you sure you want to delete this DNS zone? All records will be deleted as well.')) {
      return
    }
    try {
      await dnsApi.deleteZone(id)
      await fetchZones()
      if (selectedZone === id) {
        setSelectedZone(null)
        setRecords([])
      }
    } catch (err: any) {
      alert(err.response?.data?.error || 'Failed to delete DNS zone')
    }
  }

  const handleAddRecord = async (payload: CreateRecordPayload) => {
    if (!selectedZone) return
    try {
      const recordRequest: CreateDNSZoneRecordRequest = {
        ...payload.record,
        zoneId: selectedZone,
      }

      if (payload.ingressRequest) {
        const ingressResponse = await ingressApi.create(payload.ingressRequest)
        recordRequest.ingress = recordRequest.ingress || {
          namespace: ingressResponse.data.namespace,
          name: ingressResponse.data.name,
        }
        recordRequest.ingress.namespace = ingressResponse.data.namespace
        recordRequest.ingress.name = ingressResponse.data.name
        setIngresses((prev) => [...prev, ingressResponse.data])
      }

      await dnsApi.createRecord(selectedZone, recordRequest)
      await fetchRecords(selectedZone)
      setShowAddRecordModal(false)
    } catch (err: any) {
      console.error('Failed to create DNS record:', err)
      alert(err.response?.data?.error || err.message || 'Failed to create DNS record')
    }
  }

  const handleUpdateRecord = async (id: string, payload: UpdateRecordPayload) => {
    if (!selectedZone) return
    try {
      const recordRequest: UpdateDNSZoneRecordRequest = { ...payload.record }

      if (payload.ingressRequest) {
        const ingressResponse = await ingressApi.create(payload.ingressRequest)
        recordRequest.ingress = recordRequest.ingress || {
          namespace: ingressResponse.data.namespace,
          name: ingressResponse.data.name,
        }
        recordRequest.ingress.namespace = ingressResponse.data.namespace
        recordRequest.ingress.name = ingressResponse.data.name
        if (recordRequest.clearIngress) {
          delete recordRequest.clearIngress
        }
        setIngresses((prev) => [...prev, ingressResponse.data])
      }

      await dnsApi.updateRecord(id, recordRequest)
      await fetchRecords(selectedZone)
      setEditingRecord(null)
    } catch (err: any) {
      console.error('Failed to update DNS record:', err)
      alert(err.response?.data?.error || err.message || 'Failed to update DNS record')
    }
  }

  const handleDeleteRecord = async (id: string) => {
    if (!confirm('Are you sure you want to delete this DNS record?')) {
      return
    }
    if (!selectedZone) return
    try {
      await dnsApi.deleteRecord(id)
      await fetchRecords(selectedZone)
    } catch (err: any) {
      alert(err.response?.data?.error || 'Failed to delete DNS record')
    }
  }

  const copyNameServers = async (nameServers: string[]) => {
    const nsText = nameServers.join('\n')
    try {
      await navigator.clipboard.writeText(nsText)
      setCopiedNS(nsText)
      setTimeout(() => setCopiedNS(null), 2000)
    } catch (err) {
      alert('Failed to copy to clipboard')
    }
  }

  const getRecordTypeColor = (type: string) => {
    switch (type.toUpperCase()) {
      case 'A':
      case 'AAAA':
        return 'bg-blue-500/20 text-blue-400'
      case 'CNAME':
        return 'bg-purple-500/20 text-purple-400'
      case 'MX':
        return 'bg-green-500/20 text-green-400'
      case 'TXT':
        return 'bg-yellow-500/20 text-yellow-400'
      case 'NS':
        return 'bg-red-500/20 text-red-400'
      case 'SRV':
        return 'bg-orange-500/20 text-orange-400'
      default:
        return 'bg-gray-500/20 text-gray-400'
    }
  }

  const normalizeZoneMode = (mode?: string | null): NameServerMode => {
    switch ((mode || '').toLowerCase()) {
      case 'shared':
        return 'shared'
      case 'custom':
        return 'custom'
      case 'dedicated':
      default:
        return 'dedicated'
    }
  }

  const validateCustomNameServers = (servers: string[]): string[] => {
    const cleaned = servers
      .map((ns: string) => ns.trim().toLowerCase())
      .filter((ns: string) => ns.length > 0)

    const unique = Array.from(new Set(cleaned))
    return unique.slice(0, 10)
  }

  const getNameServerMode = (zone: DNSZone): NameServerMode => {
    const mapEntry = zoneModeMap[zone.id]
    if (mapEntry) {
      return mapEntry.mode
    }

    const explicitMode = normalizeZoneMode(zone.nameServerMode)
    if (explicitMode === 'custom' || explicitMode === 'shared') {
      return explicitMode
    }

    if (!zone.nameServers || zone.nameServers.length === 0) {
      return explicitMode
    }

    const lowerNS = zone.nameServers.map((ns: string) => ns.toLowerCase())
    const zoneSuffix = `.${zone.name.toLowerCase()}`
    const allZoneSpecific = lowerNS.every((ns) => ns.endsWith(zoneSuffix))

    if (allZoneSpecific) {
      return 'dedicated'
    }

    const base = lowerNS[0].split('.').slice(1).join('.')
    if (base && lowerNS.every((ns) => ns.endsWith(base))) {
      return 'shared'
    }

    return 'custom'
  }

  const getNameServerModeLabel = (zone: DNSZone) => {
    const mode = getNameServerMode(zone)
    switch (mode) {
      case 'shared':
        return { label: 'Shared NS', color: 'bg-purple-500/20 text-purple-400' }
      case 'custom':
        return { label: 'External NS', color: 'bg-gray-500/20 text-gray-400' }
      case 'dedicated':
      default:
        return { label: 'Zone NS', color: 'bg-blue-500/20 text-blue-400' }
    }
  }

type NameserverRecordMeta = {
  fqdn: string
  record?: DNSRecord
  name?: string
  ip?: string
}

  const handleCreateNameserverRecord = async (zone: DNSZone, meta: NameserverRecordMeta) => {
    if (!zone || !meta.name) return
    let targetIp = meta.ip
    if (!targetIp) {
      targetIp = prompt(`Enter IPv4 address for ${meta.fqdn}`) || ''
    }
    const trimmedIp = targetIp.trim()
    if (!trimmedIp) {
      alert('IP address is required to create the record.')
      return
    }
    try {
      await dnsApi.createRecord(zone.id, {
        zoneId: zone.id,
        type: 'A',
        name: meta.name,
        content: trimmedIp,
        ttl: 300,
      })
      await fetchRecords(zone.id)
      alert(`A record for ${meta.fqdn} has been created.`)
    } catch (err: any) {
      alert(err.response?.data?.error || `Failed to create A record for ${meta.fqdn}`)
    }
  }

  const buildNameserverRecords = (zone: DNSZone): NameserverRecordMeta[] => {
    const results: NameserverRecordMeta[] = []
    const zoneSuffix = `.${zone.name.toLowerCase()}`

    zone.nameServers.forEach((ns: string, idx: number) => {
      const lower = ns.toLowerCase()
      const recordName = lower.endsWith(zoneSuffix) ? lower.replace(zoneSuffix, '') : ''
      if (recordName) {
        const matching = records.find(
          (r) => r.type === 'A' && `${r.name.toLowerCase()}${zoneSuffix}` === lower
        )
        results.push({ fqdn: ns, record: matching, name: recordName, ip: zone.nameServerIps?.[idx] })
      } else {
        results.push({ fqdn: ns, ip: zone.nameServerIps?.[idx] })
      }
    })

    return results
  }

  if (loading) {
    return (
      <div className="flex justify-center items-center h-full">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="w-8 h-8 text-blue-500 animate-spin" />
          <p className="text-gray-400">Loading DNS zones...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="flex h-full bg-[#0d1117] -m-6">
      {/* Left Sidebar for Zones */}
      <div className="w-72 flex-shrink-0 border-r border-gray-800 p-6 overflow-y-auto">
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-xl font-semibold text-gray-100">DNS Zones</h2>
          <button
            onClick={() => setShowAddZoneModal(true)}
            className="p-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors"
            title="Add Zone"
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>

        {zones.length === 0 ? (
          <p className="text-gray-400 text-sm">No zones. Add one to get started.</p>
        ) : (
          <div className="space-y-3">
            {zones.map((zone) => (
              <div
                key={zone.id}
                onClick={() => setSelectedZone(zone.id)}
                className={`cursor-pointer p-3 rounded-lg border ${
                  selectedZone === zone.id
                    ? 'border-blue-600 bg-blue-600/20'
                    : 'border-gray-800 hover:bg-gray-800/50'
                } transition-colors`}
              >
                <div className="flex items-center justify-between">
                  <h3 className="font-medium text-gray-100">{zone.name}</h3>
                  <span className={`text-xs px-2 py-1 rounded-full ${
                    zone.enabled
                      ? 'bg-green-500/20 text-green-400'
                      : 'bg-gray-500/20 text-gray-400'
                  }`}>
                    {zone.enabled ? 'Enabled' : 'Disabled'}
                  </span>
                </div>
                <div className="flex items-center gap-2 mt-2">
                  {(() => {
                    const badge = getNameServerModeLabel(zone)
                    return (
                      <span className={`text-xs px-2 py-1 rounded-full ${badge.color}`}>
                        {badge.label}
                      </span>
                    )
                  })()}
                </div>
                {zone.description && (
                  <p className="text-xs text-gray-400 mt-1">{zone.description}</p>
                )}
                <div className="mt-2 space-y-1">
                  {zone.nameServers.map((ns, idx) => (
                    <div key={ns} className="flex justify-between text-xs text-gray-500">
                      <span className="font-mono text-gray-400">{ns}</span>
                      {zone.nameServerIps && zone.nameServerIps[idx] && (
                        <span className="font-mono text-gray-500">{zone.nameServerIps[idx]}</span>
                      )}
                    </div>
                  ))}
                </div>
                <div className="flex gap-2 mt-2">
                  <button
                    onClick={(e) => { e.stopPropagation(); setEditingZone(zone); }}
                    className="text-blue-400 hover:text-blue-300 text-xs"
                  >
                    Edit
                  </button>
                  <button
                    onClick={(e) => { e.stopPropagation(); handleDeleteZone(zone.id); }}
                    className="text-red-400 hover:text-red-300 text-xs"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col p-6 overflow-y-auto">
        <h1 className="text-2xl font-bold text-gray-100 mb-6">DNS Manager</h1>

        {!selectedZone ? (
          <div className="flex-1 flex items-center justify-center text-gray-400 text-lg">
            Select a zone from the left sidebar to view records.
          </div>
        ) : (
          <>
            {/* Zone Info Section */}
            {(() => {
              const zone = zones.find(z => z.id === selectedZone)
              if (!zone) return null
              return (
                <div className="bg-[#161b22] border border-gray-800 rounded-lg p-6 mb-6">
                  <div className="flex items-center justify-between mb-4">
                    <div>
                      <h2 className="text-xl font-semibold text-gray-100 mb-2">{zone.name}</h2>
                      {zone.description && (
                        <p className="text-sm text-gray-400">{zone.description}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={`text-xs px-2 py-1 rounded-full ${
                        zone.enabled
                          ? 'bg-green-500/20 text-green-400'
                          : 'bg-gray-500/20 text-gray-400'
                      }`}>
                        {zone.enabled ? 'Enabled' : 'Disabled'}
                      </span>
                      <span className={`text-xs px-2 py-1 rounded-full ${getNameServerModeLabel(zone).color}`}>
                        {getNameServerModeLabel(zone).label}
                      </span>
                    </div>
                  </div>

                  {/* Name Servers */}
                  <div className="mt-4 pt-4 border-t border-gray-800">
                    <div className="flex items-center justify-between mb-2">
                      <h3 className="text-sm font-semibold text-gray-300">Name Servers (NS)</h3>
                      <button
                        onClick={() => copyNameServers(zone.nameServers)}
                        className="flex items-center gap-1 text-xs text-blue-400 hover:text-blue-300"
                      >
                        {copiedNS === zone.nameServers.join('\n') ? (
                          <>
                            <Check className="w-3 h-3" />
                            Copied!
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            Copy
                          </>
                        )}
                      </button>
                    </div>
                    <div className="bg-[#0d1117] rounded p-3 space-y-1">
                      {zone.nameServers.map((ns, idx) => (
                        <div key={ns} className="flex flex-col">
                          <p className="text-sm font-mono text-gray-300">{ns}</p>
                          {zone.nameServerIps && zone.nameServerIps[idx] && (
                            <span className="text-xs text-gray-500">{zone.nameServerIps[idx]}</span>
                          )}
                        </div>
                      ))}
                    </div>
                    <p className="text-xs text-gray-500 mt-2">
                      Configure these NS records in your domain registrar (e.g., GoDaddy, Namecheap)
                    </p>
                  </div>

                  {/* Mode-specific guidance */}
                  <div className="mt-6 bg-blue-500/5 border border-blue-500/30 rounded-lg p-4 space-y-3">
                    {(() => {
                      const mode = zoneModeMap[zone.id]?.mode || getNameServerMode(zone)
                      const nameserverRecordList = buildNameserverRecords(zone)
                      if (mode === 'shared') {
                        const baseDomain = zone.nameServers[0]?.split('.').slice(1).join('.') || 'shared DNS'
                        return (
                          <>
                            <h4 className="text-sm font-semibold text-blue-300">Shared DNS Network</h4>
                            <p className="text-xs text-gray-400">
                              This zone uses shared nameservers hosted by <span className="text-gray-200">{baseDomain}</span>. Point your domain's NS records to the servers above. A records for the NS hosts are managed automatically via Cloudflare or the default DNS provider.
                            </p>
                            <ul className="list-disc list-inside space-y-1 text-xs text-gray-400">
                              <li>Update your registrar to use the nameservers listed above.</li>
                              <li>No glue records are required; availability is managed by the shared network.</li>
                              <li>Changes may take up to 24 hours to propagate globally.</li>
                            </ul>
                            {zone.nameServerIps && zone.nameServerIps.length > 0 && (
                              <div className="mt-3 space-y-1 text-xs text-gray-500">
                                <p className="uppercase tracking-wide text-[10px] text-gray-500">Nameserver IPs</p>
                                {zone.nameServers.map((ns, idx) => (
                                  <div key={ns} className="flex justify-between font-mono">
                                    <span>{ns}</span>
                                    <span>{zone.nameServerIps?.[idx] || '—'}</span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </>
                        )
                      }

                      if (mode === 'dedicated') {
                        const missing = nameserverRecordList.filter((item) => !item.record)
                        return (
                          <>
                            <h4 className="text-sm font-semibold text-blue-300">Custom Nameservers</h4>
                            <p className="text-xs text-gray-400">
                              The NS hosts are subdomains of <span className="text-gray-200">{zone.name}</span>. Ensure your registrar has glue records for each nameserver pointing to your DNS server IPs below.
                            </p>
                            <div className="mt-3 bg-[#0d1117] border border-gray-800 rounded-md">
                              <table className="min-w-full text-xs text-gray-300">
                                <thead className="bg-gray-900 text-gray-400">
                                  <tr>
                                    <th className="px-3 py-2 text-left">Nameserver</th>
                                    <th className="px-3 py-2 text-left">A Record</th>
                                    <th className="px-3 py-2 text-left">TTL</th>
                                    <th className="px-3 py-2 text-left">Action</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {nameserverRecordList.map((meta) => (
                                    <tr key={meta.fqdn} className="border-t border-gray-800">
                                      <td className="px-3 py-2 font-mono break-all">{meta.fqdn}</td>
                                      <td className="px-3 py-2 font-mono">
                                        {meta.record ? meta.record.content : <span className="text-yellow-400">Missing</span>}
                                      </td>
                                      <td className="px-3 py-2">{meta.record ? `${meta.record.ttl}s` : '—'}</td>
                                      <td className="px-3 py-2">
                                        {!meta.record && meta.name && (
                                          <button
                                            onClick={() => handleCreateNameserverRecord(zone, meta)}
                                            className="text-xs px-2 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded transition-colors"
                                          >
                                            Create A record
                                          </button>
                                        )}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                            {missing.length > 0 ? (
                              <p className="text-xs text-yellow-400">
                                {missing.length} nameserver{missing.length > 1 ? 's' : ''} do not yet have matching A records. Create A records for each nameserver host that point to your DNS server IP before switching NS at the registrar.
                              </p>
                            ) : (
                              <p className="text-xs text-gray-400">All nameserver hosts have matching A records. You can safely delegate the zone from your registrar.</p>
                            )}
                          </>
                        )
                      }

                      if (mode === 'custom') {
                        return (
                          <>
                            <h4 className="text-sm font-semibold text-blue-300">External Nameservers</h4>
                            <p className="text-xs text-gray-400">
                              This zone references externally managed nameservers. Ensure the external DNS provider is configured to serve records for this zone.
                            </p>
                            {zone.customNameServers && zone.customNameServers.length > 0 && (
                              <div className="mt-3">
                                <h5 className="text-xs font-semibold text-gray-300 mb-1">Configured Nameservers</h5>
                                <div className="flex flex-wrap gap-2">
                                  {zone.customNameServers?.map((ns: string) => (
                                    <span key={ns} className="px-2 py-1 bg-gray-800 text-xs text-gray-200 rounded-full">{ns}</span>
                                  ))}
                                </div>
                              </div>
                            )}
                            <ul className="list-disc list-inside space-y-1 text-xs text-gray-400 mt-2">
                              <li>Verify authority at your registrar and upstream DNS provider.</li>
                              <li>Use the DNS Manager to manage records only if the authoritative servers delegate back to this instance.</li>
                            </ul>
                          </>
                        )
                      }

                      return (
                        <>
                          <h4 className="text-sm font-semibold text-blue-300">Nameserver Guidance</h4>
                          <p className="text-xs text-gray-400">
                            This zone currently uses an unknown nameserver configuration. Review the values above or edit the zone to ensure it matches your intended setup.
                          </p>
                        </>
                      )
                    })()}
                  </div>
                </div>
              )
            })()}

            {/* DNS Records Section */}
            <div className="bg-[#161b22] border border-gray-800 rounded-lg p-6 flex-1">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-xl font-semibold text-gray-100 flex items-center gap-2">
                  <Server className="w-5 h-5" />
                  DNS Records
                </h2>
                <div className="flex gap-2">
                  <button
                    onClick={() => selectedZone && fetchRecords(selectedZone)}
                    disabled={loadingRecords}
                    className="p-2 bg-gray-800 hover:bg-gray-700 text-gray-300 rounded-lg transition-colors disabled:opacity-50"
                    title="Refresh Records"
                  >
                    <RefreshCw className={`w-4 h-4 ${loadingRecords ? 'animate-spin' : ''}`} />
                  </button>
                  <button
                    onClick={() => setShowAddRecordModal(true)}
                    className="p-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors"
                    title="Add DNS Record"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {loadingRecords ? (
                <div className="flex justify-center py-8">
                  <Loader2 className="w-6 h-6 text-blue-500 animate-spin" />
                </div>
              ) : records.length === 0 ? (
                <p className="text-gray-400 text-center py-8">No DNS records found for this zone.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-gray-700">
                    <thead className="bg-gray-800">
                      <tr>
                        <th scope="col" className="px-4 py-2 text-left text-xs font-medium text-gray-400 uppercase tracking-wider">
                          Type
                        </th>
                        <th scope="col" className="px-4 py-2 text-left text-xs font-medium text-gray-400 uppercase tracking-wider">
                          Name
                        </th>
                        <th scope="col" className="px-4 py-2 text-left text-xs font-medium text-gray-400 uppercase tracking-wider">
                          Content
                        </th>
                        <th scope="col" className="px-4 py-2 text-left text-xs font-medium text-gray-400 uppercase tracking-wider">
                          TTL
                        </th>
                        <th scope="col" className="px-4 py-2 text-left text-xs font-medium text-gray-400 uppercase tracking-wider">
                          Ingress
                        </th>
                        <th scope="col" className="px-4 py-2 text-left text-xs font-medium text-gray-400 uppercase tracking-wider">
                          Priority
                        </th>
                        <th scope="col" className="px-4 py-2 text-right text-xs font-medium text-gray-400 uppercase tracking-wider">
                          Actions
                        </th>
                      </tr>
                    </thead>
                    <tbody className="bg-[#0d1117] divide-y divide-gray-800">
                      {records.map((record) => (
                        <tr key={record.id}>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <span className={`px-2 inline-flex text-xs leading-5 font-semibold rounded-full ${getRecordTypeColor(record.type)}`}>
                              {record.type}
                            </span>
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-200 font-mono">
                            {record.name || '@'}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-200 font-mono">
                            {record.content}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-400">
                            {record.ttl}s
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-300">
                            {record.ingress ? (
                              <div className="flex flex-col">
                                <Link
                                  to={`/ingress/${record.ingress.namespace}/${record.ingress.name}`}
                                  className="text-blue-400 hover:text-blue-300"
                                >
                                  {record.ingress.namespace}/{record.ingress.name}
                                </Link>
                                {record.ingress.host && (
                                  <span className="text-xs text-gray-500">{record.ingress.host}</span>
                                )}
                              </div>
                            ) : (
                              <span className="text-gray-500">—</span>
                            )}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-400">
                            {record.priority !== undefined ? record.priority : '-'}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap text-right text-sm font-medium">
                            <div className="flex items-center justify-end gap-2">
                              <button
                                onClick={() => setEditingRecord(record)}
                                className="p-1.5 text-blue-400 hover:text-blue-300 hover:bg-blue-500/10 rounded transition-colors"
                                title="Edit DNS Record"
                              >
                                <Edit className="w-4 h-4" />
                              </button>
                              <button
                                onClick={() => handleDeleteRecord(record.id)}
                                className="p-1.5 text-red-400 hover:text-red-300 hover:bg-red-500/10 rounded transition-colors"
                                title="Delete DNS Record"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {/* Modals */}
      {showAddZoneModal && (
        <DNSZoneModal
          onClose={() => setShowAddZoneModal(false)}
          onSave={handleAddZone}
        />
      )}

      {editingZone && (
        <DNSZoneModal
          zone={editingZone}
          onClose={() => setEditingZone(null)}
          onSave={(data) => handleUpdateZone(editingZone.id, data)}
        />
      )}

      {showAddRecordModal && selectedZone && (
        <DNSRecordModal<CreateRecordPayload>
          zone={zones.find((z) => z.id === selectedZone)!}
          ingresses={ingresses}
          namespaces={namespaces}
          onClose={() => setShowAddRecordModal(false)}
          onSave={handleAddRecord}
        />
      )}

      {editingRecord && selectedZone && (
        <DNSRecordModal<UpdateRecordPayload>
          record={editingRecord}
          zone={zones.find((z) => z.id === editingRecord.zoneId) || zones.find((z) => z.id === selectedZone)!}
          ingresses={ingresses}
          namespaces={namespaces}
          onClose={() => setEditingRecord(null)}
          onSave={(data) => handleUpdateRecord(editingRecord.id, data)}
        />
      )}
    </div>
  )
}

// DNS Zone Modal
function DNSZoneModal({
  zone,
  onClose,
  onSave
}: {
  zone?: DNSZone
  onClose: () => void
  onSave: (data: CreateDNSZoneRequest | UpdateDNSZoneRequest) => void | Promise<void>
}) {
  const [name, setName] = useState(zone?.name || '')
  const [description, setDescription] = useState(zone?.description || '')
  const [enabled, setEnabled] = useState(zone?.enabled ?? true)
  const initialMode = zone ? (zone.nameServerMode as NameServerMode | undefined) : undefined
  const [mode, setMode] = useState<'shared' | 'dedicated' | 'custom'>(initialMode || 'shared')
  const [customNameServers, setCustomNameServers] = useState<string[]>(zone?.customNameServers || ['',''])
  const [customNsInput, setCustomNsInput] = useState<string>('')
  const [customError, setCustomError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!zone) {
      setMode('shared')
      setCustomNameServers(['', ''])
    }
  }, [zone])

  const handleCopyNameServers = () => {
    if (zone?.nameServers && zone.nameServers.length > 0) {
      const nsText = zone.nameServers.join('\n')
      navigator.clipboard.writeText(nsText)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    }
  }

  const handleCustomNsAdd = () => {
    if (!customNsInput) return
    const cleaned = customNsInput.trim().toLowerCase()
    if (!cleaned) return
    setCustomNameServers((prev) => {
      const list = prev.filter((ns) => ns.trim().length > 0)
      const exists = list.some((ns) => ns === cleaned)
      if (!exists) {
        list.push(cleaned)
      }
      setCustomNsInput('')
      return list
    })
  }

  const handleCustomNsDelete = (ns: string) => {
    setCustomNameServers((prev) => prev.filter((item) => item !== ns))
  }

  const validateForm = () => {
    if (mode === 'custom') {
      const list = customNameServers.filter((ns) => ns.trim().length > 0)
      if (list.length < 2) {
        setCustomError('Provide at least two custom nameservers (ns1/ns2 style).')
        return false
      }
      setCustomError(null)
    }
    return true
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!validateForm()) {
      return
    }
    try {
      const payload: CreateDNSZoneRequest | UpdateDNSZoneRequest = {
        name,
        enabled,
        ...(description && description.trim() !== '' ? { description: description.trim() } : {}),
        nameServerMode: mode,
        ...(mode === 'custom' ? { customNameServers: customNameServers.filter((ns) => ns.trim().length > 0) } : {}),
      }
      await onSave(payload)
    } catch (err: any) {
      console.error('Error in handleSubmit:', err)
      alert(err.response?.data?.error || err.message || 'Failed to save DNS zone')
    }
  }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
      <div className="bg-[#161b22] border border-gray-800 rounded-lg p-6 max-w-md w-full mx-4">
        <h3 className="text-lg font-semibold text-gray-100 mb-4">
          {zone ? 'Edit DNS Zone' : 'Add DNS Zone'}
        </h3>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-2">Zone Name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              placeholder="example.com"
              className="w-full px-3 py-2 bg-[#0d1117] border border-gray-700 rounded-lg text-gray-200 focus:outline-none focus:border-blue-500"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-2">Description (Optional)</label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3 py-2 bg-[#0d1117] border border-gray-700 rounded-lg text-gray-200 focus:outline-none focus:border-blue-500"
            />
          </div>
          <div className="grid grid-cols-1 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-300 mb-2">Nameserver Mode</label>
              <div className="space-y-2">
                <label className={`flex items-start gap-3 p-3 border rounded-lg cursor-pointer transition-colors ${mode === 'shared' ? 'border-blue-500/80 bg-blue-500/10' : 'border-gray-700 hover:border-gray-600'}`}>
                  <input
                    type="radio"
                    name="ns-mode"
                    value="shared"
                    checked={mode === 'shared'}
                    onChange={() => setMode('shared')}
                    className="mt-1"
                  />
                  <div>
                    <p className="text-sm text-gray-200 font-semibold">Use built-in nameservers</p>
                    <p className="text-xs text-gray-400">Delegates zone to the managed network (e.g., ns1.dnsmanager.cloud, ns2.dnsmanager.cloud).</p>
                  </div>
                </label>

                <label className={`flex items-start gap-3 p-3 border rounded-lg cursor-pointer transition-colors ${mode === 'dedicated' ? 'border-blue-500/80 bg-blue-500/10' : 'border-gray-700 hover:border-gray-600'}`}>
                  <input
                    type="radio"
                    name="ns-mode"
                    value="dedicated"
                    checked={mode === 'dedicated'}
                    onChange={() => setMode('dedicated')}
                    className="mt-1"
                  />
                  <div>
                    <p className="text-sm text-gray-200 font-semibold">Generate nameservers under this domain</p>
                    <p className="text-xs text-gray-400">Creates ns1/ns2.{name || 'example.com'} and expects glue/A records pointing to your DNS server IP.</p>
                  </div>
                </label>

                <label className={`flex items-start gap-3 p-3 border rounded-lg cursor-pointer transition-colors ${mode === 'custom' ? 'border-blue-500/80 bg-blue-500/10' : 'border-gray-700 hover:border-gray-600'}`}>
                  <input
                    type="radio"
                    name="ns-mode"
                    value="custom"
                    checked={mode === 'custom'}
                    onChange={() => setMode('custom')}
                    className="mt-1"
                  />
                  <div>
                    <p className="text-sm text-gray-200 font-semibold">Specify custom nameservers</p>
                    <p className="text-xs text-gray-400">Provide external nameserver hosts (minimum two). They will not be managed automatically.</p>
                  </div>
                </label>
              </div>
            </div>
          </div>

          {mode === 'custom' && (
            <div className="bg-gray-900/40 border border-gray-700 rounded-lg p-4 space-y-3">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={customNsInput}
                  onChange={(e) => setCustomNsInput(e.target.value)}
                  placeholder="ns1.customer-dns.com"
                  className="flex-1 px-3 py-2 bg-[#0d1117] border border-gray-700 rounded-lg text-gray-200 focus:outline-none focus:border-blue-500"
                />
                <button
                  type="button"
                  onClick={handleCustomNsAdd}
                  className="px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm"
                >
                  Add
                </button>
              </div>
              {customError && <p className="text-xs text-red-400">{customError}</p>}
              {customNameServers.filter((ns) => ns.trim().length > 0).length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {customNameServers.filter((ns) => ns.trim().length > 0).map((ns) => (
                    <span key={ns} className="px-2 py-1 bg-gray-800 text-xs text-gray-200 rounded-full flex items-center gap-2">
                      <span>{ns}</span>
                      <button type="button" onClick={() => handleCustomNsDelete(ns)} className="text-gray-400 hover:text-red-400">&times;</button>
                    </span>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-gray-500">Add at least two nameserver hosts to continue.</p>
              )}
            </div>
          )}

          {zone && zone.nameServers && zone.nameServers.length > 0 && (
            <div>
              <label className="block text-sm font-medium text-gray-300 mb-2">
                Name Servers (to configure at your domain registrar)
              </label>
              <div className="bg-[#0d1117] border border-gray-700 rounded-lg p-3 mb-2">
                <div className="space-y-1">
                  {zone.nameServers.map((ns, idx) => (
                    <div key={ns} className="flex items-center justify-between">
                      <span className="text-sm text-gray-200 font-mono">{ns}</span>
                      {zone.nameServerIps && zone.nameServerIps[idx] && (
                        <span className="text-xs text-gray-500 font-mono">{zone.nameServerIps[idx]}</span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
              <button
                type="button"
                onClick={handleCopyNameServers}
                className="flex items-center gap-2 px-3 py-2 bg-gray-800 hover:bg-gray-700 text-gray-300 rounded-lg transition-colors text-sm"
              >
                {copied ? (
                  <>
                    <Check className="w-4 h-4 text-green-400" />
                    Copied!
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" />
                    Copy Name Servers
                  </>
                )}
              </button>
              <p className="text-xs text-gray-500 mt-2">
                Copy these name servers and configure them at your domain registrar (GoDaddy, Namecheap, etc.)
              </p>
            </div>
          )}
          {!zone && (
            <div className="bg-blue-500/10 border border-blue-500/30 rounded-lg p-3 space-y-2 text-sm text-blue-200">
              <p>
                Name servers will be automatically assigned when you create the zone. You&apos;ll need to configure them at your domain registrar.
              </p>
              <ul className="list-disc list-inside text-xs text-blue-100/80">
                <li>If shared infrastructure is enabled, you&apos;ll receive network-wide nameservers (e.g., <code className="font-mono">ns1.shared-domain.tld</code>).</li>
                <li>Otherwise, dedicated hosts (e.g., <code className="font-mono">ns1.{name || 'example.com'}</code>) will be generated; don&apos;t forget to create glue/A records pointing to your DNS server.</li>
              </ul>
            </div>
          )}
          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              id="enabled"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              className="w-4 h-4 text-blue-600 bg-[#0d1117] border-gray-700 rounded focus:ring-blue-500"
            />
            <label htmlFor="enabled" className="text-sm text-gray-300">Enabled</label>
          </div>
          <div className="flex gap-3 justify-end">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-gray-800 hover:bg-gray-700 text-gray-300 rounded-lg transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors"
            >
              {zone ? 'Update' : 'Create'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

// DNS Record Modal
type DNSRecordModalProps<T extends CreateRecordPayload | UpdateRecordPayload> = {
  record?: DNSRecord
  zone: DNSZone
  ingresses: IngressResource[]
  namespaces: Namespace[]
  onClose: () => void
  onSave: (payload: T) => void | Promise<void>
}

function DNSRecordModal<T extends CreateRecordPayload | UpdateRecordPayload>({
  record,
  zone,
  ingresses,
  namespaces,
  onClose,
  onSave
}: DNSRecordModalProps<T>) {
  const isEdit = Boolean(record)
  const [type, setType] = useState(record?.type || 'A')
  const [name, setName] = useState(record?.name || '')
  const [content, setContent] = useState(record?.content || '')
  const [ttl, setTtl] = useState(record?.ttl || 3600)
  const [priority, setPriority] = useState(record?.priority || 0)
  const [linkMode, setLinkMode] = useState<'none' | 'existing' | 'new'>(record?.ingress ? 'existing' : 'none')
  const [formError, setFormError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const ingressNamespaces = useMemo(() => {
    const unique = Array.from(new Set(ingresses.map((ing) => ing.namespace)))
    return unique.sort()
  }, [ingresses])

  const [existingNamespace, setExistingNamespace] = useState<string>(
    record?.ingress?.namespace || ingressNamespaces[0] || ''
  )

  useEffect(() => {
    if (linkMode === 'existing') {
      if (!existingNamespace || !ingressNamespaces.includes(existingNamespace)) {
        setExistingNamespace(record?.ingress?.namespace || ingressNamespaces[0] || '')
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linkMode, ingressNamespaces])

  const availableIngresses = useMemo(
    () => ingresses.filter((ing) => ing.namespace === existingNamespace),
    [ingresses, existingNamespace]
  )

  const [existingIngressName, setExistingIngressName] = useState<string>(
    record?.ingress?.name || (availableIngresses[0]?.name || '')
  )

  useEffect(() => {
    if (linkMode === 'existing') {
      if (!existingIngressName || !availableIngresses.some((ing) => ing.name === existingIngressName)) {
        setExistingIngressName(record?.ingress?.name || (availableIngresses[0]?.name || ''))
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linkMode, availableIngresses])

  const selectedIngress = useMemo(
    () => availableIngresses.find((ing) => ing.name === existingIngressName) || null,
    [availableIngresses, existingIngressName]
  )

  const existingHostOptions = useMemo(() => {
    if (!selectedIngress) return [] as string[]
    const hosts = new Set<string>()
    selectedIngress.rules?.forEach((rule) => {
      if (rule.host) hosts.add(rule.host)
    })
    selectedIngress.tls?.forEach((tls) => {
      tls.hosts?.forEach((host) => hosts.add(host))
    })
    return Array.from(hosts)
  }, [selectedIngress])

  const [existingHost, setExistingHost] = useState<string>(
    record?.ingress?.host || existingHostOptions[0] || ''
  )

  useEffect(() => {
    if (linkMode === 'existing') {
      if (!existingHost || !existingHostOptions.includes(existingHost)) {
        setExistingHost(record?.ingress?.host || existingHostOptions[0] || '')
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linkMode, existingHostOptions])

  useEffect(() => {
    if (linkMode === 'existing' && existingHost) {
      const derivedName = deriveRecordNameFromHost(zone, existingHost)
      setName(derivedName)
    }
  }, [linkMode, existingHost, zone])

  const [newIngressNamespace, setNewIngressNamespace] = useState<string>(
    record?.ingress?.namespace || namespaces[0]?.name || ''
  )
  const [newIngressName, setNewIngressName] = useState<string>(record?.ingress?.name || '')
  const [newIngressServiceName, setNewIngressServiceName] = useState<string>(record?.ingress?.serviceName || '')
  const [newIngressServicePort, setNewIngressServicePort] = useState<number>(record?.ingress?.servicePort || 80)
  const [newIngressPath, setNewIngressPath] = useState<string>('/')

  useEffect(() => {
    if (namespaces.length > 0) {
      if (!newIngressNamespace || !namespaces.some((ns) => ns.name === newIngressNamespace)) {
        setNewIngressNamespace(record?.ingress?.namespace || namespaces[0].name)
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [namespaces])

  useEffect(() => {
    if (linkMode === 'new' && !newIngressName) {
      const baseName = deriveRecordNameFromHost(zone, buildHostFromRecordName(zone, name || '@'))
      if (baseName) {
        const sanitized = baseName.replace(/[^a-z0-9-]/gi, '-').replace(/^-+|-+$/g, '').toLowerCase()
        if (sanitized && sanitized !== newIngressName) {
          setNewIngressName(sanitized.slice(0, 50))
        }
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linkMode, name])

  const derivedHost = buildHostFromRecordName(zone, name || '@')
  const existingHostMatchesZone = existingHost
    ? existingHost.toLowerCase() === zone.name.toLowerCase() || existingHost.toLowerCase().endsWith(`.${zone.name.toLowerCase()}`)
    : false

  const isPriorityRecord = type === 'MX' || type === 'SRV'

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setFormError(null)

    if (!name.trim()) {
      setFormError('Record name is required')
      return
    }

    if (!content.trim()) {
      setFormError('Record content is required')
      return
    }

    let ingressRequest: CreateIngressRequest | undefined
    let ingressRef = record?.ingress ? { ...record.ingress } : undefined

    if (linkMode === 'existing') {
      if (!existingNamespace || !existingIngressName) {
        setFormError('Select an ingress to link')
        return
      }
      const hostValue = existingHost || derivedHost
      ingressRef = {
        namespace: existingNamespace,
        name: existingIngressName,
        host: hostValue,
      }
    } else if (linkMode === 'new') {
      if (!newIngressNamespace) {
        setFormError('Select namespace for the new ingress')
        return
      }
      if (!newIngressName.trim()) {
        setFormError('Enter a name for the new ingress')
        return
      }
      if (!newIngressServiceName.trim()) {
        setFormError('Enter service name for the new ingress')
        return
      }
      const servicePort = Number(newIngressServicePort) || 80
      const hostValue = derivedHost
      ingressRequest = {
        name: newIngressName.trim(),
        namespace: newIngressNamespace,
        rules: [
          {
            host: hostValue,
            paths: [
              {
                path: newIngressPath || '/',
                pathType: 'Prefix',
                service: newIngressServiceName.trim(),
                port: servicePort,
              },
            ],
          },
        ],
        annotations: {},
        labels: {},
      }
      ingressRef = {
        namespace: newIngressNamespace,
        name: newIngressName.trim(),
        host: hostValue,
        serviceName: newIngressServiceName.trim(),
        servicePort,
      }
    } else if (record?.ingress) {
      ingressRef = undefined
    }

    const ttlValue = Number(ttl) || 3600
    const priorityValue = isPriorityRecord ? priority || 0 : undefined

    setSubmitting(true)
    try {
      if (record) {
        const updatePayload: UpdateRecordPayload = {
          record: {
            type,
            name,
            content,
            ttl: ttlValue,
            priority: priorityValue,
          },
        }

        if (linkMode === 'existing' || linkMode === 'new') {
          if (ingressRef) {
            updatePayload.record.ingress = ingressRef
            if (updatePayload.record.clearIngress) {
              delete updatePayload.record.clearIngress
            }
          }
        } else if (record.ingress) {
          updatePayload.record.clearIngress = true
        }

        if (ingressRequest) {
          updatePayload.ingressRequest = ingressRequest
        }

        await onSave(updatePayload as T)
      } else {
        const createPayload: CreateRecordPayload = {
          record: {
            zoneId: zone.id,
            type,
            name,
            content,
            ttl: ttlValue,
            priority: priorityValue,
          },
        }

        if (linkMode === 'existing' || linkMode === 'new') {
          if (ingressRef) {
            createPayload.record.ingress = ingressRef
          }
        }

        if (ingressRequest) {
          createPayload.ingressRequest = ingressRequest
        }

        await onSave(createPayload as T)
      }
    } catch (err: any) {
      setFormError(err?.message || 'Failed to save DNS record')
      throw err
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
      <div className="bg-[#161b22] border border-gray-800 rounded-lg p-6 max-w-2xl w-full mx-4">
        <h3 className="text-lg font-semibold text-gray-100 mb-4">
          {isEdit ? 'Edit DNS Record' : 'Add DNS Record'}
        </h3>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-300 mb-2">Type</label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value)}
                className="w-full px-3 py-2 bg-[#0d1117] border border-gray-700 rounded-lg text-gray-200 focus:outline-none focus:border-blue-500"
              >
                <option value="A">A</option>
                <option value="AAAA">AAAA</option>
                <option value="CNAME">CNAME</option>
                <option value="MX">MX</option>
                <option value="TXT">TXT</option>
                <option value="NS">NS</option>
                <option value="SRV">SRV</option>
                <option value="PTR">PTR</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-300 mb-2">TTL (seconds)</label>
              <input
                type="number"
                value={ttl}
                onChange={(e) => setTtl(parseInt(e.target.value) || 3600)}
                required
                min="60"
                className="w-full px-3 py-2 bg-[#0d1117] border border-gray-700 rounded-lg text-gray-200 focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-2">Name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              placeholder="@ for root or subdomain"
              className="w-full px-3 py-2 bg-[#0d1117] border border-gray-700 rounded-lg text-gray-200 focus:outline-none focus:border-blue-500"
            />
            <p className="text-xs text-gray-500 mt-1">Use @ for root domain, or enter subdomain name. Host will resolve to <span className="font-mono text-gray-300">{derivedHost}</span>.</p>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-2">Content</label>
            <input
              type="text"
              value={content}
              onChange={(e) => setContent(e.target.value)}
              required
              placeholder="IP address or domain name"
              className="w-full px-3 py-2 bg-[#0d1117] border border-gray-700 rounded-lg text-gray-200 focus:outline-none focus:border-blue-500"
            />
          </div>
          {isPriorityRecord && (
            <div>
              <label className="block text-sm font-medium text-gray-300 mb-2">Priority</label>
              <input
                type="number"
                value={priority}
                onChange={(e) => setPriority(parseInt(e.target.value) || 0)}
                min="0"
                className="w-full px-3 py-2 bg-[#0d1117] border border-gray-700 rounded-lg text-gray-200 focus:outline-none focus:border-blue-500"
              />
            </div>
          )}

          <div className="bg-gray-900/40 border border-gray-700 rounded-lg p-4 space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-gray-300">Ingress Integration</span>
              <span className="text-xs text-gray-500">Optional</span>
            </div>
            <div className="flex flex-wrap gap-3">
              <label className={`flex items-start gap-2 px-3 py-2 border rounded-lg cursor-pointer transition-colors ${linkMode === 'none' ? 'border-blue-500/80 bg-blue-500/10' : 'border-gray-700 hover:border-gray-600'}`}>
                <input
                  type="radio"
                  name="link-mode"
                  value="none"
                  checked={linkMode === 'none'}
                  onChange={() => setLinkMode('none')}
                  className="mt-1"
                />
                <div>
                  <p className="text-sm text-gray-200 font-semibold">No ingress link</p>
                  <p className="text-xs text-gray-400">Manage DNS record independently.</p>
                </div>
              </label>
              <label className={`flex items-start gap-2 px-3 py-2 border rounded-lg cursor-pointer transition-colors ${linkMode === 'existing' ? 'border-blue-500/80 bg-blue-500/10' : 'border-gray-700 hover:border-gray-600'}`}>
                <input
                  type="radio"
                  name="link-mode"
                  value="existing"
                  checked={linkMode === 'existing'}
                  onChange={() => setLinkMode('existing')}
                  className="mt-1"
                  disabled={ingresses.length === 0}
                />
                <div>
                  <p className="text-sm text-gray-200 font-semibold">Link to existing ingress</p>
                  <p className="text-xs text-gray-400">Associate this record with an existing Kubernetes Ingress.</p>
                </div>
              </label>
              <label className={`flex items-start gap-2 px-3 py-2 border rounded-lg cursor-pointer transition-colors ${linkMode === 'new' ? 'border-blue-500/80 bg-blue-500/10' : 'border-gray-700 hover:border-gray-600'}`}>
                <input
                  type="radio"
                  name="link-mode"
                  value="new"
                  checked={linkMode === 'new'}
                  onChange={() => setLinkMode('new')}
                  className="mt-1"
                />
                <div>
                  <p className="text-sm text-gray-200 font-semibold">Create new ingress</p>
                  <p className="text-xs text-gray-400">Automatically create a Kubernetes Ingress for this host.</p>
                </div>
              </label>
            </div>

            {linkMode === 'existing' && (
              <div className="space-y-3">
                {ingresses.length === 0 ? (
                  <p className="text-xs text-gray-500">No ingresses found in the cluster.</p>
                ) : (
                  <>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-gray-300 mb-1">Namespace</label>
                        <select
                          value={existingNamespace}
                          onChange={(e) => setExistingNamespace(e.target.value)}
                          className="w-full px-3 py-2 bg-[#0d1117] border border-gray-700 rounded-lg text-gray-200 focus:outline-none focus:border-blue-500"
                        >
                          {ingressNamespaces.map((ns) => (
                            <option key={ns} value={ns}>
                              {ns}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-gray-300 mb-1">Ingress</label>
                        <select
                          value={existingIngressName}
                          onChange={(e) => setExistingIngressName(e.target.value)}
                          className="w-full px-3 py-2 bg-[#0d1117] border border-gray-700 rounded-lg text-gray-200 focus:outline-none focus:border-blue-500"
                        >
                          {availableIngresses.map((ing) => (
                            <option key={`${ing.namespace}-${ing.name}`} value={ing.name}>
                              {ing.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-gray-300 mb-1">Host</label>
                      {existingHostOptions.length > 0 ? (
                        <select
                          value={existingHost}
                          onChange={(e) => setExistingHost(e.target.value)}
                          className="w-full px-3 py-2 bg-[#0d1117] border border-gray-700 rounded-lg text-gray-200 focus:outline-none focus:border-blue-500"
                        >
                          {existingHostOptions.map((hostOption) => (
                            <option key={hostOption} value={hostOption}>
                              {hostOption}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <p className="text-xs text-gray-500">Selected ingress does not define hosts. Record name will be used as {derivedHost}.</p>
                      )}
                    </div>
                    {!existingHostMatchesZone && existingHost && (
                      <p className="text-xs text-yellow-400">
                        Selected host is outside of zone {zone.name}. DNS record will still be created for {derivedHost}.
                      </p>
                    )}
                  </>
                )}
              </div>
            )}

            {linkMode === 'new' && (
              <div className="space-y-3">
                <div className="bg-[#0d1117] border border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-400">
                  Host to be exposed via ingress: <span className="font-mono text-gray-200">{derivedHost}</span>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-gray-300 mb-1">Namespace</label>
                    {namespaces.length > 0 ? (
                      <select
                        value={newIngressNamespace}
                        onChange={(e) => setNewIngressNamespace(e.target.value)}
                        className="w-full px-3 py-2 bg-[#0d1117] border border-gray-700 rounded-lg text-gray-200 focus:outline-none focus:border-blue-500"
                      >
                        {namespaces.map((ns) => (
                          <option key={ns.name} value={ns.name}>
                            {ns.name}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type="text"
                        value={newIngressNamespace}
                        onChange={(e) => setNewIngressNamespace(e.target.value)}
                        className="w-full px-3 py-2 bg-[#0d1117] border border-gray-700 rounded-lg text-gray-200 focus:outline-none focus:border-blue-500"
                        placeholder="namespace"
                      />
                    )}
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-300 mb-1">Ingress Name</label>
                    <input
                      type="text"
                      value={newIngressName}
                      onChange={(e) => setNewIngressName(e.target.value)}
                      className="w-full px-3 py-2 bg-[#0d1117] border border-gray-700 rounded-lg text-gray-200 focus:outline-none focus:border-blue-500"
                      placeholder="my-ingress"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-gray-300 mb-1">Service Name</label>
                    <input
                      type="text"
                      value={newIngressServiceName}
                      onChange={(e) => setNewIngressServiceName(e.target.value)}
                      className="w-full px-3 py-2 bg-[#0d1117] border border-gray-700 rounded-lg text-gray-200 focus:outline-none focus:border-blue-500"
                      placeholder="backend-service"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-300 mb-1">Service Port</label>
                    <input
                      type="number"
                      value={newIngressServicePort}
                      onChange={(e) => setNewIngressServicePort(parseInt(e.target.value) || 80)}
                      className="w-full px-3 py-2 bg-[#0d1117] border border-gray-700 rounded-lg text-gray-200 focus:outline-none focus:border-blue-500"
                      min="1"
                      max="65535"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-300 mb-1">Path</label>
                  <input
                    type="text"
                    value={newIngressPath}
                    onChange={(e) => setNewIngressPath(e.target.value || '/')}
                    className="w-full px-3 py-2 bg-[#0d1117] border border-gray-700 rounded-lg text-gray-200 focus:outline-none focus:border-blue-500"
                    placeholder="/"
                  />
                  <p className="text-xs text-gray-500 mt-1">Incoming requests to this host will route to {newIngressServiceName || 'service'} on port {newIngressServicePort || 80}.</p>
                </div>
              </div>
            )}

            {linkMode === 'none' && record?.ingress && (
              <p className="text-xs text-gray-500">This record is currently linked to {record.ingress.namespace}/{record.ingress.name}. Saving will remove the association.</p>
            )}
          </div>

          {formError && (
            <div className="bg-red-500/10 border border-red-500/30 text-red-400 px-4 py-2 rounded">
              {formError}
            </div>
          )}

          <div className="flex gap-3 justify-end">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-gray-800 hover:bg-gray-700 text-gray-300 rounded-lg transition-colors"
              disabled={submitting}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors disabled:opacity-50"
            >
              {submitting ? 'Saving...' : isEdit ? 'Update' : 'Create'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

