package models

// CertificateResource represents a cert-manager Certificate resource
type CertificateResource struct {
	Name            string               `json:"name"`
	Namespace       string               `json:"namespace"`
	Issuer          string               `json:"issuer"`
	IssuerRef       CertificateIssuerRef `json:"issuerRef"`
	SecretName      string               `json:"secretName"`
	DNSNames        []string             `json:"dnsNames"`
	Status          string               `json:"status"`
	Annotations     map[string]string    `json:"annotations"`
	Labels          map[string]string    `json:"labels"`
	CreatedAt       string               `json:"createdAt"`
	NotBefore       string               `json:"notBefore,omitempty"`
	NotAfter        string               `json:"notAfter,omitempty"`
	RenewalTime     string               `json:"renewalTime,omitempty"`
	DaysUntilExpiry int                  `json:"daysUntilExpiry,omitempty"`
}

type CertificateIssuerRef struct {
	Name  string `json:"name"`
	Kind  string `json:"kind"`
	Group string `json:"group,omitempty"`
}

type CreateCertificateRequest struct {
	Name            string               `json:"name"`
	Namespace       string               `json:"namespace"`
	DNSNames        []string             `json:"dnsNames"`
	IssuerRef       CertificateIssuerRef `json:"issuerRef"`
	SecretName      string               `json:"secretName"`
	IngressClassName *string              `json:"ingressClassName,omitempty"` // For cert-manager HTTP-01 challenge
	Annotations     map[string]string    `json:"annotations,omitempty"`
	Labels          map[string]string    `json:"labels,omitempty"`
}

type UpdateCertificateRequest struct {
	DNSNames        []string             `json:"dnsNames"`
	IssuerRef       CertificateIssuerRef `json:"issuerRef"`
	SecretName      string               `json:"secretName"`
	IngressClassName *string              `json:"ingressClassName,omitempty"` // For cert-manager HTTP-01 challenge
	Annotations     map[string]string    `json:"annotations,omitempty"`
	Labels          map[string]string    `json:"labels,omitempty"`
}

type Issuer struct {
	Name      string                 `json:"name"`
	Namespace string                 `json:"namespace,omitempty"`
	Kind      string                 `json:"kind"`
	Spec      map[string]interface{} `json:"spec,omitempty"`
	Status    map[string]interface{} `json:"status,omitempty"`
}

type CreateIssuerRequest struct {
	Name      string                 `json:"name"`
	Namespace string                 `json:"namespace,omitempty"` // Empty for ClusterIssuer
	Kind      string                 `json:"kind"`                // "Issuer" or "ClusterIssuer"
	Spec      map[string]interface{} `json:"spec"`
}

type UpdateIssuerRequest struct {
	Spec map[string]interface{} `json:"spec"`
}
