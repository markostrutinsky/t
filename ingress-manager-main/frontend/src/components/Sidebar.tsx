import { Link, useLocation } from 'react-router-dom';
import { Network, Globe, Settings, Activity, Shield, FileText, Map, Cloud, Server, Layers } from 'lucide-react';

export default function Sidebar() {
  const location = useLocation();

  const menuItems = [
    { path: '/', icon: Network, label: 'Ingresses' },
    { path: '/ingress-controllers', icon: Layers, label: 'Ingress Controllers' },
    { path: '/certificates', icon: Shield, label: 'Certificates' },
    { path: '/domains', icon: Globe, label: 'Domains' },
    { path: '/network-map', icon: Map, label: 'Network Map' },
    { path: '/cloudflare', icon: Cloud, label: 'Cloudflare' },
    { path: '/dns', icon: Server, label: 'DNS Manager' },
    { path: '/api-docs', icon: FileText, label: 'API Docs' },
    { path: '/settings', icon: Settings, label: 'Settings' },
  ];

  return (
    <div className="w-64 h-screen bg-[#161b22] border-r border-gray-800 flex flex-col overflow-y-auto">
      <div className="p-6 border-b border-gray-800 flex-shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-gradient-to-br from-blue-500 to-cyan-500 rounded-lg flex items-center justify-center">
            <Activity className="w-6 h-6 text-white" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-gray-100">IngressHub</h1>
            <p className="text-xs text-gray-400">Cluster Manager</p>
          </div>
        </div>
      </div>

      <nav className="flex-1 p-4 overflow-y-auto">
        <div className="space-y-1">
          {menuItems.map((item) => {
            const Icon = item.icon;
            const isActive = location.pathname === item.path || 
              (item.path !== '/' && location.pathname.startsWith(item.path));
            return (
              <Link
                key={item.path}
                to={item.path}
                className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-all ${
                  isActive
                    ? 'bg-blue-600/20 text-blue-400 border border-blue-600/30'
                    : 'text-gray-400 hover:bg-gray-800/50 hover:text-gray-200'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="font-medium">{item.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>

      <div className="p-4 border-t border-gray-800 flex-shrink-0">
        <Link
          to="/create"
          className="w-full flex items-center gap-3 px-4 py-3 rounded-lg text-gray-400 hover:bg-gray-800/50 hover:text-gray-200 transition-all"
        >
          <Activity className="w-5 h-5" />
          <span className="font-medium">Create Ingress</span>
        </Link>
      </div>
    </div>
  );
}

