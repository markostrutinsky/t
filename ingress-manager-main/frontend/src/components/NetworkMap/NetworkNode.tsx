import { NetworkNode as NetworkNodeType } from '../../types/network';

interface NetworkNodeProps {
  node: NetworkNodeType;
  onNodeClick: (node: NetworkNodeType) => void;
}

export default function NetworkNode({ node, onNodeClick }: NetworkNodeProps) {
  const getStatusColor = () => {
    switch (node.status) {
      case 'healthy':
        return { bg: 'from-green-900 to-green-800', border: 'border-green-500', glow: 'green' };
      case 'degraded':
        return { bg: 'from-yellow-900 to-yellow-800', border: 'border-yellow-500', glow: 'yellow' };
      case 'error':
        return { bg: 'from-red-900 to-red-800', border: 'border-red-500', glow: 'red' };
      case 'pending':
        return { bg: 'from-blue-900 to-blue-800', border: 'border-blue-500', glow: 'blue' };
    }
  };

  const getNodeIcon = () => {
    switch (node.type) {
      case 'ingress':
      case 'router':
        return (
          <svg className="w-8 h-8" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
            <rect x="3" y="10" width="18" height="8" rx="2" />
            <circle cx="7" cy="14" r="1" fill="currentColor" />
            <circle cx="12" cy="14" r="1" fill="currentColor" />
            <circle cx="17" cy="14" r="1" fill="currentColor" />
            <path d="M8 10V7a4 4 0 0 1 8 0v3" />
          </svg>
        );
      case 'service':
      case 'server':
        return (
          <svg className="w-8 h-8" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
            <rect x="3" y="4" width="18" height="4" rx="1" />
            <rect x="3" y="10" width="18" height="4" rx="1" />
            <rect x="3" y="16" width="18" height="4" rx="1" />
            <circle cx="6" cy="6" r="0.5" fill="currentColor" />
            <circle cx="6" cy="12" r="0.5" fill="currentColor" />
            <circle cx="6" cy="18" r="0.5" fill="currentColor" />
          </svg>
        );
      case 'pod':
      case 'database':
        return (
          <svg className="w-8 h-8" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
            <ellipse cx="12" cy="5" rx="9" ry="3" />
            <path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5" />
            <path d="M3 12c0 1.66 4 3 9 3s9-1.34 9-3" />
          </svg>
        );
      case 'switch':
        return (
          <svg className="w-8 h-8" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
            <rect x="2" y="8" width="20" height="8" rx="2" />
            <circle cx="6" cy="12" r="1" fill="currentColor" />
            <circle cx="10" cy="12" r="1" fill="currentColor" />
            <circle cx="14" cy="12" r="1" fill="currentColor" />
            <circle cx="18" cy="12" r="1" fill="currentColor" />
          </svg>
        );
      case 'firewall':
        return (
          <svg className="w-8 h-8" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
            <path d="M12 2L3 7v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V7l-9-5z" />
            <path d="M12 8v8M8 12h8" />
          </svg>
        );
      case 'loadbalancer':
        return (
          <svg className="w-8 h-8" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
            <circle cx="12" cy="12" r="9" />
            <path d="M12 3v6M12 15v6M3 12h6M15 12h6" />
            <circle cx="12" cy="12" r="2" fill="currentColor" />
          </svg>
        );
      case 'storage':
        return (
          <svg className="w-8 h-8" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
            <rect x="3" y="3" width="18" height="18" rx="2" />
            <path d="M12 3v18M3 12h18" />
          </svg>
        );
      case 'external':
        return (
          <svg className="w-8 h-8" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
            <circle cx="12" cy="12" r="10" />
            <path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
          </svg>
        );
    }
  };

  const colors = getStatusColor();

  return (
    <div
      className={`cursor-pointer transition-all hover:scale-110 hover:z-50 group relative`}
      onClick={() => onNodeClick(node)}
    >
      <div
        className={`bg-gradient-to-br ${colors.bg} border-2 ${colors.border} rounded-lg p-2 w-[70px] h-[70px] backdrop-blur-sm shadow-md hover:shadow-xl relative flex items-center justify-center`}
        style={{
          boxShadow: `0 0 10px rgba(${
            colors.glow === 'green'
              ? '34, 197, 94'
              : colors.glow === 'yellow'
                ? '234, 179, 8'
                : colors.glow === 'red'
                  ? '239, 68, 68'
                  : '59, 130, 246'
          }, 0.3)`,
        }}
      >
        <div className="text-gray-300 scale-75">
          {getNodeIcon()}
        </div>

        <div className={`absolute bottom-1 right-1 w-2 h-2 rounded-full ${
          node.status === 'healthy' ? 'bg-green-400' :
          node.status === 'degraded' ? 'bg-yellow-400' :
          node.status === 'error' ? 'bg-red-400' :
          'bg-blue-400'
        }`}></div>
      </div>

      <div className="opacity-0 group-hover:opacity-100 absolute left-full ml-2 top-0 z-50 pointer-events-none transition-opacity">
        <div className="bg-gray-800 border border-gray-600 rounded-lg p-3 shadow-2xl min-w-[200px]">
          <div className="text-xs text-gray-400 uppercase tracking-wide font-semibold mb-1">
            {node.type}
          </div>
          <div className="font-mono text-sm text-gray-100 mb-2">
            {node.name}
          </div>
          <div className="space-y-1 text-xs">
            <div className="flex items-center space-x-2">
              <div className={`w-2 h-2 rounded-full ${
                node.status === 'healthy' ? 'bg-green-400' :
                node.status === 'degraded' ? 'bg-yellow-400' :
                node.status === 'error' ? 'bg-red-400' :
                'bg-blue-400'
              }`}></div>
              <span className="text-gray-400">{node.status}</span>
            </div>
            {node.metadata.ip && (
              <div className="text-gray-500">
                IP: {node.metadata.ip}
              </div>
            )}
            {node.metadata.cpu && (
              <div className="text-gray-500">
                CPU: {node.metadata.cpu}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

