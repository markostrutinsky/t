import { NetworkCluster as NetworkClusterType, NetworkEdge } from '../../types/network';
import NetworkNode from './NetworkNode';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { useRef, useEffect, useState } from 'react';

interface NetworkClusterProps {
  cluster: NetworkClusterType;
  onNodeClick: (nodeId: string) => void;
  onToggleCollapse?: (clusterId: string) => void;
  edges?: NetworkEdge[];
}

export default function NetworkCluster({ cluster, onNodeClick, onToggleCollapse, edges = [] }: NetworkClusterProps) {
  const gridRef = useRef<HTMLDivElement>(null);
  const [nodePositions, setNodePositions] = useState<Record<string, { x: number; y: number }>>({});

  useEffect(() => {
    if (!gridRef.current) return;

    const positions: Record<string, { x: number; y: number }> = {};
    const nodeElements = gridRef.current.querySelectorAll('[data-node-id]');

    nodeElements.forEach((element) => {
      const nodeId = element.getAttribute('data-node-id');
      if (!nodeId) return;

      const rect = element.getBoundingClientRect();
      const parentRect = gridRef.current!.getBoundingClientRect();

      positions[nodeId] = {
        x: rect.left - parentRect.left + rect.width / 2,
        y: rect.top - parentRect.top + rect.height / 2,
      };
    });

    setNodePositions(positions);
  }, [cluster.nodes, cluster.collapsed]);

  const getBorderColor = () => {
    switch (cluster.type) {
      case 'datacenter':
        return 'border-blue-500';
      case 'network':
        return 'border-cyan-500';
      case 'remote':
        return 'border-purple-500';
    }
  };

  const getEdgeColor = (type: string) => {
    switch (type) {
      case 'https':
        return '#10b981';
      case 'http':
        return '#3b82f6';
      case 'ssh':
        return '#8b5cf6';
      case 'database':
        return '#f59e0b';
      case 'tcp':
        return '#6366f1';
      case 'udp':
        return '#ec4899';
      default:
        return '#6b7280';
    }
  };

  const isCollapsed = cluster.collapsed || false;
  const gridCols = cluster.nodes.length <= 4 ? 'grid-cols-2' : 'grid-cols-4';

  const clusterNodeIds = new Set(cluster.nodes.map((n) => n.id));
  const internalEdges = edges.filter(
    (edge) => clusterNodeIds.has(edge.source) && clusterNodeIds.has(edge.target)
  );

  return (
    <div
      className={`absolute border-2 ${getBorderColor()} rounded-lg bg-gray-900 bg-opacity-40 backdrop-blur-sm transition-all`}
      style={{
        left: cluster.x,
        top: cluster.y,
        width: isCollapsed ? 'auto' : cluster.width,
        height: isCollapsed ? 'auto' : 'auto',
        minWidth: isCollapsed ? '200px' : cluster.width,
      }}
    >
      <div
        className={`px-3 py-2 ${!isCollapsed ? `border-b ${getBorderColor()}` : ''} bg-gray-800 bg-opacity-60 rounded-t-lg cursor-pointer hover:bg-opacity-80 transition-colors`}
        onClick={() => onToggleCollapse?.(cluster.id)}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <div className={`w-2 h-2 rounded-full ${
              cluster.type === 'datacenter' ? 'bg-blue-500' :
              cluster.type === 'network' ? 'bg-cyan-500' :
              'bg-purple-500'
            }`}></div>
            <span className="text-sm font-semibold text-gray-200">{cluster.name}</span>
          </div>
          <div className="flex items-center space-x-2">
            <span className="text-xs text-gray-400 uppercase">{cluster.type}</span>
            {isCollapsed ? (
              <ChevronDown className="w-4 h-4 text-gray-400" />
            ) : (
              <ChevronUp className="w-4 h-4 text-gray-400" />
            )}
          </div>
        </div>
      </div>

      {!isCollapsed && (
        <div className="p-4 relative">
          <svg
            className="absolute inset-0 pointer-events-none"
            style={{ width: '100%', height: '100%' }}
          >
            {internalEdges.map((edge) => {
              const sourcePos = nodePositions[edge.source];
              const targetPos = nodePositions[edge.target];

              if (!sourcePos || !targetPos) return null;

              const dx = targetPos.x - sourcePos.x;
              const dy = targetPos.y - sourcePos.y;
              const distance = Math.sqrt(dx * dx + dy * dy);
              const arrowSize = 6;
              const offset = 35;
              const arrowX = targetPos.x - (dx / distance) * offset;
              const arrowY = targetPos.y - (dy / distance) * offset;
              const angle = Math.atan2(dy, dx) * (180 / Math.PI);

              return (
                <g key={edge.id}>
                  <line
                    x1={sourcePos.x}
                    y1={sourcePos.y}
                    x2={targetPos.x}
                    y2={targetPos.y}
                    stroke={getEdgeColor(edge.type)}
                    strokeWidth="1.5"
                    opacity="0.4"
                  />
                  {!edge.bidirectional && (
                    <polygon
                      points={`0,-${arrowSize / 2} ${arrowSize},0 0,${arrowSize / 2}`}
                      fill={getEdgeColor(edge.type)}
                      opacity="0.6"
                      transform={`translate(${arrowX}, ${arrowY}) rotate(${angle})`}
                    />
                  )}
                </g>
              );
            })}
          </svg>

          <div ref={gridRef} className={`grid ${gridCols} gap-4 auto-rows-min relative`}>
            {cluster.nodes.map((node) => (
              <div key={node.id} data-node-id={node.id}>
                <NetworkNode
                  node={node}
                  onNodeClick={() => onNodeClick(node.id)}
                />
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

