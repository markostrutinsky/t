package main

import (
	"fmt"
	"log"
	"os"
	"path/filepath"

	"github.com/gin-contrib/cors"
	"github.com/gin-gonic/gin"
	"k8s.io/client-go/dynamic"
	"k8s.io/client-go/kubernetes"
	"k8s.io/client-go/rest"
	"k8s.io/client-go/tools/clientcmd"

	"ingress-manager-backend/internal/handlers"
	"ingress-manager-backend/internal/managers"
	"ingress-manager-backend/internal/services"
)

func main() {
	config, err := getKubernetesConfig()
	if err != nil {
		log.Fatalf("Failed to get Kubernetes config: %v", err)
	}

	clientset, err := kubernetes.NewForConfig(config)
	if err != nil {
		log.Fatalf("Failed to create Kubernetes client: %v", err)
	}

	dynamicClient, err := dynamic.NewForConfig(config)
	if err != nil {
		log.Fatalf("Failed to create dynamic client: %v", err)
	}

	authManager := managers.NewAuthManager()

	// Get namespace from environment or default
	namespace := os.Getenv("NAMESPACE")
	if namespace == "" {
		namespace = "ingress-manager"
	}

	apiTokenManager := managers.NewAPITokenManager(clientset, namespace)
	clusterManager := managers.NewClusterManager(clientset, namespace)
	cloudflareManager := managers.NewCloudflareManager(clientset, namespace)
	dnsManager := managers.NewDNSManager(clientset, namespace)
	ingressControllerManager := managers.NewIngressControllerManager(clusterManager)

	// Initialize Redis cache (optional - will work without it)
	var cacheService *services.CacheService
	redisURL := os.Getenv("REDIS_URL")
	if redisURL != "" {
		var err error
		cacheService, err = services.NewCacheService(redisURL)
		if err != nil {
			log.Printf("Warning: Failed to connect to Redis, continuing without cache: %v", err)
		} else {
			log.Println("Successfully connected to Redis")
		}
	} else {
		// Try to connect using individual options
		redisAddr := os.Getenv("REDIS_ADDR")
		if redisAddr == "" {
			redisAddr = "localhost:6379"
		}
		redisPassword := os.Getenv("REDIS_PASSWORD")
		redisDB := 0
		if dbStr := os.Getenv("REDIS_DB"); dbStr != "" {
			fmt.Sscanf(dbStr, "%d", &redisDB)
		}

		var err error
		cacheService, err = services.NewCacheServiceFromOptions(redisAddr, redisPassword, redisDB)
		if err != nil {
			log.Printf("Warning: Failed to connect to Redis, continuing without cache: %v", err)
		} else {
			log.Println("Successfully connected to Redis")
		}
	}

	// Create handler with all dependencies
	handler := handlers.NewHandler(
		dynamicClient,
		clientset,
		config,
		authManager,
		apiTokenManager,
		clusterManager,
		cloudflareManager,
		dnsManager,
		ingressControllerManager,
		cacheService,
	)

	router := gin.Default()

	router.Use(cors.New(cors.Config{
		AllowOrigins:     []string{"*"},
		AllowMethods:     []string{"GET", "POST", "PUT", "DELETE", "OPTIONS"},
		AllowHeaders:     []string{"Origin", "Content-Type", "Accept", "Authorization", "X-Cluster-ID"},
		ExposeHeaders:    []string{"Content-Length"},
		AllowCredentials: true,
	}))

	// Health check endpoint for Kubernetes probes (must be at root level, no auth)
	router.GET("/health", func(c *gin.Context) {
		c.JSON(200, gin.H{"status": "ok"})
	})

	api := router.Group("/api/v1")
	{
		api.GET("/health", func(c *gin.Context) {
			c.JSON(200, gin.H{"status": "ok"})
		})

		// Auth endpoints (no auth required)
		auth := api.Group("/auth")
		{
			auth.POST("/login", handler.Login)
			auth.POST("/logout", handler.Logout)
			auth.GET("/info", handler.GetAuthInfo)
		}

		// API Token endpoints (require session auth)
		apiTokens := api.Group("/api-tokens")
		apiTokens.Use(handler.AuthMiddleware())
		{
			apiTokens.POST("", handler.CreateAPIToken)
			apiTokens.GET("", handler.ListAPITokens)
			apiTokens.GET("/:id", handler.GetAPIToken)
			apiTokens.DELETE("/:id", handler.DeleteAPIToken)
			apiTokens.POST("/:id/revoke", handler.RevokeAPIToken)
		}

		// Apply authentication middleware to all other API routes
		// This middleware will check both session tokens and API tokens
		api.Use(handler.APITokenAuthMiddleware())

		// Apply cluster middleware to handle cluster context
		api.Use(handler.ClusterMiddleware())

		// Cluster management endpoints (require session auth)
		clusters := api.Group("/clusters")
		clusters.Use(handler.AuthMiddleware()) // Session auth for cluster management
		{
			clusters.GET("", handler.ListClusters)
			clusters.GET("/:id", handler.GetCluster)
			clusters.POST("", handler.CreateCluster)
			clusters.PUT("/:id", handler.UpdateCluster)
			clusters.DELETE("/:id", handler.DeleteCluster)
			clusters.POST("/:id/switch", handler.SwitchCluster)
		}

		// Ingress controller catalog and discovery
		ingressControllers := api.Group("/ingress-controllers")
		ingressControllers.Use(handler.AuthMiddleware())
		{
			ingressControllers.GET("/catalog", handler.ListIngressControllerCatalog)
			ingressControllers.GET("/installed", handler.ListInstalledIngressControllers)
			ingressControllers.POST("/install", handler.InstallIngressController)
			ingressControllers.POST("/uninstall", handler.UninstallIngressController)
		}

		// Debug endpoint to test nginx ingress pod detection
		api.GET("/debug/nginx-pods", handler.DebugNginxPods)

		// Network topology endpoint
		api.GET("/network/topology", handler.GetNetworkTopology)

		// Ingress routes
		// Note: More specific routes must be registered before less specific ones
		api.GET("/ingresses", handler.GetAllIngresses)
		api.GET("/ingresses/logs/:domain", handler.GetDomainLogs)
		api.GET("/ingresses/:namespace/:name/yaml", handler.GetIngressYAML)
		api.GET("/ingresses/:namespace/:name/logs", handler.GetIngressLogs)
		api.GET("/ingresses/:namespace/:name/status", handler.GetIngressStatus)
		api.GET("/ingresses/:namespace/:name/dns-check", handler.CheckIngressDNS)
		api.POST("/ingresses/:namespace/:name/dns-check", handler.CheckIngressDNS)
		api.GET("/ingresses/:namespace/:name", handler.GetIngress)
		api.POST("/ingresses", handler.CreateIngress)
		api.PUT("/ingresses/:namespace/:name", handler.UpdateIngress)
		api.DELETE("/ingresses/:namespace/:name", handler.DeleteIngress)
		api.POST("/ingresses/:namespace/:name/migrate", handler.MigrateIngress)
		api.GET("/namespaces", handler.GetNamespaces)

		// Certificate routes
		api.GET("/certificates", handler.GetAllCertificates)
		api.GET("/certificates/:namespace/:name", handler.GetCertificate)
		api.GET("/certificates/:namespace/:name/yaml", handler.GetCertificateYAML)
		api.POST("/certificates", handler.CreateCertificate)
		api.PUT("/certificates/:namespace/:name", handler.UpdateCertificate)
		api.POST("/certificates/:namespace/:name/renew", handler.RenewCertificate)
		api.DELETE("/certificates/:namespace/:name", handler.DeleteCertificate)
		api.GET("/issuers", handler.GetIssuers)
		api.GET("/clusterissuers", handler.GetClusterIssuers)
		api.POST("/issuers", handler.CreateIssuer)
		api.PUT("/issuers/:kind/:namespace/:name", handler.UpdateIssuer)
		api.DELETE("/issuers/:kind/:namespace/:name", handler.DeleteIssuer)

		// Cloudflare routes
		api.GET("/cloudflare/configs", handler.ListCloudflareConfigs)
		api.GET("/cloudflare/configs/:id", handler.GetCloudflareConfig)
		api.POST("/cloudflare/configs", handler.CreateCloudflareConfig)
		api.PUT("/cloudflare/configs/:id", handler.UpdateCloudflareConfig)
		api.DELETE("/cloudflare/configs/:id", handler.DeleteCloudflareConfig)
		api.GET("/cloudflare/zones", handler.ListCloudflareZones)
		api.GET("/cloudflare/zones/:zoneId/dns", handler.ListDNSRecords)
		api.POST("/cloudflare/zones/:zoneId/dns", handler.CreateDNSRecord)
		api.PUT("/cloudflare/zones/:zoneId/dns/:recordId", handler.UpdateDNSRecord)
		api.DELETE("/cloudflare/zones/:zoneId/dns/:recordId", handler.DeleteDNSRecord)

		// DNS Management routes (own DNS server)
		// Note: More specific routes (with /records) must be registered before less specific ones
		api.GET("/dns/zones/:id/records", handler.ListDNSZoneRecords)
		api.POST("/dns/zones/:id/records", handler.CreateDNSZoneRecord)
		api.GET("/dns/zones", handler.ListDNSZones)
		api.GET("/dns/zones/:id", handler.GetDNSZone)
		api.POST("/dns/zones", handler.CreateDNSZone)
		api.PUT("/dns/zones/:id", handler.UpdateDNSZone)
		api.DELETE("/dns/zones/:id", handler.DeleteDNSZone)
		api.GET("/dns/records/:id", handler.GetDNSZoneRecord)
		api.PUT("/dns/records/:id", handler.UpdateDNSZoneRecord)
		api.DELETE("/dns/records/:id", handler.DeleteDNSZoneRecord)
	}

	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}

	log.Printf("Server starting on port %s", port)
	if err := router.Run(":" + port); err != nil {
		log.Fatalf("Failed to start server: %v", err)
	}
}

func getKubernetesConfig() (*rest.Config, error) {
	// Try in-cluster config first
	config, err := rest.InClusterConfig()
	if err == nil {
		return config, nil
	}

	// Fall back to kubeconfig
	home := os.Getenv("HOME")
	if home == "" {
		home = os.Getenv("USERPROFILE")
	}
	kubeconfig := filepath.Join(home, ".kube", "config")
	if _, err := os.Stat(kubeconfig); os.IsNotExist(err) {
		return nil, err
	}
	return clientcmd.BuildConfigFromFlags("", kubeconfig)
}
