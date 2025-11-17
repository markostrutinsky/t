package models

// CloudflareConfig represents Cloudflare API configuration
type CloudflareConfig struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	APIEmail    string `json:"apiEmail,omitempty"` // Deprecated, use API Token
	APIKey      string `json:"apiKey,omitempty"`   // Deprecated, use API Token
	APIToken    string `json:"apiToken,omitempty"` // Preferred method
	ZoneID      string `json:"zoneId,omitempty"`   // Optional, can be auto-detected
	Enabled     bool   `json:"enabled"`
	Description string `json:"description,omitempty"`
}

// CreateCloudflareConfigRequest represents request to create Cloudflare config
type CreateCloudflareConfigRequest struct {
	Name        string `json:"name" binding:"required"`
	APIToken    string `json:"apiToken" binding:"required"`
	ZoneID      string `json:"zoneId,omitempty"`
	Enabled     bool   `json:"enabled"`
	Description string `json:"description,omitempty"`
}

// UpdateCloudflareConfigRequest represents request to update Cloudflare config
type UpdateCloudflareConfigRequest struct {
	Name        string `json:"name,omitempty"`
	APIToken    string `json:"apiToken,omitempty"`
	ZoneID      string `json:"zoneId,omitempty"`
	Enabled     *bool  `json:"enabled,omitempty"`
	Description string `json:"description,omitempty"`
}

// CloudflareDNSRecord represents a DNS record in Cloudflare
type CloudflareDNSRecord struct {
	ID       string `json:"id"`
	Type     string `json:"type"`    // A, AAAA, CNAME, etc.
	Name     string `json:"name"`    // Domain name
	Content  string `json:"content"` // IP address or target
	TTL      int    `json:"ttl"`
	Proxied  bool   `json:"proxied"` // Cloudflare proxy enabled
	ZoneID   string `json:"zoneId"`
	ZoneName string `json:"zoneName"`
}

// CreateDNSRecordRequest represents request to create DNS record
type CreateDNSRecordRequest struct {
	Type    string `json:"type" binding:"required"`    // A, AAAA, CNAME
	Name    string `json:"name" binding:"required"`    // Domain name
	Content string `json:"content" binding:"required"` // IP or target
	TTL     int    `json:"ttl"`                        // 1 = auto, 120-2147483647
	Proxied bool   `json:"proxied"`                    // Enable Cloudflare proxy
	ZoneID  string `json:"zoneId,omitempty"`           // Optional, auto-detect if not provided
}

// UpdateDNSRecordRequest represents request to update DNS record
type UpdateDNSRecordRequest struct {
	Type    string `json:"type,omitempty"`
	Name    string `json:"name,omitempty"`
	Content string `json:"content,omitempty"`
	TTL     int    `json:"ttl,omitempty"`
	Proxied *bool  `json:"proxied,omitempty"`
}

// CloudflareZone represents a Cloudflare zone (domain)
type CloudflareZone struct {
	ID          string   `json:"id"`
	Name        string   `json:"name"`
	Status      string   `json:"status"`
	Plan        string   `json:"plan"`
	NameServers []string `json:"nameServers"`
}
