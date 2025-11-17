package models

import "time"

// IngressResource represents a Kubernetes Ingress resource
type IngressResource struct {
	Name            string            `json:"name"`
	Namespace       string            `json:"namespace"`
	Hosts           []string          `json:"hosts"`
	Paths           []IngressPath     `json:"paths"`
	Rules           []IngressRule     `json:"rules"`
	TLS             []IngressTLS      `json:"tls,omitempty"`
	Annotations     map[string]string `json:"annotations"`
	Labels          map[string]string `json:"labels"`
	CreatedAt       string            `json:"createdAt"`
	IngressClassName *string           `json:"ingressClassName,omitempty"`
	Status          IngressStatus     `json:"status,omitempty"`
}

type IngressPath struct {
	Path     string `json:"path"`
	PathType string `json:"pathType"`
	Service  string `json:"service"`
	Port     int    `json:"port"`
}

type IngressRule struct {
	Host  string        `json:"host"`
	Paths []IngressPath `json:"paths"`
}

type IngressTLS struct {
	Hosts      []string `json:"hosts"`
	SecretName string   `json:"secretName"`
}

type IngressStatus struct {
	LoadBalancerIP string               `json:"loadBalancerIP,omitempty"`
	IngressIPs     []string             `json:"ingressIPs,omitempty"`
	Events         []IngressEvent       `json:"events,omitempty"`
	LastEventTime  string               `json:"lastEventTime,omitempty"`
	DNSStatus      map[string]DNSStatus `json:"dnsStatus,omitempty"`
}

type IngressEvent struct {
	Type          string    `json:"type"`
	Reason        string    `json:"reason"`
	Message       string    `json:"message"`
	FirstSeen     string    `json:"firstSeen"`
	LastSeen      string    `json:"lastSeen"`
	FirstSeenTime time.Time `json:"-"`
	LastSeenTime  time.Time `json:"-"`
	Count         int32     `json:"count"`
}

type DNSStatus struct {
	Resolved   bool     `json:"resolved"`
	IPs        []string `json:"ips,omitempty"`
	Error      string   `json:"error,omitempty"`
	ResolvedAt string   `json:"resolvedAt,omitempty"`
}

type CreateIngressRequest struct {
	Name            string            `json:"name"`
	Namespace       string            `json:"namespace"`
	Rules           []IngressRule     `json:"rules"`
	TLS             []IngressTLS      `json:"tls,omitempty"`
	Annotations     map[string]string `json:"annotations,omitempty"`
	Labels          map[string]string `json:"labels,omitempty"`
	IngressClassName *string           `json:"ingressClassName,omitempty"`
}

type UpdateIngressRequest struct {
	Rules           []IngressRule     `json:"rules"`
	TLS             []IngressTLS      `json:"tls,omitempty"`
	Annotations     map[string]string `json:"annotations,omitempty"`
	Labels          map[string]string `json:"labels,omitempty"`
	IngressClassName *string           `json:"ingressClassName,omitempty"`
}

type MigrateIngressRequest struct {
	TargetController string `json:"targetController" binding:"required"` // "nginx", "haproxy", "traefik", or "contour"
}
