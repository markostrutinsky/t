import { NetworkBridge as NetworkBridgeType } from '../../types/network';

interface NetworkBridgeProps {
  bridge: NetworkBridgeType;
  sourceX: number;
  sourceY: number;
  targetX: number;
  targetY: number;
}

export default function NetworkBridge({
  bridge,
  sourceX,
  sourceY,
  targetX,
  targetY,
}: NetworkBridgeProps) {
  const dx = targetX - sourceX;
  const dy = targetY - sourceY;
  const distance = Math.sqrt(dx * dx + dy * dy);

  const midX = (sourceX + targetX) / 2;
  const midY = (sourceY + targetY) / 2;

  const controlPoint1X = sourceX + dx * 0.3;
  const controlPoint1Y = sourceY;
  const controlPoint2X = targetX - dx * 0.3;
  const controlPoint2Y = targetY;

  const pathD = `M ${sourceX} ${sourceY} C ${controlPoint1X} ${controlPoint1Y}, ${controlPoint2X} ${controlPoint2Y}, ${targetX} ${targetY}`;

  const arrowSize = 10;
  const arrowX = targetX - (dx / distance) * 40;
  const arrowY = targetY - (dy / distance) * 40;
  const angle = Math.atan2(dy, dx) * (180 / Math.PI);

  return (
    <g>
      <defs>
        <filter id={`bridge-glow-${bridge.id}`}>
          <feGaussianBlur stdDeviation="3" result="coloredBlur" />
          <feMerge>
            <feMergeNode in="coloredBlur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      <path
        d={pathD}
        fill="none"
        stroke="#06b6d4"
        strokeWidth="3"
        opacity="0.4"
        filter={`url(#bridge-glow-${bridge.id})`}
      />

      <path
        d={pathD}
        fill="none"
        stroke="#06b6d4"
        strokeWidth="2"
        opacity="0.8"
        strokeDasharray="8,4"
      />

      <polygon
        points={`0,-${arrowSize / 2} ${arrowSize},0 0,${arrowSize / 2}`}
        fill="#06b6d4"
        opacity="0.9"
        filter={`url(#bridge-glow-${bridge.id})`}
        transform={`translate(${arrowX}, ${arrowY}) rotate(${angle})`}
      />

      {bridge.label && (
        <g>
          <rect
            x={midX - 30}
            y={midY - 10}
            width="60"
            height="20"
            fill="#0f172a"
            stroke="#06b6d4"
            strokeWidth="1"
            rx="3"
            opacity="0.9"
          />
          <text
            x={midX}
            y={midY + 4}
            textAnchor="middle"
            fontSize="10"
            fill="#06b6d4"
            fontFamily="monospace"
          >
            {bridge.label}
          </text>
        </g>
      )}
    </g>
  );
}

