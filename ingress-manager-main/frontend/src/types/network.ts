export interface NetworkNode {
  id: string;
  name: string;
  type: 'router' | 'server' | 'database' | 'switch' | 'firewall' | 'loadbalancer' | 'storage' | 'external' | 'ingress' | 'service' | 'pod';
  status: 'healthy' | 'degraded' | 'error' | 'pending';
  metadata: {
    ip?: string;
    port?: string;
    cpu?: string;
    memory?: string;
  };
  x?: number;
  y?: number;
}

export interface NetworkCluster {
  id: string;
  name: string;
  type: 'datacenter' | 'network' | 'remote';
  nodes: NetworkNode[];
  x: number;
  y: number;
  width: number;
  height: number;
  collapsed?: boolean;
}

export interface NetworkBridge {
  id: string;
  sourceCluster: string;
  targetCluster: string;
  sourceNode?: string;
  targetNode?: string;
  label?: string;
}

export interface NetworkEdge {
  id: string;
  source: string;
  target: string;
  type: 'http' | 'https' | 'ssh' | 'database' | 'tcp' | 'udp';
  bidirectional?: boolean;
  label?: string;
}

export interface NetworkGraph {
  clusters: NetworkCluster[];
  bridges: NetworkBridge[];
  edges?: NetworkEdge[];
}

