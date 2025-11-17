package handlers

import (
	"net/http"

	"github.com/gin-gonic/gin"

	"ingress-manager-backend/internal/services"
)

// GetNetworkTopology handles GET /api/v1/network/topology
func (h *Handler) GetNetworkTopology(c *gin.Context) {
	namespace := c.Query("namespace")

	networkService := services.NewNetworkService(h.getClientsetFromContext(c), h.getDynamicClientFromContext(c))

	topology, err := networkService.GetNetworkTopology(namespace)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	c.JSON(http.StatusOK, topology)
}
