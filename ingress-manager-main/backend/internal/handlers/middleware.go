package handlers

import (
	"net/http"
	"strings"

	"github.com/gin-gonic/gin"
)

// APITokenAuthMiddleware handles API token authentication
func (h *Handler) APITokenAuthMiddleware() gin.HandlerFunc {
	return func(c *gin.Context) {
		// Allow auth endpoints without authentication
		path := c.Request.URL.Path
		if strings.HasPrefix(path, "/api/v1/auth") {
			c.Next()
			return
		}

		// Check for API token in Authorization header
		authHeader := c.GetHeader("Authorization")
		if authHeader != "" && strings.HasPrefix(authHeader, "Bearer ") {
			tokenString := strings.TrimPrefix(authHeader, "Bearer ")
			tokenString = strings.TrimSpace(tokenString)

			// Check if this is an API token (starts with "ing_")
			if strings.HasPrefix(tokenString, "ing_") {
				token, err := h.APITokenManager.ValidateToken(tokenString)
				if err == nil && token != nil {
					// Valid API token - store in context and allow
					c.Set("apiToken", token)
					c.Set("authenticated", true)
					c.Next()
					return
				}
				// Invalid API token - return specific error message
				errorMsg := "Invalid API token"
				if err != nil {
					errorMsg = err.Error()
				}
				c.JSON(http.StatusUnauthorized, gin.H{"error": errorMsg})
				c.Abort()
				return
			}
		}

		// Fall back to session authentication
		if !h.AuthManager.IsAuthenticated(c) {
			c.JSON(http.StatusUnauthorized, gin.H{"error": "Unauthorized"})
			c.Abort()
			return
		}

		c.Next()
	}
}

// ClusterMiddleware handles cluster context
func (h *Handler) ClusterMiddleware() gin.HandlerFunc {
	return func(c *gin.Context) {
		// Check for cluster header or query param
		clusterID := c.GetHeader("X-Cluster-ID")
		if clusterID == "" {
			clusterID = c.Query("cluster")
		}

		if clusterID != "" {
			conn := h.ClusterManager.GetCluster(clusterID)
			if conn != nil {
				// Set cluster connection in context
				c.Set("cluster", conn)
				c.Set("clientset", conn.Clientset)
				c.Set("dynamicClient", conn.DynamicClient)
			} else {
				c.JSON(http.StatusNotFound, gin.H{"error": "Cluster not found"})
				c.Abort()
				return
			}
		} else {
			// Use current cluster
			conn := h.ClusterManager.GetCurrentCluster()
			if conn != nil {
				c.Set("cluster", conn)
				c.Set("clientset", conn.Clientset)
				c.Set("dynamicClient", conn.DynamicClient)
			} else {
				// Fallback to default clientset/dynamicClient
				c.Set("clientset", h.Clientset)
				c.Set("dynamicClient", h.DynamicClient)
			}
		}

		c.Next()
	}
}

// Helper function to check if request has API token
func (h *Handler) HasAPIToken(c *gin.Context) bool {
	token, exists := c.Get("apiToken")
	return exists && token != nil
}
