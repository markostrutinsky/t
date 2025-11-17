import { Link } from 'react-router-dom'
import { Globe, Shield, AlertTriangle, CheckCircle, Clock, XCircle, Network } from 'lucide-react'

interface Domain {
  domain: string
  ingresses: Array<{
    name: string
    namespace: string
    tls?: {
      secretName: string
      hasCert: boolean
    }
  }>
  certificates: Array<{
    name: string
    namespace: string
    status: string
    issuer: string
  }>
  hasTLS: boolean
  certificateStatus: string
}

interface DomainCardProps {
  domain: Domain
}

export default function DomainCard({ domain }: DomainCardProps) {
  const statusConfig = {
    Active: {
      icon: CheckCircle,
      color: 'text-green-500',
      bg: 'bg-green-500/10',
      border: 'border-green-500/30',
      label: 'Active',
    },
    Pending: {
      icon: Clock,
      color: 'text-yellow-500',
      bg: 'bg-yellow-500/10',
      border: 'border-yellow-500/30',
      label: 'Pending',
    },
    Error: {
      icon: XCircle,
      color: 'text-red-500',
      bg: 'bg-red-500/10',
      border: 'border-red-500/30',
      label: 'Error',
    },
  }

  const sslConfig = {
    Ready: {
      icon: Shield,
      color: 'text-green-500',
      bg: 'bg-green-500/10',
      border: 'border-green-500/30',
      label: 'Valid',
    },
    Pending: {
      icon: AlertTriangle,
      color: 'text-yellow-500',
      bg: 'bg-yellow-500/10',
      border: 'border-yellow-500/30',
      label: 'Expiring Soon',
    },
    'No Certificate': {
      icon: Shield,
      color: 'text-gray-500',
      bg: 'bg-gray-500/10',
      border: 'border-gray-500/30',
      label: 'No SSL',
    },
  }

  const status = statusConfig.Active // Default to Active
  const ssl = sslConfig[domain.certificateStatus as keyof typeof sslConfig] || sslConfig['No Certificate']
  const StatusIcon = status.icon
  const SslIcon = ssl.icon

  return (
    <Link
      to={`/domain/${encodeURIComponent(domain.domain)}`}
      className="bg-[#161b22] border border-gray-800 rounded-lg p-5 hover:border-blue-600/50 transition-all group block"
    >
      <div className="flex items-start justify-between">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-3 mb-3 flex-wrap">
            <Globe className="w-5 h-5 text-blue-400" />
            <h3 className="text-lg font-semibold font-mono text-gray-100 group-hover:text-blue-400 transition-colors">
              {domain.domain}
            </h3>
            <div className={`flex items-center gap-1.5 px-2 py-0.5 ${status.bg} ${status.border} border rounded text-xs font-medium ${status.color}`}>
              <StatusIcon className="w-3 h-3" />
              <span>{status.label}</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 mb-3">
            <div className={`flex items-center gap-2 px-3 py-2 ${ssl.bg} ${ssl.border} border rounded-lg`}>
              <SslIcon className={`w-4 h-4 ${ssl.color}`} />
              <div className="flex-1 min-w-0">
                <p className="text-xs text-gray-400">SSL Certificate</p>
                <p className={`text-sm font-medium ${ssl.color}`}>{ssl.label}</p>
              </div>
            </div>

            <div className="flex items-center gap-2 px-3 py-2 bg-gray-800/30 border border-gray-700 rounded-lg">
              <Network className="w-4 h-4 text-gray-400" />
              <div className="flex-1 min-w-0">
                <p className="text-xs text-gray-400">Linked Ingresses</p>
                <p className="text-sm font-medium text-gray-200">
                  {domain.ingresses.length} {domain.ingresses.length === 1 ? 'ingress' : 'ingresses'}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </Link>
  )
}

