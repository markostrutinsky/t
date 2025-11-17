package models

// NetworkTopology represents the complete network topology of the cluster
type NetworkTopology struct {
	Nodes []NetworkNode `json:"nodes"`
	Edges []NetworkEdge `json:"edges"`
}

// NetworkNode represents a node in the network graph (Ingress, Service, Pod, etc.)
type NetworkNode struct {
	ID          string            `json:"id"`
	Type        string            `json:"type"` // "ingress", "service", "pod", "endpoint"
	Name        string            `json:"name"`
	Namespace   string            `json:"namespace"`
	Labels      map[string]string `json:"labels,omitempty"`
	Annotations map[string]string `json:"annotations,omitempty"`
	Status      string            `json:"status,omitempty"`
	IP          string            `json:"ip,omitempty"`
	Ports       []NetworkPort     `json:"ports,omitempty"`
	Hosts       []string          `json:"hosts,omitempty"` // For Ingress nodes
}

// NetworkEdge represents a connection between nodes
type NetworkEdge struct {
	ID       string `json:"id"`
	From     string `json:"from"`
	To       string `json:"to"`
	Type     string `json:"type"` // "ingress-to-service", "service-to-pod", "service-to-endpoint"
	Label    string `json:"label,omitempty"`
	Port     int    `json:"port,omitempty"`
	Protocol string `json:"protocol,omitempty"`
}

// NetworkPort represents a port configuration
type NetworkPort struct {
	Port       int         `json:"port"`
	Protocol   string      `json:"protocol"`
	Name       string      `json:"name,omitempty"`
	TargetPort interface{} `json:"targetPort,omitempty"` // Can be string or int
}
