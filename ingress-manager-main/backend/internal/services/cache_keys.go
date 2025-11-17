package services

import "time"

// Cache keys for different resource types
const (
	// Ingress cache keys
	CacheKeyIngressList      = "ingress:list:%s"           // namespace
	CacheKeyIngress          = "ingress:%s:%s"            // namespace:name
	CacheKeyIngressStatus    = "ingress:status:%s:%s"     // namespace:name
	CacheKeyIngressYAML      = "ingress:yaml:%s:%s"       // namespace:name
	CacheKeyIngressLogs      = "ingress:logs:%s:%s"       // namespace:name
	CacheKeyDomainLogs       = "ingress:logs:domain:%s"   // domain
	CacheKeyIngressDNS       = "ingress:dns:%s:%s"        // namespace:name

	// Certificate cache keys
	CacheKeyCertificateList  = "certificate:list:%s"      // namespace
	CacheKeyCertificate      = "certificate:%s:%s"        // namespace:name
	CacheKeyCertificateYAML  = "certificate:yaml:%s:%s"   // namespace:name

	// Issuer cache keys
	CacheKeyIssuerList       = "issuer:list:%s"           // namespace
	CacheKeyIssuer           = "issuer:%s:%s:%s"          // kind:namespace:name
	CacheKeyClusterIssuerList = "clusterissuer:list"
	CacheKeyClusterIssuer    = "clusterissuer:%s"        // name

	// Ingress Controller cache keys
	CacheKeyControllerCatalog = "controller:catalog"
	CacheKeyControllerInstalled = "controller:installed"

	// Namespace cache keys
	CacheKeyNamespaceList    = "namespace:list"

	// DNS cache keys
	CacheKeyDNSZoneList      = "dns:zone:list"
	CacheKeyDNSZone          = "dns:zone:%s"           // zone id
	CacheKeyDNSZoneRecords   = "dns:zone:%s:records"  // zone id
	CacheKeyDNSRecord        = "dns:record:%s"        // record id
)

// Default TTL values
const (
	TTLShort  = 30 * time.Second  // For frequently changing data
	TTLMedium = 5 * time.Minute   // For moderately changing data
	TTLLong   = 10 * time.Minute  // For stable data
	TTLStatus = 1 * time.Minute   // For status data
)

