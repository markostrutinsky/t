import { Link } from 'react-router-dom'
import { ExternalLink, Lock, Globe, CheckCircle, Unlock } from 'lucide-react'
import { IngressResource } from '../api/client'

interface IngressCardProps {
  ingress: IngressResource
}

export default function IngressCard({ ingress }: IngressCardProps) {
  const hasTLS = ingress.tls && ingress.tls.length > 0
  const firstHost = ingress.hosts.length > 0 ? ingress.hosts[0] : ''
  
  // Determine controller type from ingressClassName
  const getControllerType = () => {
    if (!ingress.ingressClassName) {
      return { name: 'Default', color: 'bg-gray-500/10 border-gray-500/30 text-gray-400' }
    }
    const className = ingress.ingressClassName.toLowerCase()
    if (className.includes('haproxy')) return { name: 'HAProxy', color: 'bg-purple-500/10 border-purple-500/30 text-purple-500' }
    if (className.includes('nginx')) return { name: 'NGINX', color: 'bg-blue-500/10 border-blue-500/30 text-blue-500' }
    if (className.includes('traefik')) return { name: 'Traefik', color: 'bg-cyan-500/10 border-cyan-500/30 text-cyan-500' }
    if (className.includes('contour')) return { name: 'Contour', color: 'bg-indigo-500/10 border-indigo-500/30 text-indigo-500' }
    if (className.includes('kong')) return { name: 'Kong', color: 'bg-yellow-500/10 border-yellow-500/30 text-yellow-500' }
    return { name: ingress.ingressClassName, color: 'bg-gray-500/10 border-gray-500/30 text-gray-400' }
  }
  
  const controllerType = getControllerType()

  return (
    <Link
      to={`/ingress/${ingress.namespace}/${ingress.name}`}
      className="bg-[#161b22] border border-gray-800 rounded-lg p-5 hover:border-blue-600/50 transition-all cursor-pointer group block"
    >
      <div className="flex items-start justify-between">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-3 mb-3 flex-wrap">
            <h3 className="text-lg font-semibold text-gray-100 group-hover:text-blue-400 transition-colors">
              {ingress.name}
            </h3>
            <span className="px-2 py-0.5 bg-gray-800 text-gray-400 text-xs rounded font-mono">
              {ingress.namespace}
            </span>
            <span className={`px-2 py-0.5 ${controllerType.color} border rounded text-xs font-medium`}>
              {controllerType.name}
            </span>
            <div className="flex items-center gap-1.5 px-2 py-0.5 bg-green-500/10 border border-green-500/30 rounded text-xs font-medium text-green-500">
              <CheckCircle className="w-3 h-3" />
              <span>Active</span>
            </div>
          </div>

          <div className="flex items-center gap-4 text-sm mb-3 flex-wrap">
            {firstHost && (
              <div className="flex items-center gap-2">
                <Globe className="w-4 h-4 text-gray-400" />
                <span className="text-blue-400 font-mono">
                  {firstHost}
                  {ingress.hosts.length > 1 && ` +${ingress.hosts.length - 1} more`}
                </span>
                <ExternalLink className="w-3 h-3 text-gray-500" />
              </div>
            )}

            <div className="flex items-center gap-2">
              {hasTLS ? (
                <>
                  <Lock className="w-4 h-4 text-green-500" />
                  <span className="text-gray-400">TLS Enabled</span>
                </>
              ) : (
                <>
                  <Unlock className="w-4 h-4 text-gray-500" />
                  <span className="text-gray-500">No TLS</span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-6 text-xs text-gray-400 flex-wrap">
            <div>
              <span className="text-gray-500">Rules:</span>{' '}
              <span className="font-mono text-gray-300">{ingress.rules.length}</span>
            </div>
            {ingress.hosts.length > 0 && (
              <div>
                <span className="text-gray-500">Hosts:</span>{' '}
                <span className="font-mono text-gray-300">{ingress.hosts.length}</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </Link>
  )
}

