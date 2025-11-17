package handlers

import (
	"log"
	"net/http"

	"github.com/gin-gonic/gin"

	"ingress-manager-backend/internal/models"
	"ingress-manager-backend/internal/services"
)

// invalidateControllerCache invalidates cache for ingress controller-related data
func (h *Handler) invalidateControllerCache() {
	if h.CacheService == nil {
		return
	}

	// Invalidate installed controllers cache
	h.CacheService.Delete(services.CacheKeyControllerInstalled)
	// Note: Catalog is static and doesn't need invalidation
}

// ListIngressControllerCatalog handles GET /api/v1/ingress-controllers/catalog
func (h *Handler) ListIngressControllerCatalog(c *gin.Context) {
	forceRefresh := c.Query("force") == "true"

	// Try to get from cache first (catalog is static, can cache for long time)
	if h.CacheService != nil && !forceRefresh {
		cacheKey := services.CacheKeyControllerCatalog
		var cachedCatalog []models.IngressControllerCatalogItem
		if err := h.CacheService.Get(cacheKey, &cachedCatalog); err == nil {
			log.Printf("Cache hit for ingress controller catalog")
			c.JSON(http.StatusOK, gin.H{
				"catalog": cachedCatalog,
			})
			return
		}
		log.Printf("Cache miss for ingress controller catalog")
	}

	catalog := h.IngressController.ListCatalog()

	// Cache the result (catalog is static, use long TTL)
	if h.CacheService != nil {
		cacheKey := services.CacheKeyControllerCatalog
		if err := h.CacheService.Set(cacheKey, catalog, services.TTLLong); err != nil {
			log.Printf("Warning: Failed to cache ingress controller catalog: %v", err)
		}
	}

	c.JSON(http.StatusOK, gin.H{
		"catalog": catalog,
	})
}

// ListInstalledIngressControllers handles GET /api/v1/ingress-controllers/installed
func (h *Handler) ListInstalledIngressControllers(c *gin.Context) {
	forceRefresh := c.Query("force") == "true"

	// Try to get from cache first
	if h.CacheService != nil && !forceRefresh {
		cacheKey := services.CacheKeyControllerInstalled
		var cachedInstallations []models.IngressControllerInstallation
		if err := h.CacheService.Get(cacheKey, &cachedInstallations); err == nil {
			log.Printf("Cache hit for installed ingress controllers")
			c.JSON(http.StatusOK, gin.H{
				"installed": cachedInstallations,
			})
			return
		}
		log.Printf("Cache miss for installed ingress controllers")
	}

	clientset := h.getClientsetFromContext(c)
	installations, err := h.IngressController.ListInstalled(c.Request.Context(), clientset)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"error": err.Error(),
		})
		return
	}

	// Cache the result (installations can change, use medium TTL)
	if h.CacheService != nil {
		cacheKey := services.CacheKeyControllerInstalled
		if err := h.CacheService.Set(cacheKey, installations, services.TTLMedium); err != nil {
			log.Printf("Warning: Failed to cache installed ingress controllers: %v", err)
		}
	}

	c.JSON(http.StatusOK, gin.H{
		"installed": installations,
	})
}

// InstallIngressController handles POST /api/v1/ingress-controllers/install
func (h *Handler) InstallIngressController(c *gin.Context) {
	var req models.InstallIngressControllerRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"error": err.Error(),
		})
		return
	}

	cluster := h.getClusterFromContext(c)
	if cluster == nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"error": "No cluster connection available",
		})
		return
	}
	clientset := h.getClientsetFromContext(c)

	if err := h.IngressController.InstallController(c.Request.Context(), cluster, req.ControllerID, req.Namespace, req.Values); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"error": err.Error(),
		})
		return
	}

	// Invalidate cache for installed controllers
	h.invalidateControllerCache()

	installations, err := h.IngressController.ListInstalled(c.Request.Context(), clientset)
	if err != nil {
		c.JSON(http.StatusOK, gin.H{
			"message": "Controller installation triggered, but failed to refresh installed list",
		})
		return
	}

	// Update cache with new installations
	if h.CacheService != nil {
		cacheKey := services.CacheKeyControllerInstalled
		if err := h.CacheService.Set(cacheKey, installations, services.TTLMedium); err != nil {
			log.Printf("Warning: Failed to cache installed ingress controllers: %v", err)
		}
	}

	c.JSON(http.StatusOK, gin.H{
		"message":      "Controller installation triggered",
		"installed":    installations,
		"controllerId": req.ControllerID,
	})
}

// UninstallIngressController handles POST /api/v1/ingress-controllers/uninstall
func (h *Handler) UninstallIngressController(c *gin.Context) {
	var req models.UninstallIngressControllerRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"error": err.Error(),
		})
		return
	}

	cluster := h.getClusterFromContext(c)
	if cluster == nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"error": "No cluster connection available",
		})
		return
	}
	clientset := h.getClientsetFromContext(c)

	if err := h.IngressController.UninstallController(c.Request.Context(), cluster, req.ControllerID, req.Namespace, req.Purge); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"error": err.Error(),
		})
		return
	}

	// Invalidate cache for installed controllers
	h.invalidateControllerCache()

	installations, err := h.IngressController.ListInstalled(c.Request.Context(), clientset)
	if err != nil {
		c.JSON(http.StatusOK, gin.H{
			"message": "Controller uninstall triggered, but failed to refresh installed list",
		})
		return
	}

	// Update cache with new installations
	if h.CacheService != nil {
		cacheKey := services.CacheKeyControllerInstalled
		if err := h.CacheService.Set(cacheKey, installations, services.TTLMedium); err != nil {
			log.Printf("Warning: Failed to cache installed ingress controllers: %v", err)
		}
	}

	c.JSON(http.StatusOK, gin.H{
		"message":      "Controller uninstall triggered",
		"installed":    installations,
		"controllerId": req.ControllerID,
	})
}
