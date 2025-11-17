package models

type ClusterConfig struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	Endpoint    string `json:"endpoint,omitempty"`
	Kubeconfig  string `json:"kubeconfig,omitempty"` // Base64 encoded kubeconfig
	InCluster   bool   `json:"inCluster,omitempty"`  // If true, use in-cluster config
	IsActive    bool   `json:"isActive,omitempty"`   // Current active cluster
	Description string `json:"description,omitempty"`
}

type CreateClusterRequest struct {
	Name        string `json:"name" binding:"required"`
	Kubeconfig  string `json:"kubeconfig" binding:"required"`
	Endpoint    string `json:"endpoint,omitempty"`
	Description string `json:"description,omitempty"`
	InCluster   bool   `json:"inCluster,omitempty"`
}
