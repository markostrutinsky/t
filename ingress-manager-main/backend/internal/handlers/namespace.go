package handlers

import (
	"context"
	"net/http"

	"github.com/gin-gonic/gin"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/client-go/dynamic"
	"k8s.io/client-go/kubernetes"
	
	"ingress-manager-backend/internal/managers"
	"ingress-manager-backend/internal/models"
)

// GetNamespaces handles GET /api/v1/namespaces
func (h *Handler) GetNamespaces(c *gin.Context) {
	clientset := h.getClientsetFromContext(c)
	namespaces, err := clientset.CoreV1().Namespaces().List(context.TODO(), metav1.ListOptions{})
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	var result []models.Namespace
	for _, ns := range namespaces.Items {
		result = append(result, models.Namespace{
			Name:   ns.Name,
			Status: string(ns.Status.Phase),
		})
	}

	c.JSON(http.StatusOK, result)
}

// Helper function to get clientset from Gin context
func (h *Handler) getClientsetFromContext(c *gin.Context) *kubernetes.Clientset {
	if clientset, exists := c.Get("clientset"); exists {
		if cs, ok := clientset.(*kubernetes.Clientset); ok {
			return cs
		}
	}
	return h.Clientset
}

// Helper function to get dynamicClient from Gin context
func (h *Handler) getDynamicClientFromContext(c *gin.Context) dynamic.Interface {
	if dynamicClient, exists := c.Get("dynamicClient"); exists {
		if dc, ok := dynamicClient.(dynamic.Interface); ok {
			return dc
		}
	}
	return h.DynamicClient
}

// Helper function to get cluster connection from Gin context
func (h *Handler) getClusterFromContext(c *gin.Context) *managers.ClusterConnection {
	if cluster, exists := c.Get("cluster"); exists {
		if conn, ok := cluster.(*managers.ClusterConnection); ok && conn != nil {
			return conn
		}
	}
	// Fallback: use current cluster from ClusterManager
	if h.ClusterManager != nil {
		if currentCluster := h.ClusterManager.GetCurrentCluster(); currentCluster != nil {
			return currentCluster
		}
	}
	// Last resort: create fallback connection from default clientset/dynamicClient/RestConfig
	if h.RestConfig != nil && h.Clientset != nil && h.DynamicClient != nil {
		return &managers.ClusterConnection{
			RestConfig:    h.RestConfig,
			Clientset:     h.Clientset,
			DynamicClient: h.DynamicClient,
		}
	}
	// No connection available
	return nil
}

