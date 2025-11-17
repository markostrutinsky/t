package handlers

import (
	"github.com/gin-gonic/gin"
)

// Login handles POST /api/v1/auth/login
func (h *Handler) Login(c *gin.Context) {
	h.AuthManager.Login(c)
}

// Logout handles POST /api/v1/auth/logout
func (h *Handler) Logout(c *gin.Context) {
	h.AuthManager.Logout(c)
}

// GetAuthInfo handles GET /api/v1/auth/info
func (h *Handler) GetAuthInfo(c *gin.Context) {
	h.AuthManager.GetAuthInfo(c)
}

// AuthMiddleware returns the authentication middleware
func (h *Handler) AuthMiddleware() gin.HandlerFunc {
	return h.AuthManager.AuthMiddleware()
}
