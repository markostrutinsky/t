package handlers

import (
	"encoding/base64"
	"fmt"
	"net/http"

	"github.com/gin-gonic/gin"
	
	"ingress-manager-backend/internal/models"
)

// ListClusters handles GET /api/v1/clusters
func (h *Handler) ListClusters(c *gin.Context) {
	clusters := h.ClusterManager.GetAllClusters()
	currentID := h.ClusterManager.GetCurrentID()
	c.JSON(http.StatusOK, gin.H{"clusters": clusters, "current": currentID})
}

// GetCluster handles GET /api/v1/clusters/:id
func (h *Handler) GetCluster(c *gin.Context) {
	id := c.Param("id")
	cluster := h.ClusterManager.GetCluster(id)
	if cluster == nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Cluster not found"})
		return
	}

	// Don't return kubeconfig in response
	config := *cluster.Config
	config.Kubeconfig = ""
	c.JSON(http.StatusOK, config)
}

// CreateCluster handles POST /api/v1/clusters
func (h *Handler) CreateCluster(c *gin.Context) {
	var req models.CreateClusterRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	// Generate cluster ID
	clusterID := fmt.Sprintf("cluster-%d", len(h.ClusterManager.GetAllClusters())+1)

	config := &models.ClusterConfig{
		ID:          clusterID,
		Name:        req.Name,
		Endpoint:    req.Endpoint,
		Description: req.Description,
		InCluster:   req.InCluster,
	}

	if !req.InCluster {
		// Decode base64 kubeconfig if needed
		var kubeconfigData string
		if req.Kubeconfig != "" {
			// Check if already base64 encoded
			_, err := base64.StdEncoding.DecodeString(req.Kubeconfig)
			if err != nil {
				// Not base64, encode it
				kubeconfigData = base64.StdEncoding.EncodeToString([]byte(req.Kubeconfig))
			} else {
				// Already base64
				kubeconfigData = req.Kubeconfig
			}
		}
		config.Kubeconfig = kubeconfigData
	}

	if err := h.ClusterManager.CreateCluster(config); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	// Reload to get the cluster
	cluster := h.ClusterManager.GetCluster(clusterID)
	if cluster == nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to load cluster after creation"})
		return
	}

	resultConfig := *cluster.Config
	resultConfig.Kubeconfig = ""
	c.JSON(http.StatusCreated, resultConfig)
}

// UpdateCluster handles PUT /api/v1/clusters/:id
func (h *Handler) UpdateCluster(c *gin.Context) {
	id := c.Param("id")
	var req struct {
		Name        string `json:"name,omitempty"`
		Kubeconfig  string `json:"kubeconfig,omitempty"`
		Endpoint    string `json:"endpoint,omitempty"`
		Description string `json:"description,omitempty"`
	}

	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	// Get existing cluster
	existing := h.ClusterManager.GetCluster(id)
	if existing == nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Cluster not found"})
		return
	}

	config := *existing.Config
	if req.Name != "" {
		config.Name = req.Name
	}
	if req.Endpoint != "" {
		config.Endpoint = req.Endpoint
	}
	if req.Description != "" {
		config.Description = req.Description
	}
	if req.Kubeconfig != "" {
		// Decode base64 kubeconfig if needed
		_, err := base64.StdEncoding.DecodeString(req.Kubeconfig)
		if err != nil {
			// Not base64, encode it
			config.Kubeconfig = base64.StdEncoding.EncodeToString([]byte(req.Kubeconfig))
		} else {
			// Already base64
			config.Kubeconfig = req.Kubeconfig
		}
	}

	if err := h.ClusterManager.UpdateCluster(&config); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	// Reload to get updated cluster
	updated := h.ClusterManager.GetCluster(id)
	if updated == nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to load cluster after update"})
		return
	}

	resultConfig := *updated.Config
	resultConfig.Kubeconfig = ""
	c.JSON(http.StatusOK, resultConfig)
}

// DeleteCluster handles DELETE /api/v1/clusters/:id
func (h *Handler) DeleteCluster(c *gin.Context) {
	id := c.Param("id")

	if err := h.ClusterManager.DeleteCluster(id); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	c.JSON(http.StatusOK, gin.H{"message": "Cluster deleted successfully"})
}

// SwitchCluster handles POST /api/v1/clusters/:id/switch
func (h *Handler) SwitchCluster(c *gin.Context) {
	id := c.Param("id")

	if err := h.ClusterManager.SetCurrentCluster(id); err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": err.Error()})
		return
	}

	c.JSON(http.StatusOK, gin.H{"message": "Cluster switched successfully", "cluster": id})
}

