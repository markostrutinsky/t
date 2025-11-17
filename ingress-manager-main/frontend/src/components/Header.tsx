import { useState, useEffect } from 'react';
import { Server, CheckCircle, LogOut, ChevronDown } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { authApi, clusterApi, ClusterConfig } from '../api/client';

export default function Header() {
  const navigate = useNavigate();
  const [clusters, setClusters] = useState<ClusterConfig[]>([]);
  const [currentCluster, setCurrentCluster] = useState<ClusterConfig | null>(null);
  const [showClusterDropdown, setShowClusterDropdown] = useState(false);

  useEffect(() => {
    loadClusters();
  }, []);

  const loadClusters = async () => {
    try {
      const response = await clusterApi.list();
      setClusters(response.data.clusters || []);
      const currentId = response.data.current || localStorage.getItem('selected-cluster-id');
      if (currentId) {
        const cluster = response.data.clusters?.find(c => c.id === currentId);
        if (cluster) {
          setCurrentCluster(cluster);
        }
      }
    } catch (err) {
      console.error('Failed to load clusters:', err);
    }
  };

  const handleLogout = async () => {
    try {
      await authApi.logout();
      navigate('/login');
    } catch (err) {
      console.error('Logout failed:', err);
      // Still navigate to login even if logout request fails
      localStorage.removeItem('auth-token');
      localStorage.removeItem('auth-expires');
      localStorage.removeItem('selected-cluster-id');
      navigate('/login');
    }
  };

  const handleSwitchCluster = async (clusterId: string) => {
    try {
      await clusterApi.switch(clusterId);
      await loadClusters();
      setShowClusterDropdown(false);
      // Reload page to apply cluster context
      window.location.reload();
    } catch (err) {
      console.error('Failed to switch cluster:', err);
      alert('Failed to switch cluster. Please try again.');
    }
  };

  return (
    <header className="sticky top-0 z-40 bg-[#161b22] border-b border-gray-800 px-6 py-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-6">
          <div className="flex items-center gap-3">
            <div className="w-2 h-2 bg-green-500 rounded-full animate-pulse"></div>
            <div className="flex items-center gap-2">
              <Server className="w-5 h-5 text-gray-400" />
              <span className="text-sm font-medium text-gray-300">Kubernetes Cluster</span>
            </div>
          </div>
          <div className="h-6 w-px bg-gray-700"></div>
          <div className="text-xs text-gray-400">
            <span className="text-gray-500">Ingress Manager</span>
          </div>
        </div>

        <div className="flex items-center gap-4">
          {/* Cluster Selector */}
          {clusters.length > 0 && (
            <div className="relative">
              <button
                onClick={() => setShowClusterDropdown(!showClusterDropdown)}
                className="flex items-center gap-2 px-3 py-2 bg-gray-800 hover:bg-gray-700 border border-gray-700 rounded-lg transition-colors text-gray-300 text-sm"
              >
                <Server className="w-4 h-4" />
                <span>{currentCluster?.name || 'Select Cluster'}</span>
                {currentCluster?.isActive && (
                  <span className="px-1.5 py-0.5 text-xs bg-blue-500/20 text-blue-400 rounded">Active</span>
                )}
                <ChevronDown className="w-4 h-4" />
              </button>
              
              {showClusterDropdown && (
                <>
                  <div
                    className="fixed inset-0 z-10"
                    onClick={() => setShowClusterDropdown(false)}
                  ></div>
                  <div className="absolute right-0 mt-2 w-64 bg-[#161b22] border border-gray-800 rounded-lg shadow-xl z-20">
                    <div className="p-2">
                      {clusters.map((cluster) => (
                        <button
                          key={cluster.id}
                          onClick={() => handleSwitchCluster(cluster.id)}
                          className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm transition-colors ${
                            cluster.isActive
                              ? 'bg-blue-600/20 text-blue-400'
                              : 'text-gray-300 hover:bg-gray-800'
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <Server className="w-4 h-4" />
                            <span>{cluster.name}</span>
                          </div>
                          {cluster.isActive && (
                            <CheckCircle className="w-4 h-4 text-blue-400" />
                          )}
                        </button>
                      ))}
                    </div>
                    <div className="border-t border-gray-800 p-2">
                      <button
                        onClick={() => {
                          setShowClusterDropdown(false);
                          navigate('/settings/clusters');
                        }}
                        className="w-full px-3 py-2 text-sm text-gray-400 hover:text-gray-300 hover:bg-gray-800 rounded-lg transition-colors"
                      >
                        Manage Clusters →
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          <div className="flex items-center gap-4 text-sm">
            <div className="flex items-center gap-2">
              <CheckCircle className="w-4 h-4 text-green-500" />
              <span className="text-gray-400">Active</span>
            </div>
          </div>
          <button
            onClick={handleLogout}
            className="flex items-center gap-2 px-3 py-2 bg-gray-800 hover:bg-gray-700 border border-gray-700 rounded-lg transition-colors text-gray-300 text-sm"
          >
            <LogOut className="w-4 h-4" />
            Logout
          </button>
        </div>
      </div>
    </header>
  );
}

