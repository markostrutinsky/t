package handlers

import (
	"fmt"
	"log"
	"net/http"

	"github.com/gin-gonic/gin"

	"ingress-manager-backend/internal/models"
	"ingress-manager-backend/internal/services"
)

// invalidateDNSCache invalidates cache for DNS-related data
func (h *Handler) invalidateDNSCache(zoneID, recordID string) {
	if h.CacheService == nil {
		return
	}

	// Invalidate zone list
	h.CacheService.Delete(services.CacheKeyDNSZoneList)

	// Invalidate specific zone
	if zoneID != "" {
		cacheKey := fmt.Sprintf(services.CacheKeyDNSZone, zoneID)
		h.CacheService.Delete(cacheKey)
		
		recordsKey := fmt.Sprintf(services.CacheKeyDNSZoneRecords, zoneID)
		h.CacheService.Delete(recordsKey)
	}

	// Invalidate specific record
	if recordID != "" {
		cacheKey := fmt.Sprintf(services.CacheKeyDNSRecord, recordID)
		h.CacheService.Delete(cacheKey)
	}
}

// ListDNSZones handles GET /api/v1/dns/zones
func (h *Handler) ListDNSZones(c *gin.Context) {
	forceRefresh := c.Query("force") == "true"

	// Try to get from cache first
	if h.CacheService != nil && !forceRefresh {
		cacheKey := services.CacheKeyDNSZoneList
		var cachedZones []models.DNSZone
		if err := h.CacheService.Get(cacheKey, &cachedZones); err == nil {
			log.Printf("Cache hit for DNS zones")
			c.JSON(http.StatusOK, cachedZones)
			return
		}
		log.Printf("Cache miss for DNS zones")
	}

	zones := h.DNSManager.GetAllZones()

	// Cache the result
	if h.CacheService != nil {
		cacheKey := services.CacheKeyDNSZoneList
		if err := h.CacheService.Set(cacheKey, zones, services.TTLMedium); err != nil {
			log.Printf("Warning: Failed to cache DNS zones: %v", err)
		}
	}

	c.JSON(http.StatusOK, zones)
}

// GetDNSZone handles GET /api/v1/dns/zones/:id
func (h *Handler) GetDNSZone(c *gin.Context) {
	id := c.Param("id")
	forceRefresh := c.Query("force") == "true"

	// Try to get from cache first
	if h.CacheService != nil && !forceRefresh {
		cacheKey := fmt.Sprintf(services.CacheKeyDNSZone, id)
		var cachedZone models.DNSZone
		if err := h.CacheService.Get(cacheKey, &cachedZone); err == nil {
			log.Printf("Cache hit for DNS zone %s", id)
			c.JSON(http.StatusOK, cachedZone)
			return
		}
		log.Printf("Cache miss for DNS zone %s", id)
	}

	zone := h.DNSManager.GetZone(id)
	if zone == nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "DNS zone not found"})
		return
	}

	// Cache the result
	if h.CacheService != nil {
		cacheKey := fmt.Sprintf(services.CacheKeyDNSZone, id)
		if err := h.CacheService.Set(cacheKey, zone, services.TTLMedium); err != nil {
			log.Printf("Warning: Failed to cache DNS zone %s: %v", id, err)
		}
	}

	c.JSON(http.StatusOK, zone)
}

// CreateDNSZone handles POST /api/v1/dns/zones
func (h *Handler) CreateDNSZone(c *gin.Context) {
	var req models.CreateDNSZoneRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		log.Printf("Error binding JSON for CreateDNSZone: %v", err)
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	log.Printf("Creating DNS zone: name=%s, enabled=%v", req.Name, req.Enabled)

	// Create zone in a goroutine to avoid blocking, but we still wait for result
	zone, err := h.DNSManager.CreateZone(req)
	if err != nil {
		log.Printf("Error creating DNS zone: %v", err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	// Invalidate cache
	h.invalidateDNSCache(zone.ID, "")

	log.Printf("DNS zone created successfully: id=%s, name=%s", zone.ID, zone.Name)
	c.JSON(http.StatusCreated, zone)
}

// UpdateDNSZone handles PUT /api/v1/dns/zones/:id
func (h *Handler) UpdateDNSZone(c *gin.Context) {
	id := c.Param("id")
	var req models.UpdateDNSZoneRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	zone, err := h.DNSManager.UpdateZone(id, req)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	// Invalidate cache
	h.invalidateDNSCache(id, "")

	c.JSON(http.StatusOK, zone)
}

// DeleteDNSZone handles DELETE /api/v1/dns/zones/:id
func (h *Handler) DeleteDNSZone(c *gin.Context) {
	id := c.Param("id")
	if err := h.DNSManager.DeleteZone(id); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	// Invalidate cache
	h.invalidateDNSCache(id, "")

	c.JSON(http.StatusOK, gin.H{"message": "DNS zone deleted successfully"})
}

// ListDNSZoneRecords handles GET /api/v1/dns/zones/:id/records
func (h *Handler) ListDNSZoneRecords(c *gin.Context) {
	zoneID := c.Param("id")
	forceRefresh := c.Query("force") == "true"

	// Try to get from cache first
	if h.CacheService != nil && !forceRefresh {
		cacheKey := fmt.Sprintf(services.CacheKeyDNSZoneRecords, zoneID)
		var cachedRecords []models.DNSRecord
		if err := h.CacheService.Get(cacheKey, &cachedRecords); err == nil {
			log.Printf("Cache hit for DNS zone records %s", zoneID)
			c.JSON(http.StatusOK, cachedRecords)
			return
		}
		log.Printf("Cache miss for DNS zone records %s", zoneID)
	}

	records := h.DNSManager.GetRecordsByZone(zoneID)

	// Cache the result
	if h.CacheService != nil {
		cacheKey := fmt.Sprintf(services.CacheKeyDNSZoneRecords, zoneID)
		if err := h.CacheService.Set(cacheKey, records, services.TTLMedium); err != nil {
			log.Printf("Warning: Failed to cache DNS zone records %s: %v", zoneID, err)
		}
	}

	c.JSON(http.StatusOK, records)
}

// GetDNSZoneRecord handles GET /api/v1/dns/records/:id
func (h *Handler) GetDNSZoneRecord(c *gin.Context) {
	id := c.Param("id")
	forceRefresh := c.Query("force") == "true"

	// Try to get from cache first
	if h.CacheService != nil && !forceRefresh {
		cacheKey := fmt.Sprintf(services.CacheKeyDNSRecord, id)
		var cachedRecord models.DNSRecord
		if err := h.CacheService.Get(cacheKey, &cachedRecord); err == nil {
			log.Printf("Cache hit for DNS record %s", id)
			c.JSON(http.StatusOK, cachedRecord)
			return
		}
		log.Printf("Cache miss for DNS record %s", id)
	}

	record := h.DNSManager.GetRecord(id)
	if record == nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "DNS record not found"})
		return
	}

	// Cache the result
	if h.CacheService != nil {
		cacheKey := fmt.Sprintf(services.CacheKeyDNSRecord, id)
		if err := h.CacheService.Set(cacheKey, record, services.TTLMedium); err != nil {
			log.Printf("Warning: Failed to cache DNS record %s: %v", id, err)
		}
	}

	c.JSON(http.StatusOK, record)
}

// CreateDNSZoneRecord handles POST /api/v1/dns/zones/:id/records
func (h *Handler) CreateDNSZoneRecord(c *gin.Context) {
	zoneID := c.Param("id")
	var req models.CreateDNSZoneRecordRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	req.ZoneID = zoneID
	record, err := h.DNSManager.CreateRecord(req)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	// Invalidate cache
	h.invalidateDNSCache(zoneID, record.ID)

	c.JSON(http.StatusCreated, record)
}

// UpdateDNSZoneRecord handles PUT /api/v1/dns/records/:id
func (h *Handler) UpdateDNSZoneRecord(c *gin.Context) {
	id := c.Param("id")
	var req models.UpdateDNSZoneRecordRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	record, err := h.DNSManager.UpdateRecord(id, req)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	// Invalidate cache (need to get zoneID from record)
	if record != nil {
		h.invalidateDNSCache(record.ZoneID, id)
	}

	c.JSON(http.StatusOK, record)
}

// DeleteDNSZoneRecord handles DELETE /api/v1/dns/records/:id
func (h *Handler) DeleteDNSZoneRecord(c *gin.Context) {
	id := c.Param("id")
	// Get record first to know zoneID for cache invalidation
	record := h.DNSManager.GetRecord(id)
	zoneID := ""
	if record != nil {
		zoneID = record.ZoneID
	}

	if err := h.DNSManager.DeleteRecord(id); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	// Invalidate cache
	h.invalidateDNSCache(zoneID, id)

	c.JSON(http.StatusOK, gin.H{"message": "DNS record deleted successfully"})
}

