package managers

import (
	"context"
	"encoding/json"
	"fmt"
	"log"
	"strings"
	"sync"

	corev1 "k8s.io/api/core/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/client-go/kubernetes"
	
	"ingress-manager-backend/internal/models"
)

type CloudflareManager struct {
	configs   map[string]*models.CloudflareConfig
	mutex     sync.RWMutex
	clientset *kubernetes.Clientset
	namespace string
	secretName string
}

func NewCloudflareManager(clientset *kubernetes.Clientset, namespace string) *CloudflareManager {
	secretName := "ingress-manager-cloudflare-configs"
	cm := &CloudflareManager{
		configs:    make(map[string]*models.CloudflareConfig),
		clientset:  clientset,
		namespace:  namespace,
		secretName: secretName,
	}
	
	cm.loadConfigsFromSecret()
	
	return cm
}

func (cm *CloudflareManager) loadConfigsFromSecret() {
	ctx := context.Background()
	
	secret, err := cm.clientset.CoreV1().Secrets(cm.namespace).Get(ctx, cm.secretName, metav1.GetOptions{})
	if err != nil {
		log.Printf("Cloudflare configs secret not found (will be created on first config): %v", err)
		return
	}
	
	cm.mutex.Lock()
	defer cm.mutex.Unlock()
	
	for key, value := range secret.Data {
		if strings.HasPrefix(key, "config-") {
			var config models.CloudflareConfig
			if err := json.Unmarshal(value, &config); err != nil {
				log.Printf("Error unmarshaling Cloudflare config %s: %v", key, err)
				continue
			}
			// Don't store sensitive data in memory
			config.APIToken = ""
			cm.configs[config.ID] = &config
		}
	}
	
	log.Printf("Loaded %d Cloudflare configs from secret", len(cm.configs))
}

func (cm *CloudflareManager) saveConfigsToSecret() error {
	ctx := context.Background()
	
	cm.mutex.RLock()
	defer cm.mutex.RUnlock()
	
	secretData := make(map[string][]byte)
	
	for _, config := range cm.configs {
		configKey := fmt.Sprintf("config-%s", config.ID)
		configJSON, err := json.Marshal(config)
		if err != nil {
			log.Printf("Error marshaling Cloudflare config %s: %v", config.ID, err)
			continue
		}
		secretData[configKey] = configJSON
	}
	
	secret, err := cm.clientset.CoreV1().Secrets(cm.namespace).Get(ctx, cm.secretName, metav1.GetOptions{})
	if err != nil {
		secret = &corev1.Secret{
			ObjectMeta: metav1.ObjectMeta{
				Name:      cm.secretName,
				Namespace: cm.namespace,
				Labels: map[string]string{
					"app":                    "ingress-manager",
					"ingress-manager/cloudflare": "configs",
				},
			},
			Type: corev1.SecretTypeOpaque,
			Data: secretData,
		}
		_, err = cm.clientset.CoreV1().Secrets(cm.namespace).Create(ctx, secret, metav1.CreateOptions{})
		if err != nil {
			return fmt.Errorf("failed to create secret: %v", err)
		}
		log.Printf("Created Cloudflare configs secret")
	} else {
		secret.Data = secretData
		_, err = cm.clientset.CoreV1().Secrets(cm.namespace).Update(ctx, secret, metav1.UpdateOptions{})
		if err != nil {
			return fmt.Errorf("failed to update secret: %v", err)
		}
		log.Printf("Updated Cloudflare configs secret with %d configs", len(cm.configs))
	}
	
	return nil
}

func (cm *CloudflareManager) generateConfigID() string {
	return fmt.Sprintf("cf-%d", len(cm.configs)+1)
}

// CreateConfig creates a new Cloudflare configuration
func (cm *CloudflareManager) CreateConfig(req models.CreateCloudflareConfigRequest) (*models.CloudflareConfig, error) {
	configID := cm.generateConfigID()
	
	config := &models.CloudflareConfig{
		ID:          configID,
		Name:        req.Name,
		APIToken:    req.APIToken,
		ZoneID:      req.ZoneID,
		Enabled:     req.Enabled,
		Description: req.Description,
	}
	
	cm.mutex.Lock()
	cm.configs[configID] = config
	cm.mutex.Unlock()
	
	if err := cm.saveConfigsToSecret(); err != nil {
		log.Printf("Warning: Failed to save Cloudflare config to secret: %v", err)
	}
	
	// Don't return API token
	config.APIToken = ""
	
	return config, nil
}

// GetAllConfigs returns all Cloudflare configurations
func (cm *CloudflareManager) GetAllConfigs() []models.CloudflareConfig {
	cm.mutex.RLock()
	defer cm.mutex.RUnlock()
	
	configs := make([]models.CloudflareConfig, 0, len(cm.configs))
	for _, config := range cm.configs {
		configCopy := *config
		configCopy.APIToken = ""
		configs = append(configs, configCopy)
	}
	
	return configs
}

// GetConfig returns a Cloudflare configuration by ID
func (cm *CloudflareManager) GetConfig(id string) *models.CloudflareConfig {
	cm.mutex.RLock()
	defer cm.mutex.RUnlock()
	
	config, exists := cm.configs[id]
	if !exists {
		return nil
	}
	
	configCopy := *config
	configCopy.APIToken = ""
	return &configCopy
}

// GetConfigWithToken returns a Cloudflare configuration with API token (for internal use)
func (cm *CloudflareManager) GetConfigWithToken(id string) (*models.CloudflareConfig, error) {
	ctx := context.Background()
	
	cm.mutex.RLock()
	_, exists := cm.configs[id]
	cm.mutex.RUnlock()
	
	if !exists {
		return nil, fmt.Errorf("config not found")
	}
	
	// Load full config with token from secret
	secret, err := cm.clientset.CoreV1().Secrets(cm.namespace).Get(ctx, cm.secretName, metav1.GetOptions{})
	if err != nil {
		return nil, fmt.Errorf("failed to get secret: %v", err)
	}
	
	configKey := fmt.Sprintf("config-%s", id)
	configData, exists := secret.Data[configKey]
	if !exists {
		return nil, fmt.Errorf("config data not found in secret")
	}
	
	var fullConfig models.CloudflareConfig
	if err := json.Unmarshal(configData, &fullConfig); err != nil {
		return nil, fmt.Errorf("failed to unmarshal config: %v", err)
	}
	
	return &fullConfig, nil
}

// UpdateConfig updates a Cloudflare configuration
func (cm *CloudflareManager) UpdateConfig(id string, req models.UpdateCloudflareConfigRequest) (*models.CloudflareConfig, error) {
	cm.mutex.Lock()
	defer cm.mutex.Unlock()
	
	config, exists := cm.configs[id]
	if !exists {
		return nil, fmt.Errorf("config not found")
	}
	
	if req.Name != "" {
		config.Name = req.Name
	}
	if req.APIToken != "" {
		config.APIToken = req.APIToken
	}
	if req.ZoneID != "" {
		config.ZoneID = req.ZoneID
	}
	if req.Enabled != nil {
		config.Enabled = *req.Enabled
	}
	if req.Description != "" {
		config.Description = req.Description
	}
	
	if err := cm.saveConfigsToSecret(); err != nil {
		log.Printf("Warning: Failed to save Cloudflare config update to secret: %v", err)
	}
	
	configCopy := *config
	configCopy.APIToken = ""
	return &configCopy, nil
}

// DeleteConfig deletes a Cloudflare configuration
func (cm *CloudflareManager) DeleteConfig(id string) error {
	cm.mutex.Lock()
	defer cm.mutex.Unlock()
	
	if _, exists := cm.configs[id]; !exists {
		return fmt.Errorf("config not found")
	}
	
	delete(cm.configs, id)
	
	if err := cm.saveConfigsToSecret(); err != nil {
		log.Printf("Warning: Failed to save Cloudflare config deletion to secret: %v", err)
	}
	
	return nil
}

