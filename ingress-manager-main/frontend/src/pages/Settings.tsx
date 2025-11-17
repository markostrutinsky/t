import { useState, useEffect } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { 
  Users, Settings as SettingsIcon, Server, Cloud, 
  Database, Key, Bell, Shield,
  Plus, Edit, Trash2, Eye, EyeOff
} from 'lucide-react'
import { apiTokenApi, APIToken, CreateTokenRequest, clusterApi, ClusterConfig, CreateClusterRequest, cloudflareApi, CloudflareConfig, CreateCloudflareConfigRequest, UpdateCloudflareConfigRequest, CloudflareZone, issuerApi, Issuer, CreateIssuerRequest } from '../api/client'

type Tab = 'users' | 'projects' | 'clusters' | 'api' | 'cloud' | 'logging' | 'general' | 'cert-manager'

export default function Settings() {
  const { tab } = useParams<{ tab?: string }>()
  const navigate = useNavigate()
  const [activeTab, setActiveTab] = useState<Tab>((tab as Tab) || 'general')

  useEffect(() => {
    if (tab && ['users', 'projects', 'clusters', 'api', 'cloud', 'logging', 'general', 'cert-manager'].includes(tab)) {
      setActiveTab(tab as Tab)
    }
  }, [tab])

  const handleTabChange = (newTab: Tab) => {
    setActiveTab(newTab)
    navigate(`/settings/${newTab}`)
  }

  const tabs = [
    { id: 'general' as Tab, label: 'General', icon: SettingsIcon },
    { id: 'users' as Tab, label: 'Users', icon: Users },
    { id: 'projects' as Tab, label: 'Projects', icon: Database },
    { id: 'clusters' as Tab, label: 'Clusters', icon: Server },
    { id: 'api' as Tab, label: 'API Tokens', icon: Key },
    { id: 'cloud' as Tab, label: 'Cloud Integrations', icon: Cloud },
    { id: 'cert-manager' as Tab, label: 'Cert Manager', icon: Shield },
    { id: 'logging' as Tab, label: 'Logging', icon: Bell },
  ]

  return (
    <div className="max-w-7xl mx-auto">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-100 mb-2">Settings</h1>
        <p className="text-gray-400">Manage your application settings and integrations</p>
      </div>

      <div className="flex gap-6">
        {/* Sidebar Navigation */}
        <div className="w-64 flex-shrink-0">
          <div className="bg-[#161b22] border border-gray-800 rounded-lg p-2">
            <nav className="space-y-1">
              {tabs.map((tab) => {
                const Icon = tab.icon
                return (
                  <button
                    key={tab.id}
                    onClick={() => handleTabChange(tab.id)}
                    className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-colors ${
                      activeTab === tab.id
                        ? 'bg-blue-600 text-white'
                        : 'text-gray-300 hover:bg-gray-800 hover:text-white'
                    }`}
                  >
                    <Icon className="w-5 h-5" />
                    <span className="font-medium">{tab.label}</span>
                  </button>
                )
              })}
            </nav>
          </div>
        </div>

        {/* Content Area */}
        <div className="flex-1">
          <div className="bg-[#161b22] border border-gray-800 rounded-lg p-6">
            {activeTab === 'general' && <GeneralSettings />}
            {activeTab === 'users' && <UsersSettings />}
            {activeTab === 'projects' && <ProjectsSettings />}
            {activeTab === 'clusters' && <ClustersSettings />}
            {activeTab === 'api' && <APISettings />}
            {activeTab === 'cloud' && <CloudSettings />}
            {activeTab === 'cert-manager' && <CertManagerSettings />}
            {activeTab === 'logging' && <LoggingSettings />}
          </div>
        </div>
      </div>
    </div>
  )
}

// General Settings Component
function GeneralSettings() {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold text-gray-100 mb-4">General Settings</h2>
        
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-2">
              Application Name
            </label>
            <input
              type="text"
              defaultValue="IngressHub"
              className="w-full px-4 py-2 bg-[#0d1117] border border-gray-800 rounded-lg text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-300 mb-2">
              Default Namespace
            </label>
            <input
              type="text"
              placeholder="default"
              className="w-full px-4 py-2 bg-[#0d1117] border border-gray-800 rounded-lg text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-300 mb-2">
              Timezone
            </label>
            <select className="w-full px-4 py-2 bg-[#0d1117] border border-gray-800 rounded-lg text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-600">
              <option>UTC</option>
              <option>Europe/Kiev</option>
              <option>America/New_York</option>
            </select>
          </div>

          <div className="flex items-center justify-between pt-4 border-t border-gray-800">
            <div>
              <h3 className="text-sm font-medium text-gray-300">Enable Notifications</h3>
              <p className="text-xs text-gray-500">Get notified about important events</p>
            </div>
            <label className="relative inline-flex items-center cursor-pointer">
              <input type="checkbox" className="sr-only peer" defaultChecked />
              <div className="w-11 h-6 bg-gray-700 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-blue-800 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600"></div>
            </label>
          </div>
        </div>
      </div>
    </div>
  )
}

// Users Settings Component
function UsersSettings() {

  // Mock users data
  const [users] = useState([
    { id: 1, name: 'Admin User', email: 'admin@example.com', role: 'Admin', status: 'Active' },
    { id: 2, name: 'John Doe', email: 'john@example.com', role: 'User', status: 'Active' },
    { id: 3, name: 'Jane Smith', email: 'jane@example.com', role: 'Viewer', status: 'Inactive' },
  ])

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-semibold text-gray-100 mb-2">User Management</h2>
          <p className="text-sm text-gray-400">Manage users and their permissions</p>
        </div>
        <button
          onClick={() => {}}
          className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors"
        >
          <Plus className="w-4 h-4" />
          Add User
        </button>
      </div>

      <div className="border border-gray-800 rounded-lg overflow-hidden">
        <table className="w-full">
          <thead className="bg-[#0d1117] border-b border-gray-800">
            <tr>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase tracking-wider">Name</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase tracking-wider">Email</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase tracking-wider">Role</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase tracking-wider">Status</th>
              <th className="px-6 py-3 text-right text-xs font-medium text-gray-400 uppercase tracking-wider">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-800">
            {users.map((user) => (
              <tr key={user.id} className="hover:bg-[#0d1117] transition-colors">
                <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-300">{user.name}</td>
                <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-300">{user.email}</td>
                <td className="px-6 py-4 whitespace-nowrap">
                  <span className={`px-2 py-1 text-xs rounded-full ${
                    user.role === 'Admin' ? 'bg-purple-500/20 text-purple-400' :
                    user.role === 'User' ? 'bg-blue-500/20 text-blue-400' :
                    'bg-gray-500/20 text-gray-400'
                  }`}>
                    {user.role}
                  </span>
                </td>
                <td className="px-6 py-4 whitespace-nowrap">
                  <span className={`px-2 py-1 text-xs rounded-full ${
                    user.status === 'Active' ? 'bg-green-500/20 text-green-400' : 'bg-red-500/20 text-red-400'
                  }`}>
                    {user.status}
                  </span>
                </td>
                <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                  <div className="flex items-center justify-end gap-2">
                    <button className="text-blue-400 hover:text-blue-300">
                      <Edit className="w-4 h-4" />
                    </button>
                    <button className="text-red-400 hover:text-red-300">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

// Projects Settings Component
function ProjectsSettings() {
  const [projects] = useState([
    { id: 1, name: 'Production', namespace: 'production', resources: 45, status: 'Active' },
    { id: 2, name: 'Staging', namespace: 'staging', resources: 23, status: 'Active' },
    { id: 3, name: 'Development', namespace: 'dev', resources: 12, status: 'Active' },
  ])

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-semibold text-gray-100 mb-2">Projects</h2>
          <p className="text-sm text-gray-400">Manage your Kubernetes projects and namespaces</p>
        </div>
        <button className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors">
          <Plus className="w-4 h-4" />
          New Project
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {projects.map((project) => (
          <div key={project.id} className="bg-[#0d1117] border border-gray-800 rounded-lg p-4 hover:border-gray-700 transition-colors">
            <div className="flex items-start justify-between mb-3">
              <h3 className="text-lg font-semibold text-gray-100">{project.name}</h3>
              <span className="px-2 py-1 text-xs bg-green-500/20 text-green-400 rounded-full">{project.status}</span>
            </div>
            <div className="space-y-2 text-sm text-gray-400">
              <div className="flex items-center justify-between">
                <span>Namespace:</span>
                <span className="text-gray-300">{project.namespace}</span>
              </div>
              <div className="flex items-center justify-between">
                <span>Resources:</span>
                <span className="text-gray-300">{project.resources}</span>
              </div>
            </div>
            <div className="mt-4 flex gap-2">
              <button className="flex-1 px-3 py-2 bg-gray-800 hover:bg-gray-700 text-gray-300 rounded text-sm transition-colors">
                <Edit className="w-4 h-4 inline mr-1" />
                Edit
              </button>
              <button className="flex-1 px-3 py-2 bg-gray-800 hover:bg-gray-700 text-gray-300 rounded text-sm transition-colors">
                View
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

// Clusters Settings Component
function ClustersSettings() {
  const [clusters, setClusters] = useState<ClusterConfig[]>([])
  const [loading, setLoading] = useState(true)
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [clusterName, setClusterName] = useState('')
  const [clusterEndpoint, setClusterEndpoint] = useState('')
  const [clusterDescription, setClusterDescription] = useState('')
  const [kubeconfig, setKubeconfig] = useState('')
  const [useInCluster, setUseInCluster] = useState(false)

  useEffect(() => {
    loadClusters()
  }, [])

  const loadClusters = async () => {
    try {
      setLoading(true)
      const response = await clusterApi.list()
      setClusters(response.data.clusters || [])
      // Update localStorage
      if (response.data.current) {
        localStorage.setItem('selected-cluster-id', response.data.current)
      }
    } catch (err) {
      console.error('Failed to load clusters:', err)
    } finally {
      setLoading(false)
    }
  }

  const handleCreateCluster = async () => {
    try {
      let kubeconfigData = kubeconfig
      if (!useInCluster && !kubeconfigData) {
        alert('Please provide kubeconfig or select in-cluster config')
        return
      }

      // If kubeconfig is provided as plain text, encode it
      if (kubeconfigData && !kubeconfigData.startsWith('LS0t')) {
        // Check if it's already base64 encoded
        try {
          atob(kubeconfigData)
          // It's already base64
        } catch {
          // Not base64, encode it
          kubeconfigData = btoa(kubeconfigData)
        }
      }

      const req: CreateClusterRequest = {
        name: clusterName || 'New Cluster',
        kubeconfig: useInCluster ? '' : kubeconfigData,
        endpoint: clusterEndpoint || undefined,
        description: clusterDescription || undefined,
        inCluster: useInCluster,
      }
      
      await clusterApi.create(req)
      setShowCreateModal(false)
      setClusterName('')
      setClusterEndpoint('')
      setClusterDescription('')
      setKubeconfig('')
      setUseInCluster(false)
      await loadClusters()
    } catch (err: any) {
      console.error('Failed to create cluster:', err)
      alert(err.response?.data?.error || 'Failed to create cluster. Please try again.')
    }
  }

  const handleSwitchCluster = async (id: string) => {
    try {
      await clusterApi.switch(id)
      await loadClusters()
      // Reload page to apply cluster context
      window.location.reload()
    } catch (err) {
      console.error('Failed to switch cluster:', err)
      alert('Failed to switch cluster. Please try again.')
    }
  }

  const handleDeleteCluster = async (id: string) => {
    if (confirm('Are you sure you want to delete this cluster? This action cannot be undone.')) {
      try {
        await clusterApi.delete(id)
        await loadClusters()
      } catch (err: any) {
        console.error('Failed to delete cluster:', err)
        alert(err.response?.data?.error || 'Failed to delete cluster. Please try again.')
      }
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-semibold text-gray-100 mb-2">Kubernetes Clusters</h2>
          <p className="text-sm text-gray-400">Manage cluster connections and credentials</p>
        </div>
        <button
          onClick={() => setShowCreateModal(true)}
          className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors"
        >
          <Plus className="w-4 h-4" />
          Add Cluster
        </button>
      </div>

      {/* Create Cluster Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-[#161b22] border border-gray-800 rounded-lg p-6 max-w-2xl w-full mx-4 max-h-[90vh] overflow-y-auto">
            <h3 className="text-lg font-semibold text-gray-100 mb-4">Add Cluster</h3>
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-300 mb-2">
                  <input
                    type="checkbox"
                    checked={useInCluster}
                    onChange={(e) => setUseInCluster(e.target.checked)}
                    className="mr-2"
                  />
                  Use in-cluster configuration (current cluster)
                </label>
              </div>
              
              <div>
                <label className="block text-sm font-medium text-gray-300 mb-2">Cluster Name</label>
                <input
                  type="text"
                  placeholder="e.g., Production Cluster"
                  value={clusterName}
                  onChange={(e) => setClusterName(e.target.value)}
                  className="w-full px-4 py-2 bg-[#0d1117] border border-gray-800 rounded-lg text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              {!useInCluster && (
                <>
                  <div>
                    <label className="block text-sm font-medium text-gray-300 mb-2">Kubeconfig (Base64 encoded)</label>
                    <textarea
                      placeholder="Paste your kubeconfig here (will be base64 encoded if not already)"
                      value={kubeconfig}
                      onChange={(e) => setKubeconfig(e.target.value)}
                      rows={8}
                      className="w-full px-4 py-2 bg-[#0d1117] border border-gray-800 rounded-lg text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-600 font-mono text-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-300 mb-2">API Endpoint (optional)</label>
                    <input
                      type="text"
                      placeholder="https://api.example.com"
                      value={clusterEndpoint}
                      onChange={(e) => setClusterEndpoint(e.target.value)}
                      className="w-full px-4 py-2 bg-[#0d1117] border border-gray-800 rounded-lg text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                </>
              )}

              <div>
                <label className="block text-sm font-medium text-gray-300 mb-2">Description (optional)</label>
                <input
                  type="text"
                  placeholder="Cluster description"
                  value={clusterDescription}
                  onChange={(e) => setClusterDescription(e.target.value)}
                  className="w-full px-4 py-2 bg-[#0d1117] border border-gray-800 rounded-lg text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="flex gap-2">
                <button
                  onClick={() => {
                    setShowCreateModal(false)
                    setClusterName('')
                    setClusterEndpoint('')
                    setClusterDescription('')
                    setKubeconfig('')
                    setUseInCluster(false)
                  }}
                  className="flex-1 px-4 py-2 bg-gray-800 hover:bg-gray-700 text-gray-300 rounded-lg transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={handleCreateCluster}
                  className="flex-1 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors"
                >
                  Create
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Clusters List */}
      {loading ? (
        <div className="flex justify-center items-center py-12">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
        </div>
      ) : (
        <div className="space-y-4">
          {clusters.length === 0 ? (
            <div className="text-center py-12 text-gray-400">
              <p>No clusters configured. Add your first cluster to get started.</p>
            </div>
          ) : (
            clusters.map((cluster) => (
              <div key={cluster.id} className={`bg-[#0d1117] border rounded-lg p-4 ${cluster.isActive ? 'border-blue-600 border-2' : 'border-gray-800'}`}>
                <div className="flex items-start justify-between mb-4">
                  <div className="flex-1">
                    <div className="flex items-center gap-3 mb-2">
                      <h3 className="text-lg font-semibold text-gray-100">{cluster.name}</h3>
                      {cluster.isActive && (
                        <span className="px-2 py-1 text-xs bg-blue-500/20 text-blue-400 rounded-full">Active</span>
                      )}
                      {cluster.inCluster && (
                        <span className="px-2 py-1 text-xs bg-green-500/20 text-green-400 rounded-full">In-Cluster</span>
                      )}
                    </div>
                    {cluster.description && (
                      <p className="text-sm text-gray-400 mb-2">{cluster.description}</p>
                    )}
                    {cluster.endpoint && (
                      <p className="text-xs text-gray-500 font-mono">{cluster.endpoint}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    {!cluster.isActive && (
                      <button
                        onClick={() => handleSwitchCluster(cluster.id)}
                        className="px-3 py-1 bg-blue-600 hover:bg-blue-700 text-white text-sm rounded transition-colors"
                      >
                        Switch
                      </button>
                    )}
                    <button
                      onClick={() => handleDeleteCluster(cluster.id)}
                      className="text-red-400 hover:text-red-300"
                      title="Delete"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  )
}

// API Tokens Settings Component
function APISettings() {
  const [tokens, setTokens] = useState<APIToken[]>([])
  const [loading, setLoading] = useState(true)
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [tokenName, setTokenName] = useState('')
  const [selectedScopes, setSelectedScopes] = useState<string[]>(['ingresses:read', 'ingresses:write', 'certificates:read'])
  const [newToken, setNewToken] = useState<{name: string, fullToken?: string} | null>(null)
  const [showToken, setShowToken] = useState<string | null>(null)

  useEffect(() => {
    loadTokens()
  }, [])

  const loadTokens = async () => {
    try {
      setLoading(true)
      const response = await apiTokenApi.list()
      setTokens(response.data.tokens || [])
    } catch (err) {
      console.error('Failed to load tokens:', err)
    } finally {
      setLoading(false)
    }
  }

  const handleCreateToken = async () => {
    try {
      const req: CreateTokenRequest = {
        name: tokenName || 'New Token',
        scopes: selectedScopes.length > 0 ? selectedScopes : undefined,
      }
      const response = await apiTokenApi.create(req)
      setNewToken({ name: response.data.token.name, fullToken: response.data.fullToken })
      setShowCreateModal(false)
      setTokenName('')
      setSelectedScopes(['ingresses:read', 'ingresses:write', 'certificates:read'])
      await loadTokens()
    } catch (err) {
      console.error('Failed to create token:', err)
      alert('Failed to create token. Please try again.')
    }
  }

  const handleDeleteToken = async (id: string) => {
    if (confirm('Are you sure you want to delete this token?')) {
      try {
        await apiTokenApi.delete(id)
        await loadTokens()
      } catch (err) {
        console.error('Failed to delete token:', err)
        alert('Failed to delete token. Please try again.')
      }
    }
  }

  const handleRevokeToken = async (id: string) => {
    try {
      await apiTokenApi.revoke(id)
      await loadTokens()
    } catch (err) {
      console.error('Failed to revoke token:', err)
      alert('Failed to revoke token. Please try again.')
    }
  }

  const toggleScope = (scope: string) => {
    if (selectedScopes.includes(scope)) {
      setSelectedScopes(selectedScopes.filter(s => s !== scope))
    } else {
      setSelectedScopes([...selectedScopes, scope])
    }
  }

  const formatDate = (dateStr: string | null | undefined) => {
    if (!dateStr) return 'Never'
    return new Date(dateStr).toLocaleString()
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-semibold text-gray-100 mb-2">API Tokens</h2>
          <p className="text-sm text-gray-400">Generate tokens for external API access</p>
        </div>
        <button
          onClick={() => setShowCreateModal(true)}
          className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors"
        >
          <Plus className="w-4 h-4" />
          Generate Token
        </button>
      </div>

      {/* New Token Display Modal */}
      {newToken && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-[#161b22] border border-gray-800 rounded-lg p-6 max-w-md w-full mx-4">
            <h3 className="text-lg font-semibold text-gray-100 mb-4">Token Created</h3>
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-300 mb-2">Token Name</label>
                <input
                  type="text"
                  value={newToken.name}
                  onChange={(e) => setNewToken({ ...newToken, name: e.target.value })}
                  className="w-full px-4 py-2 bg-[#0d1117] border border-gray-800 rounded-lg text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-300 mb-2">Your API Token</label>
                <div className="relative">
                  <input
                    type={showToken === newToken.fullToken ? "text" : "password"}
                    value={newToken.fullToken || ''}
                    readOnly
                    className="w-full px-4 py-2 bg-[#0d1117] border border-gray-800 rounded-lg text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-600 pr-10 font-mono text-sm"
                  />
                  <button
                    onClick={() => setShowToken(showToken === newToken.fullToken ? null : newToken.fullToken || null)}
                    className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400 hover:text-gray-300"
                  >
                    {showToken === newToken.fullToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <p className="mt-2 text-xs text-yellow-400 bg-yellow-500/10 border border-yellow-500/30 rounded p-2">
                  ⚠️ Save this token now! You won't be able to see it again.
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => {
                    navigator.clipboard.writeText(newToken.fullToken || '')
                  }}
                  className="flex-1 px-4 py-2 bg-gray-800 hover:bg-gray-700 text-gray-300 rounded-lg transition-colors"
                >
                  Copy Token
                </button>
                <button
                  onClick={() => setNewToken(null)}
                  className="flex-1 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Create Token Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-[#161b22] border border-gray-800 rounded-lg p-6 max-w-md w-full mx-4">
            <h3 className="text-lg font-semibold text-gray-100 mb-4">Create API Token</h3>
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-300 mb-2">Token Name</label>
                <input
                  type="text"
                  placeholder="e.g., CRM Integration"
                  value={tokenName}
                  onChange={(e) => setTokenName(e.target.value)}
                  className="w-full px-4 py-2 bg-[#0d1117] border border-gray-800 rounded-lg text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-300 mb-2">Scopes</label>
                <div className="space-y-2">
                  {['ingresses:read', 'ingresses:write', 'certificates:read', 'certificates:write', 'domains:read', 'domains:write', '*'].map(scope => (
                    <label key={scope} className="flex items-center gap-2 text-sm text-gray-300">
                      <input 
                        type="checkbox" 
                        checked={selectedScopes.includes(scope)}
                        onChange={() => toggleScope(scope)}
                        className="rounded" 
                      />
                      <span>{scope}</span>
                    </label>
                  ))}
                </div>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => {
                    setShowCreateModal(false)
                    setTokenName('')
                    setSelectedScopes(['ingresses:read', 'ingresses:write', 'certificates:read'])
                  }}
                  className="flex-1 px-4 py-2 bg-gray-800 hover:bg-gray-700 text-gray-300 rounded-lg transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={handleCreateToken}
                  className="flex-1 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors"
                >
                  Generate
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tokens List */}
      {loading ? (
        <div className="flex justify-center items-center py-12">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
        </div>
      ) : (
        <div className="border border-gray-800 rounded-lg overflow-hidden">
          <table className="w-full">
            <thead className="bg-[#0d1117] border-b border-gray-800">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase tracking-wider">Name</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase tracking-wider">Token</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase tracking-wider">Scopes</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase tracking-wider">Last Used</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase tracking-wider">Status</th>
                <th className="px-6 py-3 text-right text-xs font-medium text-gray-400 uppercase tracking-wider">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-800">
              {tokens.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-8 text-center text-gray-400">
                    No API tokens found. Create one to get started.
                  </td>
                </tr>
              ) : (
                tokens.map((token) => (
                  <tr key={token.id} className="hover:bg-[#0d1117] transition-colors">
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-300">{token.name}</td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <code className="text-xs text-gray-400 bg-gray-800 px-2 py-1 rounded">{token.tokenPrefix}</code>
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex flex-wrap gap-1">
                        {token.scopes.slice(0, 2).map((scope: string) => (
                          <span key={scope} className="text-xs bg-blue-500/20 text-blue-400 px-2 py-1 rounded">
                            {scope}
                          </span>
                        ))}
                        {token.scopes.length > 2 && (
                          <span className="text-xs text-gray-500">+{token.scopes.length - 2}</span>
                        )}
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-400">{formatDate(token.lastUsedAt)}</td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <span className={`px-2 py-1 text-xs rounded-full ${
                        token.active ? 'bg-green-500/20 text-green-400' : 'bg-red-500/20 text-red-400'
                      }`}>
                        {token.active ? 'Active' : 'Revoked'}
                      </span>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                      <div className="flex items-center justify-end gap-2">
                        {token.active && (
                          <button
                            onClick={() => handleRevokeToken(token.id)}
                            className="text-yellow-400 hover:text-yellow-300"
                            title="Revoke"
                          >
                            <EyeOff className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          onClick={() => handleDeleteToken(token.id)}
                          className="text-red-400 hover:text-red-300"
                          title="Delete"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* API Documentation */}
      <div className="bg-[#0d1117] border border-gray-800 rounded-lg p-6">
        <h3 className="text-lg font-semibold text-gray-100 mb-4">API Usage</h3>
        <div className="space-y-4 text-sm text-gray-400">
          <div>
            <p className="text-gray-300 mb-2">Use your API token in the Authorization header:</p>
            <code className="block bg-gray-900 px-4 py-2 rounded text-xs text-gray-300">
              Authorization: Bearer ing_your_token_here
            </code>
          </div>
          <div>
            <p className="text-gray-300 mb-2">Example with curl:</p>
            <code className="block bg-gray-900 px-4 py-2 rounded text-xs text-gray-300 whitespace-pre-wrap">
{`curl -H "Authorization: Bearer ing_your_token_here" \\
  https://your-domain.com/api/v1/ingresses`}
            </code>
          </div>
        </div>
      </div>
    </div>
  )
}

// Cloud Settings Component
function CloudSettings() {
  const [configs, setConfigs] = useState<CloudflareConfig[]>([])
  const [loading, setLoading] = useState(true)
  const [showAddModal, setShowAddModal] = useState(false)
  const [editingConfig, setEditingConfig] = useState<CloudflareConfig | null>(null)
  const [selectedConfig, setSelectedConfig] = useState<string | null>(null)
  const [zones, setZones] = useState<CloudflareZone[]>([])
  const [loadingZones, setLoadingZones] = useState(false)

  useEffect(() => {
    fetchConfigs()
  }, [])

  const fetchConfigs = async () => {
    try {
      setLoading(true)
      const response = await cloudflareApi.getConfigs()
      setConfigs(response.data.configs)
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
    } catch (err) {
      console.error('Error fetching zones:', err)
      alert('Failed to fetch zones. Please check your API token.')
    } finally {
      setLoadingZones(false)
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
    } catch (err: any) {
      alert(err.response?.data?.error || 'Failed to delete Cloudflare config')
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-semibold text-gray-100 mb-2">Cloudflare Integration</h2>
          <p className="text-sm text-gray-400">Manage Cloudflare DNS records and zones</p>
        </div>
        <button
          onClick={() => setShowAddModal(true)}
          className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors"
        >
          <Plus className="w-4 h-4" />
          Add Configuration
        </button>
      </div>

      {loading ? (
        <div className="flex justify-center py-8">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
        </div>
      ) : configs.length === 0 ? (
        <div className="bg-[#0d1117] border border-gray-800 rounded-lg p-8 text-center">
          <p className="text-gray-400 mb-4">No Cloudflare configurations found</p>
          <button
            onClick={() => setShowAddModal(true)}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors"
          >
            Add Configuration
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {configs.map((config) => (
            <div key={config.id} className="bg-[#0d1117] border border-gray-800 rounded-lg p-4">
              <div className="flex items-start justify-between mb-4">
                <div className="flex-1">
                  <div className="flex items-center gap-3 mb-2">
                    <h3 className="text-lg font-semibold text-gray-100">{config.name}</h3>
                    <span className={`text-xs px-2 py-1 rounded-full ${
                      config.enabled 
                        ? 'bg-green-500/20 text-green-400' 
                        : 'bg-gray-500/20 text-gray-400'
                    }`}>
                      {config.enabled ? 'Enabled' : 'Disabled'}
                    </span>
                  </div>
                  {config.description && (
                    <p className="text-sm text-gray-400 mb-2">{config.description}</p>
                  )}
                  {config.zoneId && (
                    <p className="text-xs text-gray-500">Zone ID: {config.zoneId}</p>
                  )}
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={() => {
                      setSelectedConfig(config.id)
                      fetchZones(config.id)
                    }}
                    className="px-3 py-2 bg-gray-800 hover:bg-gray-700 text-gray-300 rounded text-sm transition-colors"
                  >
                    View Zones
                  </button>
                  <button
                    onClick={() => setEditingConfig(config)}
                    className="px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded text-sm transition-colors"
                  >
                    Edit
                  </button>
                  <button
                    onClick={() => handleDeleteConfig(config.id)}
                    className="px-3 py-2 bg-red-600 hover:bg-red-700 text-white rounded text-sm transition-colors"
                  >
                    Delete
                  </button>
                </div>
              </div>

              {selectedConfig === config.id && (
                <div className="mt-4 pt-4 border-t border-gray-800">
                  <h4 className="text-sm font-semibold text-gray-300 mb-3">Zones</h4>
                  {loadingZones ? (
                    <div className="flex justify-center py-4">
                      <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-blue-600"></div>
                    </div>
                  ) : zones.length === 0 ? (
                    <p className="text-sm text-gray-400">No zones found</p>
                  ) : (
                    <div className="space-y-2">
                      {zones.map((zone) => (
                        <div key={zone.id} className="bg-gray-900 rounded p-3 flex items-center justify-between">
                          <div>
                            <p className="text-sm font-medium text-gray-200">{zone.name}</p>
                            <p className="text-xs text-gray-400">Status: {zone.status} | Plan: {zone.plan}</p>
                          </div>
                          <button
                            onClick={() => window.open(`/cloudflare/zones/${zone.id}?configId=${config.id}`, '_blank')}
                            className="px-3 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded text-xs transition-colors"
                          >
                            View DNS
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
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

// Logging Settings Component
function LoggingSettings() {
  const loggingSystems = [
    { id: 'loki', name: 'Loki', description: 'Grafana Loki log aggregation system', status: 'Connected' },
    { id: 'elasticsearch', name: 'Elasticsearch', description: 'Elasticsearch and Kibana stack', status: 'Not Connected' },
    { id: 'datadog', name: 'Datadog', description: 'Datadog logging and monitoring', status: 'Not Connected' },
    { id: 'splunk', name: 'Splunk', description: 'Splunk Enterprise logging', status: 'Not Connected' },
  ]

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold text-gray-100 mb-4">Logging Systems</h2>
        <p className="text-sm text-gray-400 mb-6">Configure external logging systems for log aggregation and analysis</p>
      </div>

      <div className="space-y-4">
        {loggingSystems.map((system) => (
          <div key={system.id} className="bg-[#0d1117] border border-gray-800 rounded-lg p-4">
            <div className="flex items-start justify-between">
              <div className="flex-1">
                <div className="flex items-center gap-3 mb-2">
                  <h3 className="text-lg font-semibold text-gray-100">{system.name}</h3>
                  <span className={`text-xs px-2 py-1 rounded-full ${
                    system.status === 'Connected' 
                      ? 'bg-green-500/20 text-green-400' 
                      : 'bg-gray-500/20 text-gray-400'
                  }`}>
                    {system.status}
                  </span>
                </div>
                <p className="text-sm text-gray-400">{system.description}</p>
              </div>
              <div className="flex gap-2">
                <button className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded text-sm transition-colors">
                  {system.status === 'Connected' ? 'Configure' : 'Connect'}
                </button>
                {system.status === 'Connected' && (
                  <button className="px-4 py-2 bg-gray-800 hover:bg-gray-700 text-gray-300 rounded text-sm transition-colors">
                    Disconnect
                  </button>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

// Cert Manager Settings Component
function CertManagerSettings() {
  const [clusterIssuers, setClusterIssuers] = useState<Issuer[]>([])
  const [issuers, setIssuers] = useState<Issuer[]>([])
  const [loading, setLoading] = useState(true)
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [editingIssuer, setEditingIssuer] = useState<Issuer | null>(null)
  const [activeTab, setActiveTab] = useState<'clusterissuers' | 'issuers'>('clusterissuers')

  useEffect(() => {
    loadIssuers()
  }, [activeTab])

  const loadIssuers = async () => {
    try {
      setLoading(true)
      const [clusterIssuersRes, issuersRes] = await Promise.all([
        issuerApi.getClusterIssuers(true),
        issuerApi.getAll(undefined, true)
      ])
      setClusterIssuers(clusterIssuersRes.data || [])
      setIssuers(issuersRes.data || [])
    } catch (err) {
      console.error('Failed to load issuers:', err)
    } finally {
      setLoading(false)
    }
  }

  const handleDelete = async (issuer: Issuer) => {
    if (!confirm(`Are you sure you want to delete ${issuer.kind} "${issuer.name}"?`)) {
      return
    }
    try {
      await issuerApi.delete(issuer.kind, issuer.namespace || '', issuer.name)
      await loadIssuers()
    } catch (err: any) {
      alert(err.response?.data?.error || 'Failed to delete issuer')
    }
  }

  const handleEdit = (issuer: Issuer) => {
    setEditingIssuer(issuer)
    setShowCreateModal(true)
  }

  const currentIssuers = activeTab === 'clusterissuers' ? clusterIssuers : issuers

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-semibold text-gray-100 mb-2">Cert Manager Issuers</h2>
          <p className="text-sm text-gray-400">Manage Let's Encrypt and other certificate issuers</p>
        </div>
        <button
          onClick={() => {
            setEditingIssuer(null)
            setShowCreateModal(true)
          }}
          className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors"
        >
          <Plus className="w-4 h-4" />
          Add Issuer
        </button>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 border-b border-gray-800">
        <button
          onClick={() => setActiveTab('clusterissuers')}
          className={`px-4 py-2 font-medium transition-colors ${
            activeTab === 'clusterissuers'
              ? 'text-blue-400 border-b-2 border-blue-400'
              : 'text-gray-400 hover:text-gray-300'
          }`}
        >
          ClusterIssuers ({clusterIssuers.length})
        </button>
        <button
          onClick={() => setActiveTab('issuers')}
          className={`px-4 py-2 font-medium transition-colors ${
            activeTab === 'issuers'
              ? 'text-blue-400 border-b-2 border-blue-400'
              : 'text-gray-400 hover:text-gray-300'
          }`}
        >
          Issuers ({issuers.length})
        </button>
      </div>

      {/* Issuers List */}
      {loading ? (
        <div className="flex justify-center items-center py-12">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
        </div>
      ) : (
        <div className="space-y-4">
          {currentIssuers.length === 0 ? (
            <div className="text-center py-12 text-gray-400">
              <p>No {activeTab} found. Create your first issuer to get started.</p>
            </div>
          ) : (
            currentIssuers.map((issuer) => (
              <div key={`${issuer.kind}-${issuer.name}`} className="bg-[#0d1117] border border-gray-800 rounded-lg p-4">
                <div className="flex items-start justify-between mb-3">
                  <div className="flex-1">
                    <div className="flex items-center gap-3 mb-2">
                      <h3 className="text-lg font-semibold text-gray-100">{issuer.name}</h3>
                      <span className="px-2 py-1 text-xs bg-blue-500/20 text-blue-400 rounded-full">
                        {issuer.kind}
                      </span>
                      {issuer.namespace && (
                        <span className="px-2 py-1 text-xs bg-gray-500/20 text-gray-400 rounded-full">
                          {issuer.namespace}
                        </span>
                      )}
                      {issuer.status?.conditions?.[0]?.status === 'True' && (
                        <span className="px-2 py-1 text-xs bg-green-500/20 text-green-400 rounded-full">
                          Ready
                        </span>
                      )}
                    </div>
                    {issuer.spec?.acme && (
                      <div className="text-sm text-gray-400 space-y-1">
                        <p>Type: ACME</p>
                        {issuer.spec.acme.server && (
                          <p className="text-xs font-mono">{issuer.spec.acme.server}</p>
                        )}
                        {issuer.spec.acme.email && (
                          <p>Email: {issuer.spec.acme.email}</p>
                        )}
                      </div>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <button
                      onClick={() => handleEdit(issuer)}
                      className="px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded text-sm transition-colors"
                    >
                      <Edit className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => handleDelete(issuer)}
                      className="px-3 py-2 bg-red-600 hover:bg-red-700 text-white rounded text-sm transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Create/Edit Modal */}
      {showCreateModal && (
        <IssuerModal
          issuer={editingIssuer}
          onClose={() => {
            setShowCreateModal(false)
            setEditingIssuer(null)
          }}
          onSave={async (data) => {
            try {
              if (editingIssuer) {
                await issuerApi.update(editingIssuer.kind, editingIssuer.namespace || '', editingIssuer.name, { spec: data.spec })
              } else {
                await issuerApi.create(data)
              }
              setShowCreateModal(false)
              setEditingIssuer(null)
              await loadIssuers()
            } catch (err: any) {
              alert(err.response?.data?.error || 'Failed to save issuer')
            }
          }}
        />
      )}
    </div>
  )
}

// Issuer Modal Component
function IssuerModal({
  issuer,
  onClose,
  onSave
}: {
  issuer: Issuer | null
  onClose: () => void
  onSave: (data: CreateIssuerRequest) => Promise<void>
}) {
  const [name, setName] = useState(issuer?.name || '')
  const [kind, setKind] = useState<'Issuer' | 'ClusterIssuer'>(issuer?.kind === 'ClusterIssuer' ? 'ClusterIssuer' : 'Issuer')
  const [namespace, setNamespace] = useState(issuer?.namespace || '')
  const [specJson, setSpecJson] = useState(JSON.stringify(issuer?.spec || {
    acme: {
      server: 'https://acme-v02.api.letsencrypt.org/directory',
      email: '',
      privateKeySecretRef: {
        name: ''
      },
      solvers: [{
        http01: {
          ingress: {
            ingressClassName: 'nginx'
          }
        }
      }]
    }
  }, null, 2))

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    try {
      const spec = JSON.parse(specJson)
      await onSave({
        name,
        kind,
        namespace: kind === 'ClusterIssuer' ? undefined : namespace,
        spec
      })
    } catch (err: any) {
      alert('Invalid JSON: ' + err.message)
    }
  }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
      <div className="bg-[#161b22] border border-gray-800 rounded-lg p-6 max-w-3xl w-full mx-4 max-h-[90vh] overflow-y-auto">
        <h3 className="text-lg font-semibold text-gray-100 mb-4">
          {issuer ? 'Edit Issuer' : 'Create Issuer'}
        </h3>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-2">Name *</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              className="w-full px-4 py-2 bg-[#0d1117] border border-gray-800 rounded-lg text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-2">Kind *</label>
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value as 'Issuer' | 'ClusterIssuer')}
              required
              className="w-full px-4 py-2 bg-[#0d1117] border border-gray-800 rounded-lg text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="ClusterIssuer">ClusterIssuer</option>
              <option value="Issuer">Issuer</option>
            </select>
          </div>
          {kind === 'Issuer' && (
            <div>
              <label className="block text-sm font-medium text-gray-300 mb-2">Namespace *</label>
              <input
                type="text"
                value={namespace}
                onChange={(e) => setNamespace(e.target.value)}
                required
                className="w-full px-4 py-2 bg-[#0d1117] border border-gray-800 rounded-lg text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          )}
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-2">Spec (JSON) *</label>
            <textarea
              value={specJson}
              onChange={(e) => setSpecJson(e.target.value)}
              required
              rows={20}
              className="w-full px-4 py-2 bg-[#0d1117] border border-gray-800 rounded-lg text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-600 font-mono text-sm"
            />
            <p className="text-xs text-gray-500 mt-1">
              Enter the issuer spec as JSON. For Let's Encrypt, include acme configuration with solvers.
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 px-4 py-2 bg-gray-800 hover:bg-gray-700 text-gray-300 rounded-lg transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="flex-1 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors"
            >
              {issuer ? 'Update' : 'Create'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

