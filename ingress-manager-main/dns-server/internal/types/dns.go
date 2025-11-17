package types

// DNSZone is a minimal representation of a DNS zone stored in the shared secret.
type DNSZone struct {
	ID            string   `json:"id"`
	Name          string   `json:"name"`
	NameServers   []string `json:"nameServers"`
	NameServerIPs []string `json:"nameServerIps,omitempty"`
	Enabled       bool     `json:"enabled"`
	UpdatedAt     string   `json:"updatedAt"`
}

// DNSRecord represents a DNS record that belongs to a zone.
type DNSRecord struct {
	ID        string `json:"id"`
	ZoneID    string `json:"zoneId"`
	Type      string `json:"type"`
	Name      string `json:"name"`
	Content   string `json:"content"`
	TTL       int    `json:"ttl"`
	Priority  int    `json:"priority,omitempty"`
	CreatedAt string `json:"createdAt,omitempty"`
	UpdatedAt string `json:"updatedAt,omitempty"`
}

