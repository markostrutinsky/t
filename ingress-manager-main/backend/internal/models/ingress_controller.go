package models

// IngressControllerHelmSpec describes how to install an ingress controller via Helm.
type IngressControllerHelmSpec struct {
	Repository string            `json:"repository"`
	Chart      string            `json:"chart"`
	Version    string            `json:"version"`
	Values     map[string]any    `json:"values,omitempty"`
	Notes      map[string]string `json:"notes,omitempty"`
}

// IngressControllerManifestSpec describes a raw manifest bundle that can be applied.
type IngressControllerManifestSpec struct {
	URL     string `json:"url"`
	Version string `json:"version,omitempty"`
}

// IngressControllerCatalogItem defines the metadata for a supported ingress controller.
type IngressControllerCatalogItem struct {
	ID                string                          `json:"id"`
	Name              string                          `json:"name"`
	Description       string                          `json:"description"`
	Provider          string                          `json:"provider"`
	Category          string                          `json:"category"`
	Homepage          string                          `json:"homepage"`
	DocumentationURL  string                          `json:"documentationUrl"`
	DefaultNamespace  string                          `json:"defaultNamespace"`
	SupportsProtocols []string                        `json:"supportsProtocols,omitempty"`
	Tags              []string                        `json:"tags,omitempty"`
	Helm              *IngressControllerHelmSpec      `json:"helm,omitempty"`
	Manifests         []IngressControllerManifestSpec `json:"manifests,omitempty"`
	Requires          []string                        `json:"requires,omitempty"`
	Notes             []string                        `json:"notes,omitempty"`
}

// IngressControllerInstallation represents an installed controller instance in a cluster.
type IngressControllerInstallation struct {
	ID           string            `json:"id"`
	Name         string            `json:"name"`
	Namespace    string            `json:"namespace"`
	ControllerID string            `json:"controllerId"`
	Version      string            `json:"version,omitempty"`
	Replicas     int32             `json:"replicas"`
	Ready        int32             `json:"ready"`
	Status       string            `json:"status"`
	Labels       map[string]string `json:"labels,omitempty"`
	Conditions   []string          `json:"conditions,omitempty"`
	Notes        []string          `json:"notes,omitempty"`
}

// InstallIngressControllerRequest captures parameters for installing a controller.
type InstallIngressControllerRequest struct {
	ControllerID string            `json:"controllerId" binding:"required"`
	Namespace    string            `json:"namespace,omitempty"`
	Values       map[string]any    `json:"values,omitempty"`
	Options      map[string]string `json:"options,omitempty"`
}

// UninstallIngressControllerRequest captures parameters for uninstalling a controller.
type UninstallIngressControllerRequest struct {
	ControllerID string `json:"controllerId" binding:"required"`
	Namespace    string `json:"namespace,omitempty"`
	Purge        bool   `json:"purge"`
}
