import { NetworkEdge as NetworkEdgeType } from '../../types/network';

interface NetworkEdgeProps {
  edge: NetworkEdgeType;
  sourceX: number;
  sourceY: number;
  targetX: number;
  targetY: number;
}

export default function NetworkEdge({
  edge,
  sourceX,
  sourceY,
  targetX,
  targetY,
}: NetworkEdgeProps) {
  const getEdgeColor = () => {
    switch (edge.type) {
      case 'https':
        return { stroke: '#10b981', name: 'HTTPS' };
      case 'http':
        return { stroke: '#3b82f6', name: 'HTTP' };
      case 'ssh':
        return { stroke: '#8b5cf6', name: 'SSH' };
      case 'database':
        return { stroke: '#f59e0b', name: 'Database' };
      case 'tcp':
        return { stroke: '#6366f1', name: 'TCP' };
      case 'udp':
        return { stroke: '#ec4899', name: 'UDP' };
      default:
        return { stroke: '#6b7280', name: 'Unknown' };
    }
  };

  const dx = targetX - sourceX;
  const dy = targetY - sourceY;
  const distance = Math.sqrt(dx * dx + dy * dy);

  const arrowSize = 8;
  const offset = 35;
  const arrowX = targetX - (dx / distance) * offset;
  const arrowY = targetY - (dy / distance) * offset;
  const angle = Math.atan2(dy, dx) * (180 / Math.PI);

  const color = getEdgeColor();

  return (
    <g className="group">
      <defs>
        <filter id={`glow-${edge.id}`}>
          <feGaussianBlur stdDeviation="1.5" result="coloredBlur" />
          <feMerge>
            <feMergeNode in="coloredBlur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      <line
        x1={sourceX}
        y1={sourceY}
        x2={targetX}
        y2={targetY}
        stroke={color.stroke}
        strokeWidth="2"
        opacity="0.4"
        className="group-hover:opacity-80 transition-opacity"
      />

      {!edge.bidirectional && (
        <polygon
          points={`0,-${arrowSize / 2} ${arrowSize},0 0,${arrowSize / 2}`}
          fill={color.stroke}
          opacity="0.6"
          className="group-hover:opacity-100 transition-opacity"
          transform={`translate(${arrowX}, ${arrowY}) rotate(${angle})`}
        />
      )}

      {edge.label && (
        <text
          x={(sourceX + targetX) / 2}
          y={(sourceY + targetY) / 2}
          fill="#9ca3af"
          fontSize="10"
          textAnchor="middle"
          className="opacity-0 group-hover:opacity-100 transition-opacity"
        >
          {edge.label}
        </text>
      )}
    </g>
  );
}

