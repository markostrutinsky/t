package models

// DNSZone represents a DNS zone managed by the system
type DNSZone struct {
	ID          string            `json:"id"`
	Name        string            `json:"name"`        // e.g., "example.com"
	Description string            `json:"description,omitempty"`
	NameServers []string          `json:"nameServers"` // NS records for this zone
	NameServerIPs []string        `json:"nameServerIps,omitempty"`
	Enabled     bool              `json:"enabled"`
	CreatedAt   string            `json:"createdAt"`
	UpdatedAt   string            `json:"updatedAt"`
	Labels      map[string]string `json:"labels,omitempty"`
	NameServerMode    string      `json:"nameServerMode,omitempty"`
	CustomNameServers []string    `json:"customNameServers,omitempty"`
}

const (
	NameServerModeShared    = "shared"
	NameServerModeDedicated = "dedicated"
	NameServerModeCustom    = "custom"
)

// DNSRecord represents a DNS record in a zone
type DNSRecord struct {
	ID       string `json:"id"`
	ZoneID   string `json:"zoneId"`
	Type     string `json:"type"`     // A, AAAA, CNAME, MX, TXT, NS, SRV, PTR
	Name     string `json:"name"`     // e.g., "www" or "@" for root
	Content  string `json:"content"`  // Record value
	TTL      int    `json:"ttl"`      // Time to live in seconds
	Priority int    `json:"priority,omitempty"` // For MX and SRV records
	CreatedAt string `json:"createdAt"`
	UpdatedAt string `json:"updatedAt"`
	Ingress   *DNSRecordIngressRef `json:"ingress,omitempty"`
}

// DNSRecordIngressRef represents an ingress resource linked to a DNS record
type DNSRecordIngressRef struct {
	Namespace   string `json:"namespace"`
	Name        string `json:"name"`
	Host        string `json:"host,omitempty"`
	ServiceName string `json:"serviceName,omitempty"`
	ServicePort int    `json:"servicePort,omitempty"`
}

// CreateDNSZoneRequest represents a request to create a DNS zone
type CreateDNSZoneRequest struct {
	Name        string            `json:"name" binding:"required"`
	Description string            `json:"description,omitempty"`
	// NameServers are automatically assigned by the system
	Enabled          bool              `json:"enabled"`
	Labels           map[string]string `json:"labels,omitempty"`
	NameServerMode   string            `json:"nameServerMode,omitempty"
		binding:"omitempty,oneof=shared dedicated custom"`
	CustomNameServers []string         `json:"customNameServers,omitempty"`
}

// UpdateDNSZoneRequest represents a request to update a DNS zone
type UpdateDNSZoneRequest struct {
	Name             *string            `json:"name,omitempty"`
	Description      *string            `json:"description,omitempty"`
	// NameServers cannot be updated - they are managed by the system
	Enabled          *bool              `json:"enabled,omitempty"`
	Labels           map[string]string  `json:"labels,omitempty"`
	NameServerMode   *string            `json:"nameServerMode,omitempty"
		binding:"omitempty,oneof=shared dedicated custom"`
	CustomNameServers *[]string        `json:"customNameServers,omitempty"`
}

// CreateDNSZoneRecordRequest represents a request to create a DNS record in own DNS zone
type CreateDNSZoneRecordRequest struct {
	ZoneID   string `json:"zoneId" binding:"required"`
	Type     string `json:"type" binding:"required"`     // A, AAAA, CNAME, MX, TXT, NS, SRV, PTR
	Name     string `json:"name" binding:"required"`     // e.g., "www" or "@" for root
	Content  string `json:"content" binding:"required"`   // Record value
	TTL      int    `json:"ttl"`                        // Time to live in seconds (default: 3600)
	Priority int    `json:"priority,omitempty"`         // For MX and SRV records
	Ingress  *DNSRecordIngressRef `json:"ingress,omitempty"`
}

// UpdateDNSZoneRecordRequest represents a request to update a DNS record in own DNS zone
type UpdateDNSZoneRecordRequest struct {
	Type     *string `json:"type,omitempty"`
	Name     *string `json:"name,omitempty"`
	Content  *string `json:"content,omitempty"`
	TTL      *int    `json:"ttl,omitempty"`
	Priority *int    `json:"priority,omitempty"`
	Ingress  *DNSRecordIngressRef `json:"ingress,omitempty"`
	ClearIngress *bool `json:"clearIngress,omitempty"`
}

