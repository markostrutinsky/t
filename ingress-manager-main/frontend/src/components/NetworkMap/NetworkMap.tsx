import { useState, useRef } from 'react';
import { NetworkGraph } from '../../types/network';
import NetworkCluster from './NetworkCluster';
import NetworkBridge from './NetworkBridge';
import Controls from './Controls';

interface NetworkMapProps {
  graph: NetworkGraph;
}

export default function NetworkMap({ graph: initialGraph }: NetworkMapProps) {
  const [graph, setGraph] = useState(initialGraph);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  const containerRef = useRef<HTMLDivElement>(null);

  const handleToggleCollapse = (clusterId: string) => {
    setGraph((prev) => ({
      ...prev,
      clusters: prev.clusters.map((cluster) =>
        cluster.id === clusterId
          ? { ...cluster, collapsed: !cluster.collapsed }
          : cluster
      ),
    }));
  };

  const handleZoomIn = () => {
    setZoom((prev) => Math.min(prev + 0.1, 2));
  };

  const handleZoomOut = () => {
    setZoom((prev) => Math.max(prev - 0.1, 0.5));
  };

  const handleFitToScreen = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const handleReset = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.target === e.currentTarget) {
      setIsDragging(true);
      setDragStart({ x: e.clientX - pan.x, y: e.clientY - pan.y });
    }
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (isDragging) {
      setPan({
        x: e.clientX - dragStart.x,
        y: e.clientY - dragStart.y,
      });
    }
  };

  const handleMouseUp = () => {
    setIsDragging(false);
  };

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const delta = e.deltaY > 0 ? -0.05 : 0.05;
    setZoom((prev) => Math.max(0.5, Math.min(2, prev + delta)));
  };

  return (
    <div className="relative w-full h-full bg-gray-950 overflow-hidden">
      <svg
        className="absolute inset-0 w-full h-full"
        style={{ pointerEvents: 'none' }}
      >
        <defs>
          <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
            <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#1f2937" strokeWidth="0.5" />
          </pattern>
          <radialGradient id="bgGradient" cx="50%" cy="50%" r="50%">
            <stop offset="0%" style={{ stopColor: '#111827', stopOpacity: 1 }} />
            <stop offset="100%" style={{ stopColor: '#0f172a', stopOpacity: 1 }} />
          </radialGradient>
        </defs>
        <rect width="100%" height="100%" fill="url(#bgGradient)" />
        <rect width="100%" height="100%" fill="url(#grid)" />
      </svg>

      <Controls
        onZoomIn={handleZoomIn}
        onZoomOut={handleZoomOut}
        onFitToScreen={handleFitToScreen}
        onReset={handleReset}
        zoom={zoom}
      />

      <div
        ref={containerRef}
        className="w-full h-full cursor-grab active:cursor-grabbing"
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        onWheel={handleWheel}
      >
        <div
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transformOrigin: '0 0',
            transition: isDragging ? 'none' : 'transform 0.1s ease-out',
          }}
        >
          <svg
            className="absolute top-0 left-0 pointer-events-none"
            style={{ width: '100%', height: '100%', overflow: 'visible' }}
          >
            {graph.bridges.map((bridge) => {
              const sourceCluster = graph.clusters.find((c) => c.id === bridge.sourceCluster);
              const targetCluster = graph.clusters.find((c) => c.id === bridge.targetCluster);

              if (!sourceCluster || !targetCluster) return null;

              const sourceX = sourceCluster.x + sourceCluster.width / 2;
              const sourceY = sourceCluster.y + sourceCluster.height / 2;
              const targetX = targetCluster.x + targetCluster.width / 2;
              const targetY = targetCluster.y + targetCluster.height / 2;

              return (
                <NetworkBridge
                  key={bridge.id}
                  bridge={bridge}
                  sourceX={sourceX}
                  sourceY={sourceY}
                  targetX={targetX}
                  targetY={targetY}
                />
              );
            })}
          </svg>

          <div className="relative pointer-events-none">
            <div className="pointer-events-auto">
              {graph.clusters.map((cluster) => (
                <NetworkCluster
                  key={cluster.id}
                  cluster={cluster}
                  onNodeClick={(nodeId) => console.log('Node clicked:', nodeId)}
                  onToggleCollapse={handleToggleCollapse}
                  edges={graph.edges || []}
                />
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

