import { useState } from 'react'
import { FileText, Code, Key, Network, Shield, Globe, Server, Database } from 'lucide-react'

export default function APIDocs() {
  const [activeSection, setActiveSection] = useState<string | null>(null)

  const sections = [
    { id: 'overview', title: 'Overview', icon: FileText },
    { id: 'auth', title: 'Authentication', icon: Key },
    { id: 'tokens', title: 'API Tokens', icon: Key },
    { id: 'ingresses', title: 'Ingresses', icon: Network },
    { id: 'certificates', title: 'Certificates', icon: Shield },
    { id: 'domains', title: 'Domains', icon: Globe },
    { id: 'namespaces', title: 'Namespaces', icon: Database },
    { id: 'issuers', title: 'Issuers', icon: Server },
    { id: 'examples', title: 'Examples', icon: Code },
  ]

  const toggleSection = (sectionId: string) => {
    setActiveSection(activeSection === sectionId ? null : sectionId)
  }

  return (
    <div className="max-w-6xl mx-auto">
      <div className="mb-6">
        <h1 className="text-3xl font-bold text-gray-100 mb-2">API Documentation</h1>
        <p className="text-gray-400">Complete API reference for integrating with Ingress Manager</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        {/* Sidebar Navigation */}
        <div className="lg:col-span-1">
          <div className="bg-[#161b22] border border-gray-800 rounded-lg p-4 sticky top-4">
            <h2 className="text-sm font-semibold text-gray-300 mb-4 uppercase tracking-wider">Sections</h2>
            <nav className="space-y-1">
              {sections.map((section) => {
                const Icon = section.icon
                return (
                  <button
                    key={section.id}
                    onClick={() => toggleSection(section.id)}
                    className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm transition-colors ${
                      activeSection === section.id
                        ? 'bg-blue-600 text-white'
                        : 'text-gray-400 hover:bg-gray-800 hover:text-gray-200'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    {section.title}
                  </button>
                )
              })}
            </nav>
          </div>
        </div>

        {/* Content Area */}
        <div className="lg:col-span-3">
          <div className="space-y-6">
            {/* Overview */}
            {(activeSection === null || activeSection === 'overview') && (
              <div className="bg-[#161b22] border border-gray-800 rounded-lg p-6">
                <h2 className="text-2xl font-semibold text-gray-100 mb-4 flex items-center gap-2">
                  <FileText className="w-6 h-6" />
                  Overview
                </h2>
                <div className="space-y-4 text-gray-300">
                  <div>
                    <h3 className="text-lg font-semibold text-gray-100 mb-2">Base URL</h3>
                    <code className="block bg-[#0d1117] px-4 py-2 rounded border border-gray-800 text-sm">
                      {window.location.origin}/api/v1
                    </code>
                  </div>
                  <div>
                    <h3 className="text-lg font-semibold text-gray-100 mb-2">Authentication</h3>
                    <p className="mb-2">The API supports two authentication methods:</p>
                    <ul className="list-disc list-inside space-y-1 ml-4">
                      <li><strong>Session Token</strong> - For UI access (automatically handled)</li>
                      <li><strong>API Token</strong> - For external systems (starts with <code className="bg-gray-800 px-1 rounded">ing_</code>)</li>
                    </ul>
                  </div>
                  <div>
                    <h3 className="text-lg font-semibold text-gray-100 mb-2">Headers</h3>
                    <p className="mb-2">All API requests require authentication:</p>
                    <code className="block bg-[#0d1117] px-4 py-2 rounded border border-gray-800 text-sm">
                      Authorization: Bearer ing_your_token_here
                    </code>
                  </div>
                </div>
              </div>
            )}

            {/* Authentication */}
            {activeSection === 'auth' && (
              <div className="bg-[#161b22] border border-gray-800 rounded-lg p-6">
                <h2 className="text-2xl font-semibold text-gray-100 mb-4 flex items-center gap-2">
                  <Key className="w-6 h-6" />
                  Authentication Endpoints
                </h2>
                <div className="space-y-6">
                  <div>
                    <h3 className="text-lg font-semibold text-gray-100 mb-2">POST /api/v1/auth/login</h3>
                    <p className="text-gray-400 mb-2">Login to the system (for UI)</p>
                    <div className="bg-[#0d1117] border border-gray-800 rounded p-4">
                      <p className="text-sm text-gray-300 mb-2">Request:</p>
                      <pre className="text-xs text-gray-400 overflow-x-auto"><code>{`{
  "username": "admin",
  "password": "your-password"
}`}</code></pre>
                      <p className="text-sm text-gray-300 mt-4 mb-2">Response:</p>
                      <pre className="text-xs text-gray-400 overflow-x-auto"><code>{`{
  "token": "session-token-here",
  "expiresAt": "2025-11-06T18:56:00Z"
}`}</code></pre>
                    </div>
                  </div>
                  <div>
                    <h3 className="text-lg font-semibold text-gray-100 mb-2">POST /api/v1/auth/logout</h3>
                    <p className="text-gray-400 mb-2">Logout from the system</p>
                  </div>
                  <div>
                    <h3 className="text-lg font-semibold text-gray-100 mb-2">GET /api/v1/auth/info</h3>
                    <p className="text-gray-400 mb-2">Get authentication information</p>
                  </div>
                </div>
              </div>
            )}

            {/* API Tokens */}
            {activeSection === 'tokens' && (
              <div className="bg-[#161b22] border border-gray-800 rounded-lg p-6">
                <h2 className="text-2xl font-semibold text-gray-100 mb-4 flex items-center gap-2">
                  <Key className="w-6 h-6" />
                  API Token Management
                </h2>
                <div className="space-y-6">
                  <div className="bg-yellow-500/10 border border-yellow-500/30 rounded-lg p-4">
                    <p className="text-sm text-yellow-400">
                      <strong>Note:</strong> These endpoints require session authentication (via UI)
                    </p>
                  </div>
                  <div>
                    <h3 className="text-lg font-semibold text-gray-100 mb-2">POST /api/v1/api-tokens</h3>
                    <p className="text-gray-400 mb-2">Create a new API token</p>
                    <div className="bg-[#0d1117] border border-gray-800 rounded p-4">
                      <p className="text-sm text-gray-300 mb-2">Request:</p>
                      <pre className="text-xs text-gray-400 overflow-x-auto"><code>{`{
  "name": "CRM Integration",
  "scopes": ["ingresses:read", "ingresses:write"],
  "expiresAt": "2025-12-31T23:59:59Z"  // optional
}`}</code></pre>
                    </div>
                  </div>
                  <div>
                    <h3 className="text-lg font-semibold text-gray-100 mb-2">GET /api/v1/api-tokens</h3>
                    <p className="text-gray-400 mb-2">List all API tokens</p>
                  </div>
                  <div>
                    <h3 className="text-lg font-semibold text-gray-100 mb-2">DELETE /api/v1/api-tokens/:id</h3>
                    <p className="text-gray-400 mb-2">Delete an API token</p>
                  </div>
                  <div>
                    <h3 className="text-lg font-semibold text-gray-100 mb-2">POST /api/v1/api-tokens/:id/revoke</h3>
                    <p className="text-gray-400 mb-2">Revoke an API token (make inactive)</p>
                  </div>
                  <div>
                    <h3 className="text-lg font-semibold text-gray-100 mb-2">Scopes</h3>
                    <div className="bg-[#0d1117] border border-gray-800 rounded p-4">
                      <ul className="list-disc list-inside space-y-1 text-sm text-gray-300">
                        <li><code className="bg-gray-800 px-1 rounded">ingresses:read</code> - Read Ingress resources</li>
                        <li><code className="bg-gray-800 px-1 rounded">ingresses:write</code> - Create/Update/Delete Ingress</li>
                        <li><code className="bg-gray-800 px-1 rounded">certificates:read</code> - Read Certificate resources</li>
                        <li><code className="bg-gray-800 px-1 rounded">certificates:write</code> - Create/Update/Delete Certificate</li>
                        <li><code className="bg-gray-800 px-1 rounded">domains:read</code> - Read domain information</li>
                        <li><code className="bg-gray-800 px-1 rounded">domains:write</code> - Full access to domains</li>
                        <li><code className="bg-gray-800 px-1 rounded">*</code> - Full access to all resources</li>
                      </ul>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Ingresses */}
            {activeSection === 'ingresses' && (
              <div className="bg-[#161b22] border border-gray-800 rounded-lg p-6">
                <h2 className="text-2xl font-semibold text-gray-100 mb-4 flex items-center gap-2">
                  <Network className="w-6 h-6" />
                  Ingress Endpoints
                </h2>
                <div className="space-y-6">
                  <div>
                    <h3 className="text-lg font-semibold text-gray-100 mb-2">GET /api/v1/ingresses</h3>
                    <p className="text-gray-400 mb-2">Get all Ingress resources</p>
                    <p className="text-sm text-gray-500 mb-2">Query params: <code className="bg-gray-800 px-1 rounded">namespace</code> (optional)</p>
                  </div>
                  <div>
                    <h3 className="text-lg font-semibold text-gray-100 mb-2">GET /api/v1/ingresses/:namespace/:name</h3>
                    <p className="text-gray-400 mb-2">Get detailed Ingress information</p>
                  </div>
                  <div>
                    <h3 className="text-lg font-semibold text-gray-100 mb-2">POST /api/v1/ingresses</h3>
                    <p className="text-gray-400 mb-2">Create a new Ingress</p>
                    <div className="bg-[#0d1117] border border-gray-800 rounded p-4">
                      <pre className="text-xs text-gray-400 overflow-x-auto"><code>{`{
  "name": "my-ingress",
  "namespace": "default",
  "rules": [{
    "host": "example.com",
    "paths": [{
      "path": "/",
      "pathType": "Prefix",
      "service": "my-service",
      "port": 80
    }]
  }],
  "tls": [{
    "hosts": ["example.com"],
    "secretName": "example-tls"
  }]
}`}</code></pre>
                    </div>
                  </div>
                  <div>
                    <h3 className="text-lg font-semibold text-gray-100 mb-2">PUT /api/v1/ingresses/:namespace/:name</h3>
                    <p className="text-gray-400 mb-2">Update an existing Ingress</p>
                  </div>
                  <div>
                    <h3 className="text-lg font-semibold text-gray-100 mb-2">DELETE /api/v1/ingresses/:namespace/:name</h3>
                    <p className="text-gray-400 mb-2">Delete an Ingress</p>
                  </div>
                  <div>
                    <h3 className="text-lg font-semibold text-gray-100 mb-2">GET /api/v1/ingresses/:namespace/:name/status</h3>
                    <p className="text-gray-400 mb-2">Get Ingress status (IP, Events, DNS)</p>
                  </div>
                  <div>
                    <h3 className="text-lg font-semibold text-gray-100 mb-2">POST /api/v1/ingresses/:namespace/:name/dns-check</h3>
                    <p className="text-gray-400 mb-2">Check DNS resolution for Ingress hosts</p>
                  </div>
                  <div>
                    <h3 className="text-lg font-semibold text-gray-100 mb-2">GET /api/v1/ingresses/:namespace/:name/logs</h3>
                    <p className="text-gray-400 mb-2">Get Nginx Ingress Controller logs for specific Ingress</p>
                  </div>
                  <div>
                    <h3 className="text-lg font-semibold text-gray-100 mb-2">GET /api/v1/ingresses/logs/:domain</h3>
                    <p className="text-gray-400 mb-2">Get logs for a specific domain</p>
                  </div>
                  <div>
                    <h3 className="text-lg font-semibold text-gray-100 mb-2">GET /api/v1/ingresses/:namespace/:name/yaml</h3>
                    <p className="text-gray-400 mb-2">Export Ingress as YAML</p>
                  </div>
                </div>
              </div>
            )}

            {/* Certificates */}
            {activeSection === 'certificates' && (
              <div className="bg-[#161b22] border border-gray-800 rounded-lg p-6">
                <h2 className="text-2xl font-semibold text-gray-100 mb-4 flex items-center gap-2">
                  <Shield className="w-6 h-6" />
                  Certificate Endpoints
                </h2>
                <div className="space-y-6">
                  <div>
                    <h3 className="text-lg font-semibold text-gray-100 mb-2">GET /api/v1/certificates</h3>
                    <p className="text-gray-400 mb-2">Get all Certificate resources</p>
                    <p className="text-sm text-gray-500 mb-2">Query params: <code className="bg-gray-800 px-1 rounded">namespace</code> (optional)</p>
                  </div>
                  <div>
                    <h3 className="text-lg font-semibold text-gray-100 mb-2">GET /api/v1/certificates/:namespace/:name</h3>
                    <p className="text-gray-400 mb-2">Get detailed Certificate information</p>
                  </div>
                  <div>
                    <h3 className="text-lg font-semibold text-gray-100 mb-2">POST /api/v1/certificates</h3>
                    <p className="text-gray-400 mb-2">Create a new Certificate</p>
                    <div className="bg-[#0d1117] border border-gray-800 rounded p-4">
                      <pre className="text-xs text-gray-400 overflow-x-auto"><code>{`{
  "name": "my-certificate",
  "namespace": "default",
  "issuerRef": {
    "name": "letsencrypt-prod",
    "kind": "ClusterIssuer"
  },
  "secretName": "my-certificate-tls",
  "dnsNames": ["example.com", "www.example.com"]
}`}</code></pre>
                    </div>
                  </div>
                  <div>
                    <h3 className="text-lg font-semibold text-gray-100 mb-2">PUT /api/v1/certificates/:namespace/:name</h3>
                    <p className="text-gray-400 mb-2">Update a Certificate</p>
                  </div>
                  <div>
                    <h3 className="text-lg font-semibold text-gray-100 mb-2">DELETE /api/v1/certificates/:namespace/:name</h3>
                    <p className="text-gray-400 mb-2">Delete a Certificate</p>
                  </div>
                  <div>
                    <h3 className="text-lg font-semibold text-gray-100 mb-2">POST /api/v1/certificates/:namespace/:name/renew</h3>
                    <p className="text-gray-400 mb-2">Renew a Certificate (deletes Secret to trigger cert-manager renewal)</p>
                  </div>
                  <div>
                    <h3 className="text-lg font-semibold text-gray-100 mb-2">GET /api/v1/certificates/:namespace/:name/yaml</h3>
                    <p className="text-gray-400 mb-2">Export Certificate as YAML</p>
                  </div>
                </div>
              </div>
            )}

            {/* Domains */}
            {activeSection === 'domains' && (
              <div className="bg-[#161b22] border border-gray-800 rounded-lg p-6">
                <h2 className="text-2xl font-semibold text-gray-100 mb-4 flex items-center gap-2">
                  <Globe className="w-6 h-6" />
                  Domain Endpoints
                </h2>
                <div className="space-y-6">
                  <div>
                    <h3 className="text-lg font-semibold text-gray-100 mb-2">GET /api/v1/ingresses/logs/:domain</h3>
                    <p className="text-gray-400 mb-2">Get logs for a specific domain</p>
                    <p className="text-sm text-gray-500">Example: <code className="bg-gray-800 px-1 rounded">/api/v1/ingresses/logs/example.com</code></p>
                  </div>
                </div>
              </div>
            )}

            {/* Namespaces */}
            {activeSection === 'namespaces' && (
              <div className="bg-[#161b22] border border-gray-800 rounded-lg p-6">
                <h2 className="text-2xl font-semibold text-gray-100 mb-4 flex items-center gap-2">
                  <Database className="w-6 h-6" />
                  Namespace Endpoints
                </h2>
                <div className="space-y-6">
                  <div>
                    <h3 className="text-lg font-semibold text-gray-100 mb-2">GET /api/v1/namespaces</h3>
                    <p className="text-gray-400 mb-2">Get all namespaces</p>
                  </div>
                </div>
              </div>
            )}

            {/* Issuers */}
            {activeSection === 'issuers' && (
              <div className="bg-[#161b22] border border-gray-800 rounded-lg p-6">
                <h2 className="text-2xl font-semibold text-gray-100 mb-4 flex items-center gap-2">
                  <Server className="w-6 h-6" />
                  Issuer Endpoints
                </h2>
                <div className="space-y-6">
                  <div>
                    <h3 className="text-lg font-semibold text-gray-100 mb-2">GET /api/v1/issuers</h3>
                    <p className="text-gray-400 mb-2">Get all Issuer resources</p>
                    <p className="text-sm text-gray-500 mb-2">Query params: <code className="bg-gray-800 px-1 rounded">namespace</code> (optional)</p>
                  </div>
                  <div>
                    <h3 className="text-lg font-semibold text-gray-100 mb-2">GET /api/v1/clusterissuers</h3>
                    <p className="text-gray-400 mb-2">Get all ClusterIssuer resources</p>
                  </div>
                </div>
              </div>
            )}

            {/* Examples */}
            {activeSection === 'examples' && (
              <div className="bg-[#161b22] border border-gray-800 rounded-lg p-6">
                <h2 className="text-2xl font-semibold text-gray-100 mb-4 flex items-center gap-2">
                  <Code className="w-6 h-6" />
                  Usage Examples
                </h2>
                <div className="space-y-6">
                  <div>
                    <h3 className="text-lg font-semibold text-gray-100 mb-2">Create Ingress via API</h3>
                    <div className="bg-[#0d1117] border border-gray-800 rounded p-4">
                      <pre className="text-xs text-gray-400 overflow-x-auto"><code>{`curl -k -X POST ${window.location.origin}/api/v1/ingresses \\
  -H "Authorization: Bearer ing_your_token_here" \\
  -H "Content-Type: application/json" \\
  -d '{
    "name": "customer-domain",
    "namespace": "default",
    "rules": [{
      "host": "customer.example.com",
      "paths": [{
        "path": "/",
        "pathType": "Prefix",
        "service": "customer-service",
        "port": 80
      }]
    }]
  }'`}</code></pre>
                    </div>
                  </div>
                  <div>
                    <h3 className="text-lg font-semibold text-gray-100 mb-2">Create Certificate via API</h3>
                    <div className="bg-[#0d1117] border border-gray-800 rounded p-4">
                      <pre className="text-xs text-gray-400 overflow-x-auto"><code>{`curl -k -X POST ${window.location.origin}/api/v1/certificates \\
  -H "Authorization: Bearer ing_your_token_here" \\
  -H "Content-Type: application/json" \\
  -d '{
    "name": "customer-cert",
    "namespace": "default",
    "issuerRef": {
      "name": "letsencrypt-prod",
      "kind": "ClusterIssuer"
    },
    "secretName": "customer-cert-tls",
    "dnsNames": ["customer.example.com"]
  }'`}</code></pre>
                    </div>
                  </div>
                  <div>
                    <h3 className="text-lg font-semibold text-gray-100 mb-2">Get All Ingresses</h3>
                    <div className="bg-[#0d1117] border border-gray-800 rounded p-4">
                      <pre className="text-xs text-gray-400 overflow-x-auto"><code>{`curl -k -X GET ${window.location.origin}/api/v1/ingresses \\
  -H "Authorization: Bearer ing_your_token_here"`}</code></pre>
                    </div>
                  </div>
                  <div>
                    <h3 className="text-lg font-semibold text-gray-100 mb-2">Update Ingress</h3>
                    <div className="bg-[#0d1117] border border-gray-800 rounded p-4">
                      <pre className="text-xs text-gray-400 overflow-x-auto"><code>{`curl -k -X PUT ${window.location.origin}/api/v1/ingresses/default/my-ingress \\
  -H "Authorization: Bearer ing_your_token_here" \\
  -H "Content-Type: application/json" \\
  -d '{...}'`}</code></pre>
                    </div>
                  </div>
                  <div>
                    <h3 className="text-lg font-semibold text-gray-100 mb-2">Delete Ingress</h3>
                    <div className="bg-[#0d1117] border border-gray-800 rounded p-4">
                      <pre className="text-xs text-gray-400 overflow-x-auto"><code>{`curl -k -X DELETE ${window.location.origin}/api/v1/ingresses/default/my-ingress \\
  -H "Authorization: Bearer ing_your_token_here"`}</code></pre>
                    </div>
                  </div>
                  <div>
                    <h3 className="text-lg font-semibold text-gray-100 mb-2">Check DNS Resolution</h3>
                    <div className="bg-[#0d1117] border border-gray-800 rounded p-4">
                      <pre className="text-xs text-gray-400 overflow-x-auto"><code>{`curl -k -X POST ${window.location.origin}/api/v1/ingresses/default/my-ingress/dns-check \\
  -H "Authorization: Bearer ing_your_token_here"`}</code></pre>
                    </div>
                  </div>
                  <div>
                    <h3 className="text-lg font-semibold text-gray-100 mb-2">Renew Certificate</h3>
                    <div className="bg-[#0d1117] border border-gray-800 rounded p-4">
                      <pre className="text-xs text-gray-400 overflow-x-auto"><code>{`curl -k -X POST ${window.location.origin}/api/v1/certificates/default/my-cert/renew \\
  -H "Authorization: Bearer ing_your_token_here"`}</code></pre>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

