package managers

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"log"
	"strings"
	"sync"
	"time"

	corev1 "k8s.io/api/core/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/client-go/kubernetes"
	
	"ingress-manager-backend/internal/models"
)

type APIToken = models.APIToken

func minInt(a, b int) int {
	if a < b {
		return a
	}
	return b
}


type APITokenManager struct {
	tokens    map[string]*APIToken // token -> token info
	mutex     sync.RWMutex
	clientset *kubernetes.Clientset
	namespace string
	secretName string
}

func NewAPITokenManager(clientset *kubernetes.Clientset, namespace string) *APITokenManager {
	secretName := "ingress-manager-api-tokens"
	atm := &APITokenManager{
		tokens:     make(map[string]*APIToken),
		clientset:  clientset,
		namespace:  namespace,
		secretName: secretName,
	}
	
	// Load tokens from Kubernetes Secret on startup
	atm.loadTokensFromSecret()
	
	return atm
}

func (atm *APITokenManager) loadTokensFromSecret() {
	ctx := context.Background()
	
	secret, err := atm.clientset.CoreV1().Secrets(atm.namespace).Get(ctx, atm.secretName, metav1.GetOptions{})
	if err != nil {
		log.Printf("API tokens secret not found (will be created on first token): %v", err)
		return
	}
	
	atm.mutex.Lock()
	defer atm.mutex.Unlock()
	
	// Load token hash -> token ID mapping first
	hashToID := make(map[string]string)
	for key, value := range secret.Data {
		if strings.HasPrefix(key, "hash-") {
			tokenID := string(value)
			hash := strings.TrimPrefix(key, "hash-")
			hashToID[hash] = tokenID
		}
	}
	
	// Load each token from secret data and reconstruct token -> token mapping
	for key, value := range secret.Data {
		if strings.HasPrefix(key, "token-") {
			var token APIToken
			if err := json.Unmarshal(value, &token); err != nil {
				log.Printf("Error unmarshaling token %s: %v", key, err)
				continue
			}
			
			// Find the hash that corresponds to this token ID
			var tokenHash string
			for hash, id := range hashToID {
				if id == token.ID {
					tokenHash = hash
					break
				}
			}
			
			if tokenHash == "" {
				log.Printf("Warning: No hash found for token ID %s", token.ID)
				continue
			}
			
			// Decode hash to get original token string
			// Try base64url first (no padding), then standard base64
			tokenBytes, err := base64.URLEncoding.WithPadding(base64.NoPadding).DecodeString(tokenHash)
			if err != nil {
				// Fallback to standard base64
				tokenBytes, err = base64.StdEncoding.DecodeString(tokenHash)
				if err != nil {
					log.Printf("Error decoding token hash for token %s: %v", token.ID, err)
					continue
				}
			}
			
			fullToken := string(tokenBytes)
			atm.tokens[fullToken] = &token
		}
	}
	
	log.Printf("Loaded %d API tokens from secret", len(atm.tokens))
}

// sanitizeSecretKey replaces invalid characters in Secret keys with valid ones
// Kubernetes Secret keys must only contain alphanumeric characters, '-', '_' or '.'
func sanitizeSecretKey(key string) string {
	// Replace invalid characters with underscores
	key = strings.ReplaceAll(key, "=", "_")
	key = strings.ReplaceAll(key, "+", "-")
	key = strings.ReplaceAll(key, "/", "-")
	return key
}

// unsanitizeSecretKey reverses sanitizeSecretKey
func unsanitizeSecretKey(key string) string {
	key = strings.ReplaceAll(key, "_", "=")
	key = strings.ReplaceAll(key, "-", "+")
	// Note: We can't distinguish between + and / from -, so we'll use base64url encoding
	return key
}

func (atm *APITokenManager) saveTokensToSecret() error {
	ctx := context.Background()
	
	atm.mutex.RLock()
	defer atm.mutex.RUnlock()
	
	// Create secret data with all tokens
	secretData := make(map[string][]byte)
	
	// Store token hash -> token mapping
	for tokenStr, token := range atm.tokens {
		// Use sanitized token ID for key
		sanitizedID := sanitizeSecretKey(token.ID)
		tokenKey := fmt.Sprintf("token-%s", sanitizedID)
		tokenJSON, err := json.Marshal(token)
		if err != nil {
			log.Printf("Error marshaling token %s: %v", token.ID, err)
			continue
		}
		secretData[tokenKey] = tokenJSON
		
		// Also store token hash -> token ID mapping for quick lookup
		// Use base64url encoding (without padding) for better compatibility
		tokenHash := base64.URLEncoding.WithPadding(base64.NoPadding).EncodeToString([]byte(tokenStr))
		secretData[fmt.Sprintf("hash-%s", tokenHash)] = []byte(token.ID)
	}
	
	// Get or create secret
	secret, err := atm.clientset.CoreV1().Secrets(atm.namespace).Get(ctx, atm.secretName, metav1.GetOptions{})
	if err != nil {
		// Create new secret
		secret = &corev1.Secret{
			ObjectMeta: metav1.ObjectMeta{
				Name:      atm.secretName,
				Namespace: atm.namespace,
				Labels: map[string]string{
					"app":                    "ingress-manager",
					"ingress-manager/tokens": "api-tokens",
				},
			},
			Type: corev1.SecretTypeOpaque,
			Data: secretData,
		}
		_, err = atm.clientset.CoreV1().Secrets(atm.namespace).Create(ctx, secret, metav1.CreateOptions{})
		if err != nil {
			return fmt.Errorf("failed to create secret: %v", err)
		}
		log.Printf("Created API tokens secret")
	} else {
		// Update existing secret
		secret.Data = secretData
		_, err = atm.clientset.CoreV1().Secrets(atm.namespace).Update(ctx, secret, metav1.UpdateOptions{})
		if err != nil {
			return fmt.Errorf("failed to update secret: %v", err)
		}
		log.Printf("Updated API tokens secret with %d tokens", len(atm.tokens))
	}
	
	return nil
}

func (atm *APITokenManager) generateTokenID() string {
	b := make([]byte, 16)
	if _, err := rand.Read(b); err != nil {
		log.Printf("Error generating token ID: %v", err)
		return fmt.Sprintf("%d", time.Now().UnixNano())
	}
	// Use base64url encoding without padding for better Secret key compatibility
	return base64.URLEncoding.WithPadding(base64.NoPadding).EncodeToString(b)
}

func (atm *APITokenManager) generateToken() (string, error) {
	// Generate a 32-byte token and encode it
	b := make([]byte, 32)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	// Use URL-safe base64 encoding
	return "ing_" + base64.URLEncoding.EncodeToString(b), nil
}

// CreateToken creates a new API token
func (atm *APITokenManager) CreateToken(req models.CreateTokenRequest) (*APIToken, string, error) {
	return atm.createToken(req)
}

func (atm *APITokenManager) createToken(req models.CreateTokenRequest) (*APIToken, string, error) {
	fullToken, err := atm.generateToken()
	if err != nil {
		return nil, "", fmt.Errorf("failed to generate token: %v", err)
	}

	tokenID := atm.generateTokenID()
	now := time.Now()

	// Default scopes if not provided
	scopes := req.Scopes
	if len(scopes) == 0 {
		scopes = []string{"ingresses:read", "ingresses:write", "certificates:read", "certificates:write", "domains:read"}
	}

	token := &APIToken{
		ID:          tokenID,
		Name:        req.Name,
		TokenPrefix: fullToken[:minInt(12, len(fullToken))],
		CreatedAt:   now,
		ExpiresAt:   req.ExpiresAt,
		Scopes:      scopes,
		Active:      true,
	}

	atm.mutex.Lock()
	atm.tokens[fullToken] = token
	atm.mutex.Unlock()
	
	// Save to Kubernetes Secret
	if err := atm.saveTokensToSecret(); err != nil {
		log.Printf("Warning: Failed to save token to secret: %v", err)
		// Continue anyway - token is in memory
	}

	log.Printf("Created API token: %s (ID: %s, Name: %s)", token.TokenPrefix, tokenID, req.Name)

	return token, fullToken, nil
}

// ValidateToken validates an API token
func (atm *APITokenManager) ValidateToken(tokenString string) (*APIToken, error) {
	return atm.validateToken(tokenString)
}

func (atm *APITokenManager) validateToken(tokenString string) (*APIToken, error) {
	// Remove "Bearer " prefix if present
	tokenString = strings.TrimPrefix(tokenString, "Bearer ")
	tokenString = strings.TrimSpace(tokenString)

	atm.mutex.RLock()
	token, exists := atm.tokens[tokenString]
	atm.mutex.RUnlock()

	if !exists {
		log.Printf("API token validation failed: token not found (prefix: %s)", tokenString[:minInt(12, len(tokenString))])
		return nil, fmt.Errorf("invalid token")
	}

	if !token.Active {
		log.Printf("API token validation failed: token is revoked (ID: %s, Name: %s)", token.ID, token.Name)
		return nil, fmt.Errorf("token has been revoked")
	}

	// Check expiration
	if token.ExpiresAt != nil && time.Now().After(*token.ExpiresAt) {
		log.Printf("API token validation failed: token expired (ID: %s, Name: %s)", token.ID, token.Name)
		return nil, fmt.Errorf("token has expired")
	}

	// Update last used time (but don't save to secret on every use - too frequent)
	now := time.Now()
	atm.mutex.Lock()
	token.LastUsedAt = &now
	atm.mutex.Unlock()

	log.Printf("API token validated successfully: ID=%s, Name=%s", token.ID, token.Name)
	return token, nil
}

func (atm *APITokenManager) hasScope(token *APIToken, requiredScope string) bool {
	// Check for wildcard permission
	for _, scope := range token.Scopes {
		if scope == "*" || scope == requiredScope {
			return true
		}
		// Check for prefix match (e.g., "ingresses:read" matches "ingresses:*")
		if strings.HasSuffix(scope, ":*") {
			prefix := strings.TrimSuffix(scope, ":*")
			if strings.HasPrefix(requiredScope, prefix+":") {
				return true
			}
		}
	}
	return false
}

// GetAllTokens returns all API tokens
func (atm *APITokenManager) GetAllTokens() []APIToken {
	return atm.getAllTokens()
}

func (atm *APITokenManager) getAllTokens() []APIToken {
	atm.mutex.RLock()
	defer atm.mutex.RUnlock()

	tokens := make([]APIToken, 0, len(atm.tokens))
	for _, token := range atm.tokens {
		// Don't expose full token, only prefix
		tokenCopy := *token
		tokenCopy.Token = "" // Clear full token
		tokens = append(tokens, tokenCopy)
	}

	return tokens
}

// GetTokenByID returns an API token by ID
func (atm *APITokenManager) GetTokenByID(id string) *APIToken {
	return atm.getTokenByID(id)
}

func (atm *APITokenManager) getTokenByID(id string) *APIToken {
	atm.mutex.RLock()
	defer atm.mutex.RUnlock()

	for _, token := range atm.tokens {
		if token.ID == id {
			tokenCopy := *token
			tokenCopy.Token = "" // Clear full token
			return &tokenCopy
		}
	}
	return nil
}

// DeleteToken deletes an API token
func (atm *APITokenManager) DeleteToken(id string) error {
	return atm.deleteToken(id)
}

func (atm *APITokenManager) deleteToken(id string) error {
	atm.mutex.Lock()
	defer atm.mutex.Unlock()

	for tokenStr, token := range atm.tokens {
		if token.ID == id {
			delete(atm.tokens, tokenStr)
			atm.mutex.Unlock()
			
			// Save to Kubernetes Secret
			if err := atm.saveTokensToSecret(); err != nil {
				log.Printf("Warning: Failed to save token deletion to secret: %v", err)
			}
			
			atm.mutex.Lock()
			log.Printf("Deleted API token: %s (ID: %s)", token.TokenPrefix, id)
			return nil
		}
	}
	return fmt.Errorf("token not found")
}

// RevokeToken revokes an API token
func (atm *APITokenManager) RevokeToken(id string) error {
	return atm.revokeToken(id)
}

func (atm *APITokenManager) revokeToken(id string) error {
	atm.mutex.Lock()
	defer atm.mutex.Unlock()

	for _, token := range atm.tokens {
		if token.ID == id {
			token.Active = false
			atm.mutex.Unlock()
			
			// Save to Kubernetes Secret
			if err := atm.saveTokensToSecret(); err != nil {
				log.Printf("Warning: Failed to save token revocation to secret: %v", err)
			}
			
			atm.mutex.Lock()
			log.Printf("Revoked API token: %s (ID: %s)", token.TokenPrefix, id)
			return nil
		}
	}
	return fmt.Errorf("token not found")
}

