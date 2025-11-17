import { useState, useEffect } from 'react'
import { cloudflareApi, CloudflareConfig, CloudflareZone, CloudflareDNSRecord, CreateCloudflareConfigRequest, UpdateCloudflareConfigRequest, CreateDNSRecordRequest, UpdateDNSRecordRequest } from '../api/client'
import { Loader2, RefreshCw, Plus, ExternalLink, Shield, Globe, Server, Eye, EyeOff, Edit, Trash2 } from 'lucide-react'

export default function CloudflareIntegration() {
  const [configs, setConfigs] = useState<CloudflareConfig[]>([])
  const [selectedConfig, setSelectedConfig] = useState<string | null>(null)
  const [zones, setZones] = useState<CloudflareZone[]>([])
  const [selectedZone, setSelectedZone] = useState<string | null>(null)
  const [dnsRecords, setDnsRecords] = useState<CloudflareDNSRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [loadingZones, setLoadingZones] = useState(false)
  const [loadingRecords, setLoadingRecords] = useState(false)
  const [showAddModal, setShowAddModal] = useState(false)
  const [editingConfig, setEditingConfig] = useState<CloudflareConfig | null>(null)
  const [showAddDnsModal, setShowAddDnsModal] = useState(false)
  const [editingDnsRecord, setEditingDnsRecord] = useState<CloudflareDNSRecord | null>(null)

  useEffect(() => {
    fetchConfigs()
  }, [])

  useEffect(() => {
    if (selectedConfig) {
      fetchZones(selectedConfig)
    }
  }, [selectedConfig])

  useEffect(() => {
    if (selectedConfig && selectedZone) {
      fetchDNSRecords(selectedConfig, selectedZone)
    }
  }, [selectedConfig, selectedZone])

  const fetchConfigs = async () => {
    try {
      setLoading(true)
      const response = await cloudflareApi.getConfigs()
      setConfigs(response.data.configs)
      if (response.data.configs.length > 0 && !selectedConfig) {
        setSelectedConfig(response.data.configs[0].id)
      }
    } catch (err) {
      console.error('Error fetching Cloudflare configs:', err)
    } finally {
      setLoading(false)
    }
  }

  const fetchZones = async (configId: string) => {
    try {
      setLoadingZones(true)
      const response = await cloudflareApi.getZones(configId)
      setZones(response.data.zones)
      if (response.data.zones.length > 0 && !selectedZone) {
        setSelectedZone(response.data.zones[0].id)
      }
    } catch (err: any) {
      console.error('Error fetching zones:', err)
      alert(err.response?.data?.error || 'Failed to fetch zones. Please check your API token.')
    } finally {
      setLoadingZones(false)
    }
  }

  const fetchDNSRecords = async (configId: string, zoneId: string) => {
    try {
      setLoadingRecords(true)
      const response = await cloudflareApi.getDNSRecords(zoneId, configId)
      setDnsRecords(response.data.records)
    } catch (err: any) {
      console.error('Error fetching DNS records:', err)
      alert(err.response?.data?.error || 'Failed to fetch DNS records.')
    } finally {
      setLoadingRecords(false)
    }
  }

  const handleAddConfig = async (data: CreateCloudflareConfigRequest | UpdateCloudflareConfigRequest) => {
    try {
      const createData = data as CreateCloudflareConfigRequest
      if (!createData.apiToken) {
        alert('API Token is required')
        return
      }
      await cloudflareApi.createConfig(createData)
      await fetchConfigs()
      setShowAddModal(false)
    } catch (err: any) {
      alert(err.response?.data?.error || 'Failed to create Cloudflare config')
    }
  }

  const handleUpdateConfig = async (id: string, data: CreateCloudflareConfigRequest | UpdateCloudflareConfigRequest) => {
    try {
      const updateData = data as UpdateCloudflareConfigRequest
      await cloudflareApi.updateConfig(id, updateData)
      await fetchConfigs()
      setEditingConfig(null)
    } catch (err: any) {
      alert(err.response?.data?.error || 'Failed to update Cloudflare config')
    }
  }

  const handleDeleteConfig = async (id: string) => {
    if (!confirm('Are you sure you want to delete this Cloudflare configuration?')) {
      return
    }
    try {
      await cloudflareApi.deleteConfig(id)
      await fetchConfigs()
      if (selectedConfig === id) {
        setSelectedConfig(null)
        setSelectedZone(null)
        setZones([])
        setDnsRecords([])
      }
    } catch (err: any) {
      alert(err.response?.data?.error || 'Failed to delete Cloudflare config')
    }
  }

  const handleAddDnsRecord = async (data: CreateDNSRecordRequest | UpdateDNSRecordRequest) => {
    if (!selectedZone || !selectedConfig) return
    try {
      const createData = data as CreateDNSRecordRequest
      await cloudflareApi.createDNSRecord(selectedZone, selectedConfig, createData)
      await fetchDNSRecords(selectedConfig, selectedZone)
      setShowAddDnsModal(false)
    } catch (err: any) {
      alert(err.response?.data?.error || 'Failed to create DNS record')
    }
  }

  const handleUpdateDnsRecord = async (recordId: string, data: CreateDNSRecordRequest | UpdateDNSRecordRequest) => {
    if (!selectedZone || !selectedConfig) return
    try {
      const updateData = data as UpdateDNSRecordRequest
      await cloudflareApi.updateDNSRecord(selectedZone, recordId, selectedConfig, updateData)
      await fetchDNSRecords(selectedConfig, selectedZone)
      setEditingDnsRecord(null)
    } catch (err: any) {
      alert(err.response?.data?.error || 'Failed to update DNS record')
    }
  }

  const handleDeleteDnsRecord = async (recordId: string) => {
    if (!confirm('Are you sure you want to delete this DNS record?')) {
      return
    }
    if (!selectedZone || !selectedConfig) return
    try {
      await cloudflareApi.deleteDNSRecord(selectedZone, recordId, selectedConfig)
      await fetchDNSRecords(selectedConfig, selectedZone)
    } catch (err: any) {
      alert(err.response?.data?.error || 'Failed to delete DNS record')
    }
  }

  const getStatusColor = (status: string) => {
    switch (status.toLowerCase()) {
      case 'active':
        return 'bg-green-500/20 text-green-400'
      case 'pending':
        return 'bg-yellow-500/20 text-yellow-400'
      case 'initializing':
        return 'bg-blue-500/20 text-blue-400'
      default:
        return 'bg-gray-500/20 text-gray-400'
    }
  }

  const getRecordTypeColor = (type: string) => {
    switch (type.toUpperCase()) {
      case 'A':
        return 'bg-blue-500/20 text-blue-400'
      case 'AAAA':
        return 'bg-purple-500/20 text-purple-400'
      case 'CNAME':
        return 'bg-green-500/20 text-green-400'
      case 'MX':
        return 'bg-yellow-500/20 text-yellow-400'
      case 'TXT':
        return 'bg-orange-500/20 text-orange-400'
      default:
        return 'bg-gray-500/20 text-gray-400'
    }
  }

  if (loading) {
    return (
      <div className="flex justify-center items-center h-full">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="w-8 h-8 text-blue-500 animate-spin" />
          <p className="text-gray-400">Loading Cloudflare configurations...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-100 mb-2">Cloudflare Integration</h1>
          <p className="text-sm text-gray-400">Manage Cloudflare DNS zones and records</p>
        </div>
        <button
          onClick={() => setShowAddModal(true)}
          className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors"
        >
          <Plus className="w-4 h-4" />
          Add Configuration
        </button>
      </div>

      {configs.length === 0 ? (
        <div className="bg-[#161b22] border border-gray-800 rounded-lg p-8 text-center">
          <Shield className="w-12 h-12 text-gray-600 mx-auto mb-4" />
          <p className="text-gray-400 mb-4">No Cloudflare configurations found</p>
          <button
            onClick={() => setShowAddModal(true)}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors"
          >
            Add Configuration
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
          {/* Configurations Sidebar */}
          <div className="lg:col-span-1">
            <div className="bg-[#161b22] border border-gray-800 rounded-lg p-4">
              <h2 className="text-lg font-semibold text-gray-100 mb-4">Configurations</h2>
              <div className="space-y-2">
                {configs.map((config) => (
                  <div
                    key={config.id}
                    className={`w-full rounded-lg transition-colors ${
                      selectedConfig === config.id
                        ? 'bg-blue-600/20 border border-blue-600/30'
                        : 'bg-gray-800/50 border border-gray-800'
                    }`}
                  >
                    <button
                      onClick={() => {
                        setSelectedConfig(config.id)
                        setSelectedZone(null)
                        setDnsRecords([])
                      }}
                      className={`w-full text-left px-3 py-2 rounded-lg transition-colors ${
                        selectedConfig === config.id
                          ? 'text-blue-400'
                          : 'text-gray-300 hover:bg-gray-800'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-medium">{config.name}</span>
                        {config.enabled && (
                          <span className="w-2 h-2 bg-green-400 rounded-full"></span>
                        )}
                      </div>
                      {config.description && (
                        <p className="text-xs text-gray-500 mt-1 truncate">{config.description}</p>
                      )}
                    </button>
                    <div className="flex items-center gap-2 px-3 pb-2">
                      <button
                        onClick={(e) => {
                          e.stopPropagation()
                          setEditingConfig(config)
                        }}
                        className="flex-1 flex items-center justify-center gap-1 px-2 py-1 text-xs bg-blue-600/20 hover:bg-blue-600/30 text-blue-400 rounded transition-colors"
                        title="Edit Configuration"
                      >
                        <Edit className="w-3 h-3" />
                        Edit
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation()
                          handleDeleteConfig(config.id)
                        }}
                        className="flex-1 flex items-center justify-center gap-1 px-2 py-1 text-xs bg-red-600/20 hover:bg-red-600/30 text-red-400 rounded transition-colors"
                        title="Delete Configuration"
                      >
                        <Trash2 className="w-3 h-3" />
                        Delete
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Zones and DNS Records */}
          <div className="lg:col-span-3 space-y-6">
            {selectedConfig ? (
              <>
                {/* Zones Section */}
                <div className="bg-[#161b22] border border-gray-800 rounded-lg p-6">
                  <div className="flex items-center justify-between mb-4">
                    <h2 className="text-lg font-semibold text-gray-100 flex items-center gap-2">
                      <Globe className="w-5 h-5" />
                      Zones
                    </h2>
                    <button
                      onClick={() => fetchZones(selectedConfig)}
                      disabled={loadingZones}
                      className="flex items-center gap-2 px-3 py-2 bg-gray-800 hover:bg-gray-700 text-gray-300 rounded-lg transition-colors disabled:opacity-50"
                    >
                      <RefreshCw className={`w-4 h-4 ${loadingZones ? 'animate-spin' : ''}`} />
                      Refresh
                    </button>
                  </div>

                  {loadingZones ? (
                    <div className="flex justify-center py-8">
                      <Loader2 className="w-6 h-6 text-blue-500 animate-spin" />
                    </div>
                  ) : zones.length === 0 ? (
                    <p className="text-gray-400 text-center py-8">No zones found</p>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {zones.map((zone) => (
                        <div
                          key={zone.id}
                          onClick={() => setSelectedZone(zone.id)}
                          className={`p-4 rounded-lg border cursor-pointer transition-all ${
                            selectedZone === zone.id
                              ? 'border-blue-500 bg-blue-500/10'
                              : 'border-gray-800 bg-gray-900/50 hover:border-gray-700'
                          }`}
                        >
                          <div className="flex items-start justify-between mb-2">
                            <div className="flex-1">
                              <h3 className="font-semibold text-gray-100 mb-1">{zone.name}</h3>
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className={`text-xs px-2 py-1 rounded-full ${getStatusColor(zone.status)}`}>
                                  {zone.status}
                                </span>
                                <span className="text-xs text-gray-500">{zone.plan}</span>
                              </div>
                            </div>
                            <ExternalLink className="w-4 h-4 text-gray-400" />
                          </div>
                          {zone.nameServers && zone.nameServers.length > 0 && (
                            <div className="mt-3 pt-3 border-t border-gray-800">
                              <p className="text-xs text-gray-500 mb-1">Name Servers:</p>
                              <div className="space-y-1">
                                {zone.nameServers.slice(0, 2).map((ns, idx) => (
                                  <p key={idx} className="text-xs font-mono text-gray-400">{ns}</p>
                                ))}
                                {zone.nameServers.length > 2 && (
                                  <p className="text-xs text-gray-500">+{zone.nameServers.length - 2} more</p>
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* DNS Records Section */}
                {selectedZone && (
                  <div className="bg-[#161b22] border border-gray-800 rounded-lg p-6">
                    <div className="flex items-center justify-between mb-4">
                      <h2 className="text-lg font-semibold text-gray-100 flex items-center gap-2">
                        <Server className="w-5 h-5" />
                        DNS Records
                        {selectedZone && (
                          <span className="text-sm text-gray-400 font-normal">
                            ({zones.find(z => z.id === selectedZone)?.name})
                          </span>
                        )}
                      </h2>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => setShowAddDnsModal(true)}
                          disabled={!selectedZone}
                          className="flex items-center gap-2 px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          <Plus className="w-4 h-4" />
                          Add Record
                        </button>
                        <button
                          onClick={() => selectedZone && selectedConfig && fetchDNSRecords(selectedConfig, selectedZone)}
                          disabled={loadingRecords}
                          className="flex items-center gap-2 px-3 py-2 bg-gray-800 hover:bg-gray-700 text-gray-300 rounded-lg transition-colors disabled:opacity-50"
                        >
                          <RefreshCw className={`w-4 h-4 ${loadingRecords ? 'animate-spin' : ''}`} />
                          Refresh
                        </button>
                      </div>
                    </div>

                    {loadingRecords ? (
                      <div className="flex justify-center py-8">
                        <Loader2 className="w-6 h-6 text-blue-500 animate-spin" />
                      </div>
                    ) : dnsRecords.length === 0 ? (
                      <p className="text-gray-400 text-center py-8">No DNS records found</p>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full">
                          <thead>
                            <tr className="border-b border-gray-800">
                              <th className="text-left py-3 px-4 text-sm font-semibold text-gray-300">Type</th>
                              <th className="text-left py-3 px-4 text-sm font-semibold text-gray-300">Name</th>
                              <th className="text-left py-3 px-4 text-sm font-semibold text-gray-300">Content</th>
                              <th className="text-left py-3 px-4 text-sm font-semibold text-gray-300">TTL</th>
                              <th className="text-left py-3 px-4 text-sm font-semibold text-gray-300">Proxied</th>
                              <th className="text-right py-3 px-4 text-sm font-semibold text-gray-300">Actions</th>
                            </tr>
                          </thead>
                          <tbody>
                            {dnsRecords.map((record) => (
                              <tr key={record.id} className="border-b border-gray-800/50 hover:bg-gray-900/50">
                                <td className="py-3 px-4">
                                  <span className={`text-xs px-2 py-1 rounded-full ${getRecordTypeColor(record.type)}`}>
                                    {record.type}
                                  </span>
                                </td>
                                <td className="py-3 px-4">
                                  <span className="text-sm text-gray-200 font-mono">{record.name}</span>
                                </td>
                                <td className="py-3 px-4">
                                  <span className="text-sm text-gray-300 font-mono">{record.content}</span>
                                </td>
                                <td className="py-3 px-4">
                                  <span className="text-sm text-gray-400">
                                    {record.ttl === 1 ? 'Auto' : `${record.ttl}s`}
                                  </span>
                                </td>
                                <td className="py-3 px-4">
                                  {record.proxied ? (
                                    <span className="text-xs px-2 py-1 rounded-full bg-orange-500/20 text-orange-400">
                                      Yes
                                    </span>
                                  ) : (
                                    <span className="text-xs px-2 py-1 rounded-full bg-gray-500/20 text-gray-400">
                                      No
                                    </span>
                                  )}
                                </td>
                                <td className="py-3 px-4">
                                  <div className="flex items-center justify-end gap-2">
                                    <button
                                      onClick={() => setEditingDnsRecord(record)}
                                      className="p-1.5 text-blue-400 hover:text-blue-300 hover:bg-blue-500/10 rounded transition-colors"
                                      title="Edit DNS Record"
                                    >
                                      <Edit className="w-4 h-4" />
                                    </button>
                                    <button
                                      onClick={() => handleDeleteDnsRecord(record.id)}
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
                )}
              </>
            ) : (
              <div className="bg-[#161b22] border border-gray-800 rounded-lg p-8 text-center">
                <p className="text-gray-400">Select a configuration to view zones</p>
              </div>
            )}
          </div>
        </div>
      )}

      {showAddModal && (
        <CloudflareConfigModal
          onClose={() => setShowAddModal(false)}
          onSave={handleAddConfig}
        />
      )}

      {editingConfig && (
        <CloudflareConfigModal
          config={editingConfig}
          onClose={() => setEditingConfig(null)}
          onSave={(data) => handleUpdateConfig(editingConfig.id, data)}
        />
      )}

      {showAddDnsModal && selectedZone && selectedConfig && (
        <CloudflareDnsRecordModal
          zoneId={selectedZone}
          configId={selectedConfig}
          onClose={() => setShowAddDnsModal(false)}
          onSave={handleAddDnsRecord}
        />
      )}

      {editingDnsRecord && selectedZone && selectedConfig && (
        <CloudflareDnsRecordModal
          record={editingDnsRecord}
          zoneId={selectedZone}
          configId={selectedConfig}
          onClose={() => setEditingDnsRecord(null)}
          onSave={(data) => handleUpdateDnsRecord(editingDnsRecord.id, data)}
        />
      )}
    </div>
  )
}

// Cloudflare Config Modal
function CloudflareConfigModal({ 
  config, 
  onClose, 
  onSave 
}: { 
  config?: CloudflareConfig
  onClose: () => void
  onSave: (data: CreateCloudflareConfigRequest | UpdateCloudflareConfigRequest) => void | Promise<void>
}) {
  const [name, setName] = useState(config?.name || '')
  const [apiToken, setApiToken] = useState('')
  const [zoneId, setZoneId] = useState(config?.zoneId || '')
  const [enabled, setEnabled] = useState(config?.enabled ?? true)
  const [description, setDescription] = useState(config?.description || '')
  const [showToken, setShowToken] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (config) {
      await onSave({ name, apiToken: apiToken || undefined, zoneId: zoneId || undefined, enabled, description: description || undefined })
    } else {
      if (!apiToken) {
        alert('API Token is required')
        return
      }
      await onSave({ name, apiToken, zoneId: zoneId || undefined, enabled, description: description || undefined })
    }
  }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
      <div className="bg-[#161b22] border border-gray-800 rounded-lg p-6 max-w-md w-full mx-4">
        <h3 className="text-lg font-semibold text-gray-100 mb-4">
          {config ? 'Edit Cloudflare Configuration' : 'Add Cloudflare Configuration'}
        </h3>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-2">Name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              className="w-full px-3 py-2 bg-[#0d1117] border border-gray-700 rounded-lg text-gray-200 focus:outline-none focus:border-blue-500"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-2">API Token</label>
            <div className="relative">
              <input
                type={showToken ? 'text' : 'password'}
                value={apiToken}
                onChange={(e) => setApiToken(e.target.value)}
                required={!config}
                placeholder={config ? 'Leave empty to keep current' : ''}
                className="w-full px-3 py-2 bg-[#0d1117] border border-gray-700 rounded-lg text-gray-200 focus:outline-none focus:border-blue-500 pr-10"
              />
              <button
                type="button"
                onClick={() => setShowToken(!showToken)}
                className="absolute right-2 top-1/2 transform -translate-y-1/2 text-gray-400 hover:text-gray-300"
              >
                {showToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            <p className="text-xs text-gray-500 mt-1">
              Get your API token from <a href="https://dash.cloudflare.com/profile/api-tokens" target="_blank" rel="noopener noreferrer" className="text-blue-400 hover:underline">Cloudflare Dashboard</a>
            </p>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-2">Zone ID (Optional)</label>
            <input
              type="text"
              value={zoneId}
              onChange={(e) => setZoneId(e.target.value)}
              className="w-full px-3 py-2 bg-[#0d1117] border border-gray-700 rounded-lg text-gray-200 focus:outline-none focus:border-blue-500"
              placeholder="Auto-detect if not provided"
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
              {config ? 'Update' : 'Create'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

// Cloudflare DNS Record Modal
function CloudflareDnsRecordModal({
  record,
  zoneId: _zoneId,
  configId: _configId,
  onClose,
  onSave
}: {
  record?: CloudflareDNSRecord
  zoneId: string
  configId: string
  onClose: () => void
  onSave: (data: CreateDNSRecordRequest | UpdateDNSRecordRequest) => void | Promise<void>
}) {
  const [type, setType] = useState(record?.type || 'A')
  const [name, setName] = useState(record?.name || '')
  const [content, setContent] = useState(record?.content || '')
  const [ttl, setTtl] = useState(record?.ttl || 1)
  const [proxied, setProxied] = useState(record?.proxied ?? false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (record) {
      await onSave({ type, name, content, ttl, proxied })
    } else {
      await onSave({ type, name, content, ttl, proxied })
    }
  }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
      <div className="bg-[#161b22] border border-gray-800 rounded-lg p-6 max-w-md w-full mx-4">
        <h3 className="text-lg font-semibold text-gray-100 mb-4">
          {record ? 'Edit DNS Record' : 'Add DNS Record'}
        </h3>
        <form onSubmit={handleSubmit} className="space-y-4">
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
            <label className="block text-sm font-medium text-gray-300 mb-2">Name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              placeholder="example.com or subdomain.example.com"
              className="w-full px-3 py-2 bg-[#0d1117] border border-gray-700 rounded-lg text-gray-200 focus:outline-none focus:border-blue-500"
            />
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
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-2">TTL (seconds, 1 for Auto)</label>
            <input
              type="number"
              value={ttl}
              onChange={(e) => setTtl(parseInt(e.target.value) || 1)}
              required
              min="1"
              className="w-full px-3 py-2 bg-[#0d1117] border border-gray-700 rounded-lg text-gray-200 focus:outline-none focus:border-blue-500"
            />
          </div>
          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              id="proxied"
              checked={proxied}
              onChange={(e) => setProxied(e.target.checked)}
              className="w-4 h-4 text-blue-600 bg-[#0d1117] border-gray-700 rounded focus:ring-blue-500"
            />
            <label htmlFor="proxied" className="text-sm text-gray-300">Proxied (Cloudflare proxy)</label>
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
              {record ? 'Update' : 'Create'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

