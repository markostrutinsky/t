package managers

import (
	"context"
	"encoding/base64"
	"fmt"
	"log"
	"sync"

	corev1 "k8s.io/api/core/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/client-go/dynamic"
	"k8s.io/client-go/kubernetes"
	"k8s.io/client-go/rest"
	"k8s.io/client-go/tools/clientcmd"
	
	"ingress-manager-backend/internal/models"
)

type ClusterConnection struct {
	Config        *models.ClusterConfig
	RestConfig    *rest.Config
	Clientset     *kubernetes.Clientset
	DynamicClient dynamic.Interface
}

type ClusterManager struct {
	clusters     map[string]*ClusterConnection
	currentID    string
	mutex        sync.RWMutex
	clientset    *kubernetes.Clientset // For managing secrets
	namespace    string                // Namespace where cluster configs are stored
}

func NewClusterManager(clientset *kubernetes.Clientset, namespace string) *ClusterManager {
	cm := &ClusterManager{
		clusters:  make(map[string]*ClusterConnection),
		clientset: clientset,
		namespace: namespace,
	}

	// Load clusters from Kubernetes Secrets
	cm.loadClustersFromSecrets()

	return cm
}

func (cm *ClusterManager) loadClustersFromSecrets() {
	cm.mutex.Lock()
	defer cm.mutex.Unlock()

	// List all secrets with label "ingress-manager/cluster-config: true"
	secrets, err := cm.clientset.CoreV1().Secrets(cm.namespace).List(context.TODO(), metav1.ListOptions{
		LabelSelector: "ingress-manager/cluster-config=true",
	})

	if err != nil {
		log.Printf("Error loading clusters from secrets: %v", err)
		return
	}

	for _, secret := range secrets.Items {
		clusterID := secret.Name
		clusterName := secret.Labels["ingress-manager/cluster-name"]
		if clusterName == "" {
			clusterName = clusterID
		}

		clusterConfig := &models.ClusterConfig{
			ID:          clusterID,
			Name:        clusterName,
			Description: secret.Labels["ingress-manager/cluster-description"],
		}

		// Check if it's in-cluster config
		if secret.Labels["ingress-manager/in-cluster"] == "true" {
			clusterConfig.InCluster = true
			conn, err := cm.createInClusterConnection(clusterConfig)
			if err != nil {
				log.Printf("Error creating in-cluster connection for %s: %v", clusterID, err)
				continue
			}
			cm.clusters[clusterID] = conn
			if cm.currentID == "" {
				cm.currentID = clusterID
				conn.Config.IsActive = true
			}
			continue
		}

		// Decode kubeconfig from secret
		kubeconfigData, exists := secret.Data["kubeconfig"]
		if !exists {
			log.Printf("Warning: No kubeconfig data in secret %s", clusterID)
			continue
		}

		// Decode base64 kubeconfig
		kubeconfigBytes, err := base64.StdEncoding.DecodeString(string(kubeconfigData))
		if err != nil {
			// Maybe it's already decoded
			kubeconfigBytes = kubeconfigData
		}

		// Parse kubeconfig
		config, err := clientcmd.RESTConfigFromKubeConfig(kubeconfigBytes)
		if err != nil {
			log.Printf("Error parsing kubeconfig for cluster %s: %v", clusterID, err)
			continue
		}

		// Create clientset
		clientset, err := kubernetes.NewForConfig(config)
		if err != nil {
			log.Printf("Error creating clientset for cluster %s: %v", clusterID, err)
			continue
		}

		// Create dynamic client
		dynamicClient, err := dynamic.NewForConfig(config)
		if err != nil {
			log.Printf("Error creating dynamic client for cluster %s: %v", clusterID, err)
			continue
		}

		clusterConfig.Kubeconfig = base64.StdEncoding.EncodeToString(kubeconfigBytes)
		clusterConfig.Endpoint = secret.Labels["ingress-manager/cluster-endpoint"]

		conn := &ClusterConnection{
			Config:        clusterConfig,
			RestConfig:    config,
			Clientset:     clientset,
			DynamicClient: dynamicClient,
		}

		cm.clusters[clusterID] = conn
		if cm.currentID == "" {
			cm.currentID = clusterID
			conn.Config.IsActive = true
		}
	}

	log.Printf("Loaded %d clusters from secrets", len(cm.clusters))
}

func (cm *ClusterManager) createInClusterConnection(config *models.ClusterConfig) (*ClusterConnection, error) {
	restConfig, err := rest.InClusterConfig()
	if err != nil {
		return nil, fmt.Errorf("failed to get in-cluster config: %v", err)
	}

	clientset, err := kubernetes.NewForConfig(restConfig)
	if err != nil {
		return nil, fmt.Errorf("failed to create clientset: %v", err)
	}

	dynamicClient, err := dynamic.NewForConfig(restConfig)
	if err != nil {
		return nil, fmt.Errorf("failed to create dynamic client: %v", err)
	}

	return &ClusterConnection{
		Config:        config,
		RestConfig:    restConfig,
		Clientset:     clientset,
		DynamicClient: dynamicClient,
	}, nil
}

func (cm *ClusterManager) saveClusterToSecret(config *models.ClusterConfig) error {
	secret := &corev1.Secret{
		ObjectMeta: metav1.ObjectMeta{
			Name:      config.ID,
			Namespace: cm.namespace,
			Labels: map[string]string{
				"ingress-manager/cluster-config":   "true",
				"ingress-manager/cluster-name":      config.Name,
				"ingress-manager/cluster-description": config.Description,
				"ingress-manager/cluster-endpoint":  config.Endpoint,
			},
		},
		Type: corev1.SecretTypeOpaque,
	}

	if config.InCluster {
		secret.Labels["ingress-manager/in-cluster"] = "true"
	} else {
		// Decode base64 kubeconfig
		kubeconfigBytes, err := base64.StdEncoding.DecodeString(config.Kubeconfig)
		if err != nil {
			return fmt.Errorf("invalid kubeconfig: %v", err)
		}
		secret.Data = map[string][]byte{
			"kubeconfig": kubeconfigBytes,
		}
	}

	// Try to get existing secret
	existing, err := cm.clientset.CoreV1().Secrets(cm.namespace).Get(context.TODO(), config.ID, metav1.GetOptions{})
	if err != nil {
		// Create new secret
		_, err = cm.clientset.CoreV1().Secrets(cm.namespace).Create(context.TODO(), secret, metav1.CreateOptions{})
		if err != nil {
			return fmt.Errorf("failed to create secret: %v", err)
		}
		log.Printf("Created cluster secret: %s", config.ID)
	} else {
		// Update existing secret
		secret.ResourceVersion = existing.ResourceVersion
		_, err = cm.clientset.CoreV1().Secrets(cm.namespace).Update(context.TODO(), secret, metav1.UpdateOptions{})
		if err != nil {
			return fmt.Errorf("failed to update secret: %v", err)
		}
		log.Printf("Updated cluster secret: %s", config.ID)
	}

	return nil
}

func (cm *ClusterManager) deleteClusterFromSecret(clusterID string) error {
	err := cm.clientset.CoreV1().Secrets(cm.namespace).Delete(context.TODO(), clusterID, metav1.DeleteOptions{})
	if err != nil {
		return fmt.Errorf("failed to delete secret: %v", err)
	}
	log.Printf("Deleted cluster secret: %s", clusterID)
	return nil
}

// GetAllClusters returns all cluster configurations
func (cm *ClusterManager) GetAllClusters() []models.ClusterConfig {
	cm.mutex.RLock()
	defer cm.mutex.RUnlock()

	clusters := make([]models.ClusterConfig, 0, len(cm.clusters))
	for _, conn := range cm.clusters {
		config := *conn.Config
		config.Kubeconfig = "" // Don't return kubeconfig
		clusters = append(clusters, config)
	}
	return clusters
}

// GetCurrentID returns the current cluster ID
func (cm *ClusterManager) GetCurrentID() string {
	cm.mutex.RLock()
	defer cm.mutex.RUnlock()
	return cm.currentID
}

func (cm *ClusterManager) GetCluster(id string) *ClusterConnection {
	cm.mutex.RLock()
	defer cm.mutex.RUnlock()
	return cm.clusters[id]
}

func (cm *ClusterManager) GetCurrentCluster() *ClusterConnection {
	cm.mutex.RLock()
	defer cm.mutex.RUnlock()
	return cm.clusters[cm.currentID]
}

func (cm *ClusterManager) SetCurrentCluster(id string) error {
	cm.mutex.Lock()
	defer cm.mutex.Unlock()

	conn, exists := cm.clusters[id]
	if !exists {
		return fmt.Errorf("cluster not found: %s", id)
	}

	// Mark all clusters as inactive
	for _, c := range cm.clusters {
		c.Config.IsActive = false
	}

	// Mark selected cluster as active
	conn.Config.IsActive = true
	cm.currentID = id

	return nil
}

func (cm *ClusterManager) CreateCluster(config *models.ClusterConfig) error {
	// Generate cluster ID if not provided
	if config.ID == "" {
		config.ID = fmt.Sprintf("cluster-%d", len(cm.clusters)+1)
	}

	// Save to secret
	if err := cm.saveClusterToSecret(config); err != nil {
		return err
	}

	// Reload clusters
	cm.loadClustersFromSecrets()

	return nil
}

func (cm *ClusterManager) UpdateCluster(config *models.ClusterConfig) error {
	return cm.saveClusterToSecret(config)
}

func (cm *ClusterManager) DeleteCluster(id string) error {
	// Delete from secret
	if err := cm.deleteClusterFromSecret(id); err != nil {
		return err
	}

	// Remove from memory
	cm.mutex.Lock()
	delete(cm.clusters, id)
	if cm.currentID == id {
		cm.currentID = ""
		// Set first available cluster as current
		for id := range cm.clusters {
			cm.currentID = id
			break
		}
	}
	cm.mutex.Unlock()

	return nil
}

