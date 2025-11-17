package managers

import (
	"k8s.io/client-go/dynamic"
	"k8s.io/client-go/kubernetes"
)

// App represents the main application structure
type App struct {
	DynamicClient   dynamic.Interface
	Clientset       *kubernetes.Clientset
	AuthManager     *AuthManager
	APITokenManager *APITokenManager
	ClusterManager  *ClusterManager
}

// NewApp creates a new application instance
func NewApp(
	dynamicClient dynamic.Interface,
	clientset *kubernetes.Clientset,
	authManager *AuthManager,
	apiTokenManager *APITokenManager,
	clusterManager *ClusterManager,
) *App {
	return &App{
		DynamicClient:   dynamicClient,
		Clientset:       clientset,
		AuthManager:     authManager,
		APITokenManager: apiTokenManager,
		ClusterManager:  clusterManager,
	}
}
