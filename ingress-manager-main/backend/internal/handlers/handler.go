package handlers

import (
	"k8s.io/client-go/dynamic"
	"k8s.io/client-go/kubernetes"
	"k8s.io/client-go/rest"

	"ingress-manager-backend/internal/managers"
	"ingress-manager-backend/internal/services"
)

// Handler holds all dependencies needed for handlers
type Handler struct {
	DynamicClient      dynamic.Interface
	Clientset          *kubernetes.Clientset
	RestConfig         *rest.Config
	AuthManager        *managers.AuthManager
	APITokenManager    *managers.APITokenManager
	ClusterManager     *managers.ClusterManager
	IngressController  *managers.IngressControllerManager
	IngressService     *services.IngressService
	CertificateService *services.CertificateService
	NetworkService     *services.NetworkService
	CloudflareManager  *managers.CloudflareManager
	DNSManager         *managers.DNSManager
	CacheService       *services.CacheService
}

// NewHandler creates a new handler instance
func NewHandler(
	dynamicClient dynamic.Interface,
	clientset *kubernetes.Clientset,
	restConfig *rest.Config,
	authManager *managers.AuthManager,
	apiTokenManager *managers.APITokenManager,
	clusterManager *managers.ClusterManager,
	cloudflareManager *managers.CloudflareManager,
	dnsManager *managers.DNSManager,
	ingressControllerManager *managers.IngressControllerManager,
	cacheService *services.CacheService,
) *Handler {
	return &Handler{
		DynamicClient:      dynamicClient,
		Clientset:          clientset,
		RestConfig:         restConfig,
		AuthManager:        authManager,
		APITokenManager:    apiTokenManager,
		ClusterManager:     clusterManager,
		IngressController:  ingressControllerManager,
		CloudflareManager:  cloudflareManager,
		DNSManager:         dnsManager,
		CacheService:       cacheService,
		IngressService:     services.NewIngressService(clientset),
		CertificateService: services.NewCertificateService(clientset),
		NetworkService:     services.NewNetworkService(clientset, dynamicClient),
	}
}
