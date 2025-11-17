package handlers

import (
	"net/http"

	"github.com/gin-gonic/gin"
	
	"ingress-manager-backend/internal/models"
)

// CreateAPIToken handles POST /api/v1/api-tokens
func (h *Handler) CreateAPIToken(c *gin.Context) {
	var req models.CreateTokenRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid request"})
		return
	}

	token, fullToken, err := h.APITokenManager.CreateToken(req)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	c.JSON(http.StatusOK, models.CreateTokenResponse{
		Token:     *token,
		FullToken: fullToken,
	})
}

// ListAPITokens handles GET /api/v1/api-tokens
func (h *Handler) ListAPITokens(c *gin.Context) {
	tokens := h.APITokenManager.GetAllTokens()
	c.JSON(http.StatusOK, gin.H{"tokens": tokens})
}

// GetAPIToken handles GET /api/v1/api-tokens/:id
func (h *Handler) GetAPIToken(c *gin.Context) {
	id := c.Param("id")
	token := h.APITokenManager.GetTokenByID(id)
	if token == nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Token not found"})
		return
	}
	c.JSON(http.StatusOK, token)
}

// DeleteAPIToken handles DELETE /api/v1/api-tokens/:id
func (h *Handler) DeleteAPIToken(c *gin.Context) {
	id := c.Param("id")
	if err := h.APITokenManager.DeleteToken(id); err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": err.Error()})
		return
	}
	c.JSON(http.StatusOK, gin.H{"message": "Token deleted successfully"})
}

// RevokeAPIToken handles POST /api/v1/api-tokens/:id/revoke
func (h *Handler) RevokeAPIToken(c *gin.Context) {
	id := c.Param("id")
	if err := h.APITokenManager.RevokeToken(id); err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": err.Error()})
		return
	}
	c.JSON(http.StatusOK, gin.H{"message": "Token revoked successfully"})
}

