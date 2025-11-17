import { useEffect, useState } from 'react'
import { networkApi, NetworkTopology } from '../api/client'
import { NetworkGraph, NetworkNode, NetworkCluster, NetworkBridge, NetworkEdge } from '../types/network'
import NetworkMapComponent from '../components/NetworkMap/NetworkMap'
import { Loader2, RefreshCw, Filter } from 'lucide-react'

// Convert API topology to NetworkGraph format
function convertTopologyToGraph(topology: NetworkTopology): NetworkGraph {
  // Group nodes by namespace
  const namespaceGroups = new Map<string, NetworkNode[]>()
  
  topology.nodes.forEach((node) => {
    if (!namespaceGroups.has(node.namespace)) {
      namespaceGroups.set(node.namespace, [])
    }
    namespaceGroups.get(node.namespace)!.push({
      id: node.id,
      name: node.name,
      type: mapNodeType(node.type),
      status: mapNodeStatus(node.status || 'pending'),
      metadata: {
        ip: node.ip,
        port: node.ports?.[0]?.port?.toString(),
      },
    })
  })

  // Create clusters from namespaces
  const clusters: NetworkCluster[] = []
  let x = 50
  let y = 50
  const clusterWidth = 400
  const clusterSpacing = 50

  namespaceGroups.forEach((nodes, namespace) => {
    const nodeCount = nodes.length
    const rows = Math.ceil(Math.sqrt(nodeCount))
    const clusterHeight = Math.max(200, rows * 100 + 100)

    clusters.push({
      id: `cluster-${namespace}`,
      name: `${namespace} (${nodeCount})`,
      type: namespace === 'default' ? 'datacenter' : 'network',
      nodes,
      x,
      y,
      width: clusterWidth,
      height: clusterHeight,
      collapsed: false,
    })

    y += clusterHeight + clusterSpacing
    if (y > 1000) {
      y = 50
      x += clusterWidth + clusterSpacing
    }
  })

  // Create bridges between clusters based on edges
  const bridges: NetworkBridge[] = []
  const clusterMap = new Map<string, string>() // nodeId -> clusterId
  
  clusters.forEach((cluster) => {
    cluster.nodes.forEach((node) => {
      clusterMap.set(node.id, cluster.id)
    })
  })

  topology.edges.forEach((edge) => {
    const sourceCluster = clusterMap.get(edge.from)
    const targetCluster = clusterMap.get(edge.to)
    
    if (sourceCluster && targetCluster && sourceCluster !== targetCluster) {
      // Check if bridge already exists
      const existingBridge = bridges.find(
        (b) => b.sourceCluster === sourceCluster && b.targetCluster === targetCluster
      )
      
      if (!existingBridge) {
        bridges.push({
          id: `bridge-${edge.id}`,
          sourceCluster,
          targetCluster,
          sourceNode: edge.from,
          targetNode: edge.to,
          label: edge.label || edge.protocol,
        })
      }
    }
  })

  // Convert edges
  const edges: NetworkEdge[] = topology.edges.map((edge) => ({
    id: edge.id,
    source: edge.from,
    target: edge.to,
    type: mapEdgeType(edge.protocol || 'tcp'),
    label: edge.label,
  }))

  return {
    clusters,
    bridges,
    edges,
  }
}

function mapNodeType(type: string): NetworkNode['type'] {
  switch (type) {
    case 'ingress':
      return 'router'
    case 'service':
      return 'server'
    case 'pod':
      return 'pod'
    default:
      return 'server'
  }
}

function mapNodeStatus(status: string): NetworkNode['status'] {
  switch (status.toLowerCase()) {
    case 'running':
    case 'active':
    case 'ready':
      return 'healthy'
    case 'pending':
      return 'pending'
    case 'error':
    case 'failed':
      return 'error'
    default:
      return 'degraded'
  }
}

function mapEdgeType(protocol: string): NetworkEdge['type'] {
  switch (protocol.toLowerCase()) {
    case 'https':
      return 'https'
    case 'http':
      return 'http'
    case 'ssh':
      return 'ssh'
    case 'tcp':
      return 'tcp'
    case 'udp':
      return 'udp'
    default:
      return 'tcp'
  }
}

export default function NetworkMap() {
  const [graph, setGraph] = useState<NetworkGraph | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [selectedNamespace, setSelectedNamespace] = useState<string>('')
  const [namespaces, setNamespaces] = useState<string[]>([])

  const fetchTopology = async (namespace?: string) => {
    try {
      setLoading(true)
      setError(null)
      const response = await networkApi.getTopology(namespace || undefined)
      
      // Convert to graph format
      const graphData = convertTopologyToGraph(response.data)
      setGraph(graphData)
      
      // Extract unique namespaces
      const uniqueNamespaces = Array.from(
        new Set(response.data.nodes.map((node) => node.namespace))
      ).sort()
      setNamespaces(uniqueNamespaces)
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to load network topology')
      console.error('Error fetching topology:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchTopology()
  }, [])

  const handleNamespaceFilter = (namespace: string) => {
    setSelectedNamespace(namespace)
    fetchTopology(namespace || undefined)
  }

  if (loading) {
    return (
      <div className="h-[calc(100vh-8rem)] flex items-center justify-center bg-[#0d1117] -m-6">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="w-8 h-8 text-blue-500 animate-spin" />
          <p className="text-gray-400">Loading network topology...</p>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="h-[calc(100vh-8rem)] flex items-center justify-center bg-[#0d1117] -m-6">
        <div className="bg-red-900/20 border border-red-500/50 rounded-lg p-4 max-w-md">
          <p className="text-red-400 mb-3">{error}</p>
          <button
            onClick={() => fetchTopology(selectedNamespace || undefined)}
            className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg text-sm transition-colors"
          >
            Retry
          </button>
        </div>
      </div>
    )
  }

  if (!graph) {
    return null
  }

  return (
    <div className="h-[calc(100vh-8rem)] flex flex-col bg-[#0d1117] -m-6">
      <div className="flex-shrink-0 p-6 border-b border-gray-800">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h1 className="text-2xl font-bold text-gray-100 mb-2">Network Map</h1>
            <p className="text-sm text-gray-400">
              Visual representation of your Kubernetes cluster network topology
            </p>
          </div>
          <div className="flex items-center gap-3">
            <div className="relative">
              <Filter className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-gray-400" />
              <select
                value={selectedNamespace}
                onChange={(e) => handleNamespaceFilter(e.target.value)}
                className="pl-10 pr-4 py-2 bg-[#161b22] border border-gray-700 rounded-lg text-gray-200 text-sm focus:outline-none focus:border-blue-500"
              >
                <option value="">All Namespaces</option>
                {namespaces.map((ns) => (
                  <option key={ns} value={ns}>
                    {ns}
                  </option>
                ))}
              </select>
            </div>
            <button
              onClick={() => fetchTopology(selectedNamespace || undefined)}
              disabled={loading}
              className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>
      </div>

      <div className="flex-1 relative overflow-hidden">
        <NetworkMapComponent graph={graph} />
      </div>
    </div>
  )
}
