package managers

import (
	"crypto/rand"
	"encoding/base64"
	"fmt"
	"io/ioutil"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
	
	"ingress-manager-backend/internal/models"
)

type LoginRequest = models.LoginRequest
type LoginResponse = models.LoginResponse

func min(a, b int) int {
	if a < b {
		return a
	}
	return b
}

type AuthManager struct {
	enabled         bool
	adminUsername   string
	adminPassword   string
	sessionTimeout  time.Duration
	sessions        map[string]time.Time
	sessionsMutex   sync.RWMutex
	secretPath      string
}


func NewAuthManager() *AuthManager {
	auth := &AuthManager{
		sessions: make(map[string]time.Time),
	}

	auth.enabled = os.Getenv("AUTH_ENABLED") == "true"
	if !auth.enabled {
		log.Println("Authentication is disabled")
		return auth
	}

	secretName := os.Getenv("AUTH_SECRET_NAME")
	if secretName == "" {
		secretName = "ingress-manager-auth"
	}

	// Read credentials from mounted secret
	auth.secretPath = "/etc/auth"
	usernameFile := filepath.Join(auth.secretPath, "admin-username")
	passwordFile := filepath.Join(auth.secretPath, "admin-password")

	// Read username
	if data, err := ioutil.ReadFile(usernameFile); err == nil {
		// Kubernetes secrets are already base64 decoded when mounted as files
		// Just read the plain text - no need to decode
		auth.adminUsername = strings.TrimSpace(string(data))
		log.Printf("Loaded admin username: '%s' (length: %d)", auth.adminUsername, len(auth.adminUsername))
	} else {
		auth.adminUsername = "admin"
		log.Printf("Warning: Could not read admin username from secret, using default: %v", err)
	}

	// Read password
	if data, err := ioutil.ReadFile(passwordFile); err == nil {
		// Kubernetes secrets are already base64 decoded when mounted as files
		// The data field in Secret is base64 encoded, but Kubernetes automatically
		// decodes it when mounting as a volume, so the file contains plain text
		// We should NOT decode again - just read the plain text
		auth.adminPassword = strings.TrimSpace(string(data))
		log.Printf("Loaded admin password (plain text from mounted secret, length: %d)", len(auth.adminPassword))
		// Log first few chars for debugging (but not full password for security)
		if len(auth.adminPassword) > 0 {
			preview := auth.adminPassword[:min(10, len(auth.adminPassword))]
			log.Printf("Password preview: '%s...' (total length: %d)", preview, len(auth.adminPassword))
		}
	} else {
		log.Printf("Error: Could not read admin password from secret: %v", err)
		auth.enabled = false
		return auth
	}

	// Parse session timeout
	timeoutStr := os.Getenv("AUTH_SESSION_TIMEOUT")
	if timeoutStr == "" {
		auth.sessionTimeout = 24 * time.Hour
	} else {
		var seconds int64
		if _, err := fmt.Sscanf(timeoutStr, "%d", &seconds); err == nil {
			auth.sessionTimeout = time.Duration(seconds) * time.Second
		} else {
			auth.sessionTimeout = 24 * time.Hour
		}
	}

	log.Printf("Authentication enabled for user: %s", auth.adminUsername)
	log.Printf("Session timeout: %v", auth.sessionTimeout)

	// Cleanup expired sessions periodically
	go auth.cleanupSessions()

	return auth
}

func (am *AuthManager) cleanupSessions() {
	ticker := time.NewTicker(5 * time.Minute)
	defer ticker.Stop()

	for range ticker.C {
		now := time.Now()
		am.sessionsMutex.Lock()
		for token, expiresAt := range am.sessions {
			if now.After(expiresAt) {
				delete(am.sessions, token)
			}
		}
		am.sessionsMutex.Unlock()
	}
}

func (am *AuthManager) generateToken() (string, error) {
	b := make([]byte, 32)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return base64.URLEncoding.EncodeToString(b), nil
}

// Login handles login requests
func (am *AuthManager) Login(c *gin.Context) {
	am.login(c)
}

func (am *AuthManager) login(c *gin.Context) {
	if !am.enabled {
		c.JSON(http.StatusOK, gin.H{"message": "Authentication is disabled"})
		return
	}

	var req LoginRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid request"})
		return
	}

	// Trim whitespace from request
	req.Username = strings.TrimSpace(req.Username)
	req.Password = strings.TrimSpace(req.Password)

	log.Printf("Login attempt: username='%s' (expected: '%s'), password length=%d (expected: %d)",
		req.Username, am.adminUsername, len(req.Password), len(am.adminPassword))

	// Debug: show first few characters of both passwords
	reqPreview := req.Password[:min(10, len(req.Password))]
	expectedPreview := am.adminPassword[:min(10, len(am.adminPassword))]
	log.Printf("Login password preview: '%s...' vs expected: '%s...'", reqPreview, expectedPreview)

	usernameMatch := req.Username == am.adminUsername
	passwordMatch := req.Password == am.adminPassword
	
	if !usernameMatch || !passwordMatch {
		log.Printf("Login failed: username match=%v, password match=%v", usernameMatch, passwordMatch)
		if !passwordMatch {
			log.Printf("Password mismatch: received '%s' (len=%d) vs expected '%s' (len=%d)",
				req.Password, len(req.Password), am.adminPassword, len(am.adminPassword))
		}
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Invalid username or password"})
		return
	}

	token, err := am.generateToken()
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to generate token"})
		return
	}

	expiresAt := time.Now().Add(am.sessionTimeout)
	am.sessionsMutex.Lock()
	am.sessions[token] = expiresAt
	am.sessionsMutex.Unlock()

	c.JSON(http.StatusOK, LoginResponse{
		Token:     token,
		ExpiresAt: expiresAt.Format(time.RFC3339),
	})
}

// Logout handles logout requests
func (am *AuthManager) Logout(c *gin.Context) {
	am.logout(c)
}

func (am *AuthManager) logout(c *gin.Context) {
	token := am.getTokenFromRequest(c)
	if token != "" {
		am.sessionsMutex.Lock()
		delete(am.sessions, token)
		am.sessionsMutex.Unlock()
	}
	c.JSON(http.StatusOK, gin.H{"message": "Logged out successfully"})
}

func (am *AuthManager) getTokenFromRequest(c *gin.Context) string {
	// Try to get token from Authorization header
	authHeader := c.GetHeader("Authorization")
	if authHeader != "" && strings.HasPrefix(authHeader, "Bearer ") {
		return strings.TrimPrefix(authHeader, "Bearer ")
	}

	// Try to get token from cookie
	if cookie, err := c.Cookie("auth-token"); err == nil {
		return cookie
	}

	return ""
}

// IsAuthenticated checks if the request is authenticated
func (am *AuthManager) IsAuthenticated(c *gin.Context) bool {
	return am.isAuthenticated(c)
}

func (am *AuthManager) isAuthenticated(c *gin.Context) bool {
	if !am.enabled {
		return true
	}

	// Check for API token first (for external API access)
	authHeader := c.GetHeader("Authorization")
	if authHeader != "" && strings.HasPrefix(authHeader, "Bearer ") {
		tokenString := strings.TrimPrefix(authHeader, "Bearer ")
		// Check if this is an API token (starts with "ing_")
		if strings.HasPrefix(tokenString, "ing_") {
			// API token authentication - handled by API token middleware
			// This will be checked in the API token middleware
			return true // Let API token middleware handle it
		}
	}

	// Regular session token authentication
	token := am.getTokenFromRequest(c)
	if token == "" {
		return false
	}

	am.sessionsMutex.RLock()
	expiresAt, exists := am.sessions[token]
	am.sessionsMutex.RUnlock()

	if !exists {
		return false
	}

	if time.Now().After(expiresAt) {
		am.sessionsMutex.Lock()
		delete(am.sessions, token)
		am.sessionsMutex.Unlock()
		return false
	}

	return true
}

// AuthMiddleware returns the authentication middleware
func (am *AuthManager) AuthMiddleware() gin.HandlerFunc {
	return am.authMiddleware()
}

func (am *AuthManager) authMiddleware() gin.HandlerFunc {
	return func(c *gin.Context) {
		// Allow auth endpoints without authentication
		path := c.Request.URL.Path
		if strings.HasPrefix(path, "/api/v1/auth") {
			c.Next()
			return
		}

		// Check for API token first
		authHeader := c.GetHeader("Authorization")
		if authHeader != "" && strings.HasPrefix(authHeader, "Bearer ") {
			tokenString := strings.TrimPrefix(authHeader, "Bearer ")
			if strings.HasPrefix(tokenString, "ing_") {
				// API token - let API token middleware handle it
				c.Next()
				return
			}
		}

		if !am.isAuthenticated(c) {
			c.JSON(http.StatusUnauthorized, gin.H{"error": "Unauthorized"})
			c.Abort()
			return
		}

		c.Next()
	}
}

// GetAuthInfo returns authentication info
func (am *AuthManager) GetAuthInfo(c *gin.Context) {
	am.getAuthInfo(c)
}

func (am *AuthManager) getAuthInfo(c *gin.Context) {
	info := gin.H{
		"enabled": am.enabled,
	}

	if !am.enabled {
		c.JSON(http.StatusOK, info)
		return
	}

	info["username"] = am.adminUsername
	info["sessionTimeout"] = am.sessionTimeout.Seconds()

	c.JSON(http.StatusOK, info)
}

