package handlers

import (
	"net/http"

	"github.com/gin-gonic/gin"
	
	"ingress-manager-backend/internal/models"
	"ingress-manager-backend/internal/services"
)

// ListCloudflareConfigs handles GET /api/v1/cloudflare/configs
func (h *Handler) ListCloudflareConfigs(c *gin.Context) {
	configs := h.CloudflareManager.GetAllConfigs()
	c.JSON(http.StatusOK, gin.H{"configs": configs})
}

// GetCloudflareConfig handles GET /api/v1/cloudflare/configs/:id
func (h *Handler) GetCloudflareConfig(c *gin.Context) {
	id := c.Param("id")
	config := h.CloudflareManager.GetConfig(id)
	if config == nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Cloudflare config not found"})
		return
	}
	c.JSON(http.StatusOK, config)
}

// CreateCloudflareConfig handles POST /api/v1/cloudflare/configs
func (h *Handler) CreateCloudflareConfig(c *gin.Context) {
	var req models.CreateCloudflareConfigRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	config, err := h.CloudflareManager.CreateConfig(req)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	c.JSON(http.StatusCreated, config)
}

// UpdateCloudflareConfig handles PUT /api/v1/cloudflare/configs/:id
func (h *Handler) UpdateCloudflareConfig(c *gin.Context) {
	id := c.Param("id")
	var req models.UpdateCloudflareConfigRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	config, err := h.CloudflareManager.UpdateConfig(id, req)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	c.JSON(http.StatusOK, config)
}

// DeleteCloudflareConfig handles DELETE /api/v1/cloudflare/configs/:id
func (h *Handler) DeleteCloudflareConfig(c *gin.Context) {
	id := c.Param("id")
	if err := h.CloudflareManager.DeleteConfig(id); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	c.JSON(http.StatusOK, gin.H{"message": "Cloudflare config deleted successfully"})
}

// ListCloudflareZones handles GET /api/v1/cloudflare/zones
func (h *Handler) ListCloudflareZones(c *gin.Context) {
	configID := c.Query("configId")
	if configID == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "configId parameter is required"})
		return
	}

	config, err := h.CloudflareManager.GetConfigWithToken(configID)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Cloudflare config not found"})
		return
	}

	service, err := services.NewCloudflareService(config.APIToken)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	zones, err := service.ListZones()
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	c.JSON(http.StatusOK, gin.H{"zones": zones})
}

// ListDNSRecords handles GET /api/v1/cloudflare/zones/:zoneId/dns
func (h *Handler) ListDNSRecords(c *gin.Context) {
	zoneID := c.Param("zoneId")
	configID := c.Query("configId")
	if configID == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "configId parameter is required"})
		return
	}

	config, err := h.CloudflareManager.GetConfigWithToken(configID)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Cloudflare config not found"})
		return
	}

	service, err := services.NewCloudflareService(config.APIToken)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	records, err := service.ListDNSRecords(zoneID)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	c.JSON(http.StatusOK, gin.H{"records": records})
}

// CreateDNSRecord handles POST /api/v1/cloudflare/zones/:zoneId/dns
func (h *Handler) CreateDNSRecord(c *gin.Context) {
	zoneID := c.Param("zoneId")
	configID := c.Query("configId")
	if configID == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "configId parameter is required"})
		return
	}

	var req models.CreateDNSRecordRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	config, err := h.CloudflareManager.GetConfigWithToken(configID)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Cloudflare config not found"})
		return
	}

	service, err := services.NewCloudflareService(config.APIToken)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	record, err := service.CreateDNSRecord(zoneID, req)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	c.JSON(http.StatusCreated, record)
}

// UpdateDNSRecord handles PUT /api/v1/cloudflare/zones/:zoneId/dns/:recordId
func (h *Handler) UpdateDNSRecord(c *gin.Context) {
	zoneID := c.Param("zoneId")
	recordID := c.Param("recordId")
	configID := c.Query("configId")
	if configID == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "configId parameter is required"})
		return
	}

	var req models.UpdateDNSRecordRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	config, err := h.CloudflareManager.GetConfigWithToken(configID)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Cloudflare config not found"})
		return
	}

	service, err := services.NewCloudflareService(config.APIToken)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	record, err := service.UpdateDNSRecord(zoneID, recordID, req)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	c.JSON(http.StatusOK, record)
}

// DeleteDNSRecord handles DELETE /api/v1/cloudflare/zones/:zoneId/dns/:recordId
func (h *Handler) DeleteDNSRecord(c *gin.Context) {
	zoneID := c.Param("zoneId")
	recordID := c.Param("recordId")
	configID := c.Query("configId")
	if configID == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "configId parameter is required"})
		return
	}

	config, err := h.CloudflareManager.GetConfigWithToken(configID)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Cloudflare config not found"})
		return
	}

	service, err := services.NewCloudflareService(config.APIToken)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	if err := service.DeleteDNSRecord(zoneID, recordID); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	c.JSON(http.StatusOK, gin.H{"message": "DNS record deleted successfully"})
}

