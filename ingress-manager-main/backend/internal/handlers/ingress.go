package handlers

import (
	"context"
	"fmt"
	"log"
	"net/http"
	"net/url"
	"strings"

	"github.com/gin-gonic/gin"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/apimachinery/pkg/apis/meta/v1/unstructured"
	"k8s.io/apimachinery/pkg/runtime/schema"
	
	"ingress-manager-backend/internal/models"
	"ingress-manager-backend/internal/services"
	"sigs.k8s.io/yaml"
)

// invalidateIngressCache invalidates cache for ingress-related data
func (h *Handler) invalidateIngressCache(namespace, name string) {
	if h.CacheService == nil {
		return
	}

	// Invalidate specific ingress
	if name != "" {
		cacheKey := fmt.Sprintf(services.CacheKeyIngress, namespace, name)
		h.CacheService.Delete(cacheKey)
		
		statusKey := fmt.Sprintf(services.CacheKeyIngressStatus, namespace, name)
		h.CacheService.Delete(statusKey)
		
		yamlKey := fmt.Sprintf(services.CacheKeyIngressYAML, namespace, name)
		h.CacheService.Delete(yamlKey)
		
		logsKey := fmt.Sprintf(services.CacheKeyIngressLogs, namespace, name)
		h.CacheService.Delete(logsKey)
		
		dnsKey := fmt.Sprintf(services.CacheKeyIngressDNS, namespace, name)
		h.CacheService.Delete(dnsKey)
	}

	// Invalidate list caches for this namespace and all namespaces
	h.CacheService.Delete(fmt.Sprintf(services.CacheKeyIngressList, namespace))
	h.CacheService.Delete(fmt.Sprintf(services.CacheKeyIngressList, "all"))
	
	// Also invalidate domain logs pattern (if any)
	h.CacheService.DeletePattern("ingress:logs:domain:*")
}

// GetAllIngresses handles GET /api/v1/ingresses
func (h *Handler) GetAllIngresses(c *gin.Context) {
	namespace := c.Query("namespace")
	forceRefresh := c.Query("force") == "true"
	log.Printf("Getting ingresses, namespace: %s, force: %v", namespace, forceRefresh)

	// Try to get from cache first (if Redis is available)
	if h.CacheService != nil && !forceRefresh {
		nsKey := namespace
		if nsKey == "" {
			nsKey = "all"
		}
		cacheKey := fmt.Sprintf(services.CacheKeyIngressList, nsKey)
		var cachedIngresses []models.IngressResource
		if err := h.CacheService.Get(cacheKey, &cachedIngresses); err == nil {
			log.Printf("Cache hit for ingresses, namespace: %s", namespace)
			c.JSON(http.StatusOK, cachedIngresses)
			return
		}
		log.Printf("Cache miss for ingresses, namespace: %s", namespace)
	}

	ingressGVR := schema.GroupVersionResource{
		Group:    "networking.k8s.io",
		Version:  "v1",
		Resource: "ingresses",
	}

	var ingresses []models.IngressResource
	dynamicClient := h.getDynamicClientFromContext(c)

	if namespace != "" {
		ingressList, err := dynamicClient.Resource(ingressGVR).Namespace(namespace).List(context.TODO(), metav1.ListOptions{})
		if err != nil {
			log.Printf("Error listing ingresses in namespace %s: %v", namespace, err)
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}

		log.Printf("Found %d ingresses in namespace %s", len(ingressList.Items), namespace)
		for _, item := range ingressList.Items {
			ingress := h.IngressService.ParseIngress(&item)
			// Don't load status for list view - it's too slow with many ingresses
			// Status will be loaded separately when viewing details
			ingresses = append(ingresses, ingress)
		}
	} else {
		// Get all ingresses from all namespaces
		log.Println("Listing all namespaces")
		clientset := h.getClientsetFromContext(c)
		namespaces, err := clientset.CoreV1().Namespaces().List(context.TODO(), metav1.ListOptions{})
		if err != nil {
			log.Printf("Error listing namespaces: %v", err)
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}

		log.Printf("Found %d namespaces", len(namespaces.Items))
		for _, ns := range namespaces.Items {
			ingressList, err := dynamicClient.Resource(ingressGVR).Namespace(ns.Name).List(context.TODO(), metav1.ListOptions{})
			if err != nil {
				log.Printf("Error listing ingresses in namespace %s: %v", ns.Name, err)
				continue
			}

			for _, item := range ingressList.Items {
				ingress := h.IngressService.ParseIngress(&item)
				// Don't load status for list view - it's too slow with many ingresses
				// Status will be loaded separately when viewing details
				ingresses = append(ingresses, ingress)
			}
		}
	}

	// Cache the result (if Redis is available)
	if h.CacheService != nil {
		nsKey := namespace
		if nsKey == "" {
			nsKey = "all"
		}
		cacheKey := fmt.Sprintf(services.CacheKeyIngressList, nsKey)
		if err := h.CacheService.Set(cacheKey, ingresses, services.TTLMedium); err != nil {
			log.Printf("Warning: Failed to cache ingresses: %v", err)
		}
	}

	c.JSON(http.StatusOK, ingresses)
}

// GetIngress handles GET /api/v1/ingresses/:namespace/:name
func (h *Handler) GetIngress(c *gin.Context) {
	namespace := c.Param("namespace")
	name := c.Param("name")
	forceRefresh := c.Query("force") == "true"

	// Try to get from cache first
	if h.CacheService != nil && !forceRefresh {
		cacheKey := fmt.Sprintf(services.CacheKeyIngress, namespace, name)
		var cachedIngress models.IngressResource
		if err := h.CacheService.Get(cacheKey, &cachedIngress); err == nil {
			log.Printf("Cache hit for ingress %s/%s", namespace, name)
			c.JSON(http.StatusOK, cachedIngress)
			return
		}
		log.Printf("Cache miss for ingress %s/%s", namespace, name)
	}

	ingressGVR := schema.GroupVersionResource{
		Group:    "networking.k8s.io",
		Version:  "v1",
		Resource: "ingresses",
	}

	dynamicClient := h.getDynamicClientFromContext(c)
	ingress, err := dynamicClient.Resource(ingressGVR).Namespace(namespace).Get(context.TODO(), name, metav1.GetOptions{})
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Ingress not found"})
		return
	}

	parsed := h.IngressService.ParseIngress(ingress)
	// Add status information (without DNS check for faster loading)
	clientset := h.getClientsetFromContext(c)
	status := h.IngressService.ParseIngressStatus(ingress, namespace, name, false, clientset)
	parsed.Status = status

	// Cache the result
	if h.CacheService != nil {
		cacheKey := fmt.Sprintf(services.CacheKeyIngress, namespace, name)
		if err := h.CacheService.Set(cacheKey, parsed, services.TTLMedium); err != nil {
			log.Printf("Warning: Failed to cache ingress %s/%s: %v", namespace, name, err)
		}
	}

	c.JSON(http.StatusOK, parsed)
}

// GetIngressYAML handles GET /api/v1/ingresses/:namespace/:name/yaml
func (h *Handler) GetIngressYAML(c *gin.Context) {
	namespace := c.Param("namespace")
	name := c.Param("name")
	forceRefresh := c.Query("force") == "true"

	// Try to get from cache first
	if h.CacheService != nil && !forceRefresh {
		cacheKey := fmt.Sprintf(services.CacheKeyIngressYAML, namespace, name)
		var cachedYAML string
		if err := h.CacheService.Get(cacheKey, &cachedYAML); err == nil {
			log.Printf("Cache hit for ingress YAML %s/%s", namespace, name)
			c.Header("Content-Type", "application/x-yaml")
			c.Header("Content-Disposition", fmt.Sprintf("attachment; filename=%s-%s-ingress.yaml", namespace, name))
			c.Data(http.StatusOK, "application/x-yaml", []byte(cachedYAML))
			return
		}
		log.Printf("Cache miss for ingress YAML %s/%s", namespace, name)
	}

	ingressGVR := schema.GroupVersionResource{
		Group:    "networking.k8s.io",
		Version:  "v1",
		Resource: "ingresses",
	}

	dynamicClient := h.getDynamicClientFromContext(c)
	ingress, err := dynamicClient.Resource(ingressGVR).Namespace(namespace).Get(context.TODO(), name, metav1.GetOptions{})
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Ingress not found"})
		return
	}

	// Convert to YAML
	yamlBytes, err := yaml.Marshal(ingress.Object)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	// Cache the result
	if h.CacheService != nil {
		cacheKey := fmt.Sprintf(services.CacheKeyIngressYAML, namespace, name)
		if err := h.CacheService.Set(cacheKey, string(yamlBytes), services.TTLMedium); err != nil {
			log.Printf("Warning: Failed to cache ingress YAML %s/%s: %v", namespace, name, err)
		}
	}

	c.Header("Content-Type", "application/x-yaml")
	c.Header("Content-Disposition", fmt.Sprintf("attachment; filename=%s-%s-ingress.yaml", namespace, name))
	c.Data(http.StatusOK, "application/x-yaml", yamlBytes)
}

// GetIngressLogs handles GET /api/v1/ingresses/:namespace/:name/logs
func (h *Handler) GetIngressLogs(c *gin.Context) {
	namespace := c.Param("namespace")
	name := c.Param("name")
	forceRefresh := c.Query("force") == "true"

	// Try to get from cache first (logs change frequently, so use short TTL)
	if h.CacheService != nil && !forceRefresh {
		cacheKey := fmt.Sprintf(services.CacheKeyIngressLogs, namespace, name)
		var cachedLogs []string
		if err := h.CacheService.Get(cacheKey, &cachedLogs); err == nil {
			log.Printf("Cache hit for ingress logs %s/%s", namespace, name)
			c.JSON(http.StatusOK, gin.H{"logs": cachedLogs})
			return
		}
		log.Printf("Cache miss for ingress logs %s/%s", namespace, name)
	}

	// Get ingress to find associated pods/services
	ingressGVR := schema.GroupVersionResource{
		Group:    "networking.k8s.io",
		Version:  "v1",
		Resource: "ingresses",
	}

	dynamicClient := h.getDynamicClientFromContext(c)
	ingress, err := dynamicClient.Resource(ingressGVR).Namespace(namespace).Get(context.TODO(), name, metav1.GetOptions{})
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Ingress not found"})
		return
	}

	// Determine controller type from ingressClassName
	clientset := h.getClientsetFromContext(c)
	spec, ok := ingress.Object["spec"].(map[string]interface{})
	var logs []string
	
	ingressClassName := ""
	if ok {
		if className, exists := spec["ingressClassName"]; exists {
			if classNameStr, ok := className.(string); ok {
				ingressClassName = classNameStr
			}
		}
	}
	
	// Determine controller type and get logs accordingly
	if strings.Contains(strings.ToLower(ingressClassName), "haproxy") || ingressClassName == "haproxy" {
		logs, err = h.IngressService.GetHaproxyIngressLogs(ingress, clientset)
	} else {
		// Default to NGINX (for backward compatibility and when no ingressClassName is set)
		logs, err = h.IngressService.GetNginxIngressLogs(ingress, clientset)
	}
	
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	// Cache the result (short TTL for logs)
	if h.CacheService != nil {
		cacheKey := fmt.Sprintf(services.CacheKeyIngressLogs, namespace, name)
		if err := h.CacheService.Set(cacheKey, logs, services.TTLShort); err != nil {
			log.Printf("Warning: Failed to cache ingress logs %s/%s: %v", namespace, name, err)
		}
	}

	c.JSON(http.StatusOK, gin.H{"logs": logs})
}

// GetDomainLogs handles GET /api/v1/ingresses/logs/:domain
func (h *Handler) GetDomainLogs(c *gin.Context) {
	domain := c.Param("domain")
	if domain == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Domain parameter is required"})
		return
	}

	// Decode domain if URL encoded
	decodedDomain, err := url.QueryUnescape(domain)
	if err != nil {
		log.Printf("Warning: Failed to decode domain %s: %v, using original", domain, err)
		decodedDomain = domain
	}

	forceRefresh := c.Query("force") == "true"

	// Try to get from cache first (logs change frequently, so use short TTL)
	if h.CacheService != nil && !forceRefresh {
		cacheKey := fmt.Sprintf(services.CacheKeyDomainLogs, decodedDomain)
		var cachedLogs []string
		if err := h.CacheService.Get(cacheKey, &cachedLogs); err == nil {
			log.Printf("Cache hit for domain logs %s", decodedDomain)
			c.JSON(http.StatusOK, gin.H{"logs": cachedLogs})
			return
		}
		log.Printf("Cache miss for domain logs %s", decodedDomain)
	}

	log.Printf("Getting logs for domain: %s", decodedDomain)

	// Try to find ingress for this domain to determine controller type
	clientset := h.getClientsetFromContext(c)
	dynamicClient := h.getDynamicClientFromContext(c)
	
	ingressGVR := schema.GroupVersionResource{
		Group:    "networking.k8s.io",
		Version:  "v1",
		Resource: "ingresses",
	}
	
	// Try to find ingress by domain
	allIngresses, err := dynamicClient.Resource(ingressGVR).Namespace("").List(context.TODO(), metav1.ListOptions{})
	var controllerType string = "nginx" // default
	
	if err == nil && allIngresses != nil {
		for _, ing := range allIngresses.Items {
			spec, ok := ing.Object["spec"].(map[string]interface{})
			if !ok {
				continue
			}
			
			// Check rules for domain match
			rules, ok := spec["rules"].([]interface{})
			if !ok {
				continue
			}
			
			for _, rule := range rules {
				ruleMap, ok := rule.(map[string]interface{})
				if !ok {
					continue
				}
				
				host, ok := ruleMap["host"].(string)
				if !ok {
					continue
				}
				
				if strings.Contains(host, decodedDomain) || strings.Contains(decodedDomain, host) {
					// Found matching ingress, check ingressClassName
					if className, exists := spec["ingressClassName"]; exists {
						if classNameStr, ok := className.(string); ok {
							if strings.Contains(strings.ToLower(classNameStr), "haproxy") || classNameStr == "haproxy" {
								controllerType = "haproxy"
								break
							}
						}
					}
				}
			}
			if controllerType == "haproxy" {
				break
			}
		}
	}
	
	// Get logs based on controller type
	var logs []string
	if controllerType == "haproxy" {
		logs, err = h.IngressService.GetHaproxyIngressLogsByDomain(decodedDomain, clientset)
	} else {
		logs, err = h.IngressService.GetNginxIngressLogsByDomain(decodedDomain, clientset)
	}
	
	if err != nil {
		log.Printf("Error getting logs for domain %s: %v", decodedDomain, err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	log.Printf("Successfully retrieved %d log lines for domain %s (controller: %s)", len(logs), decodedDomain, controllerType)

	// Cache the result (short TTL for logs)
	if h.CacheService != nil {
		cacheKey := fmt.Sprintf(services.CacheKeyDomainLogs, decodedDomain)
		if err := h.CacheService.Set(cacheKey, logs, services.TTLShort); err != nil {
			log.Printf("Warning: Failed to cache domain logs %s: %v", decodedDomain, err)
		}
	}

	c.JSON(http.StatusOK, gin.H{"logs": logs})
}

// DebugNginxPods handles GET /api/v1/debug/nginx-pods
func (h *Handler) DebugNginxPods(c *gin.Context) {
	log.Printf("Debug: Searching for nginx ingress controller pods...")
	
	// Try multiple common label selectors
	labelSelectors := []string{
		"app.kubernetes.io/name=ingress-nginx",
		"app=ingress-nginx",
		"component=ingress-nginx",
		"app.kubernetes.io/component=controller",
		"app.kubernetes.io/name=nginx-ingress",
	}

	var foundPods []map[string]interface{}
	
	for _, selector := range labelSelectors {
		clientset := h.getClientsetFromContext(c)
		pods, err := clientset.CoreV1().Pods("").List(context.TODO(), metav1.ListOptions{
			LabelSelector: selector,
		})
		if err == nil && len(pods.Items) > 0 {
			for _, pod := range pods.Items {
				foundPods = append(foundPods, map[string]interface{}{
					"name":      pod.Name,
					"namespace": pod.Namespace,
					"labels":    pod.Labels,
					"selector":  selector,
					"isNginx":   h.IngressService.IsNginxIngressPod(pod),
				})
			}
		}
	}

	// Also try intelligent search
	namespaces := []string{"ingress", "ingress-nginx", "kube-system", "default"}
	for _, ns := range namespaces {
		clientset := h.getClientsetFromContext(c)
		pods, err := clientset.CoreV1().Pods(ns).List(context.TODO(), metav1.ListOptions{})
		if err != nil {
			continue
		}
		
		for _, pod := range pods.Items {
			if h.IngressService.IsNginxIngressPod(pod) {
				// Check if already added
				alreadyAdded := false
				for _, existing := range foundPods {
					if existing["name"] == pod.Name && existing["namespace"] == pod.Namespace {
						alreadyAdded = true
						break
					}
				}
				if !alreadyAdded {
					foundPods = append(foundPods, map[string]interface{}{
						"name":      pod.Name,
						"namespace": pod.Namespace,
						"labels":    pod.Labels,
						"selector":  fmt.Sprintf("namespace=%s (intelligent)", ns),
						"isNginx":   true,
					})
				}
			}
		}
	}

	c.JSON(http.StatusOK, gin.H{
		"pods": foundPods,
		"count": len(foundPods),
	})
}

// CreateIngress handles POST /api/v1/ingresses
func (h *Handler) CreateIngress(c *gin.Context) {
	var req models.CreateIngressRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	ingressGVR := schema.GroupVersionResource{
		Group:    "networking.k8s.io",
		Version:  "v1",
		Resource: "ingresses",
	}

	// Build Ingress spec
	ingress := &unstructured.Unstructured{
		Object: map[string]interface{}{
			"apiVersion": "networking.k8s.io/v1",
			"kind":       "Ingress",
			"metadata": map[string]interface{}{
				"name":      req.Name,
				"namespace": req.Namespace,
			},
			"spec": map[string]interface{}{},
		},
	}

	// Add annotations
	if len(req.Annotations) > 0 {
		metadata := ingress.Object["metadata"].(map[string]interface{})
		metadata["annotations"] = req.Annotations
	}

	// Add labels
	if len(req.Labels) > 0 {
		metadata := ingress.Object["metadata"].(map[string]interface{})
		metadata["labels"] = req.Labels
	}

	// Build rules
	var rules []interface{}
	for _, rule := range req.Rules {
		ruleObj := map[string]interface{}{
			"host": rule.Host,
		}

		var paths []interface{}
		for _, path := range rule.Paths {
			pathObj := map[string]interface{}{
				"path":     path.Path,
				"pathType": path.PathType,
				"backend": map[string]interface{}{
					"service": map[string]interface{}{
						"name": path.Service,
						"port": map[string]interface{}{
							"number": path.Port,
						},
					},
				},
			}
			paths = append(paths, pathObj)
		}
		ruleObj["http"] = map[string]interface{}{
			"paths": paths,
		}
		rules = append(rules, ruleObj)
	}

	spec := ingress.Object["spec"].(map[string]interface{})
	spec["rules"] = rules

	// Add ingressClassName if provided
	if req.IngressClassName != nil && *req.IngressClassName != "" {
		spec["ingressClassName"] = *req.IngressClassName
	}

	// Add TLS
	if len(req.TLS) > 0 {
		var tlsConfigs []interface{}
		for _, tls := range req.TLS {
			tlsConfig := map[string]interface{}{
				"hosts":      tls.Hosts,
				"secretName": tls.SecretName,
			}
			tlsConfigs = append(tlsConfigs, tlsConfig)
		}
		spec["tls"] = tlsConfigs
	}

	dynamicClient := h.getDynamicClientFromContext(c)
	created, err := dynamicClient.Resource(ingressGVR).Namespace(req.Namespace).Create(context.TODO(), ingress, metav1.CreateOptions{})
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	parsed := h.IngressService.ParseIngress(created)
	
	// Invalidate cache
	h.invalidateIngressCache(req.Namespace, req.Name)
	
	c.JSON(http.StatusCreated, parsed)
}

// UpdateIngress handles PUT /api/v1/ingresses/:namespace/:name
func (h *Handler) UpdateIngress(c *gin.Context) {
	namespace := c.Param("namespace")
	name := c.Param("name")

	var req models.UpdateIngressRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	ingressGVR := schema.GroupVersionResource{
		Group:    "networking.k8s.io",
		Version:  "v1",
		Resource: "ingresses",
	}

	dynamicClient := h.getDynamicClientFromContext(c)
	existing, err := dynamicClient.Resource(ingressGVR).Namespace(namespace).Get(context.TODO(), name, metav1.GetOptions{})
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Ingress not found"})
		return
	}

	// Update metadata
	metadata := existing.Object["metadata"].(map[string]interface{})
	if len(req.Annotations) > 0 {
		metadata["annotations"] = req.Annotations
	}
	if len(req.Labels) > 0 {
		metadata["labels"] = req.Labels
	}

	// Update spec
	spec := existing.Object["spec"].(map[string]interface{})

	// Update ingressClassName if provided
	if req.IngressClassName != nil {
		if *req.IngressClassName == "" {
			delete(spec, "ingressClassName")
		} else {
			spec["ingressClassName"] = *req.IngressClassName
		}
	}

	// Build rules
	var rules []interface{}
	for _, rule := range req.Rules {
		ruleObj := map[string]interface{}{
			"host": rule.Host,
		}

		var paths []interface{}
		for _, path := range rule.Paths {
			pathObj := map[string]interface{}{
				"path":     path.Path,
				"pathType": path.PathType,
				"backend": map[string]interface{}{
					"service": map[string]interface{}{
						"name": path.Service,
						"port": map[string]interface{}{
							"number": path.Port,
						},
					},
				},
			}
			paths = append(paths, pathObj)
		}
		ruleObj["http"] = map[string]interface{}{
			"paths": paths,
		}
		rules = append(rules, ruleObj)
	}
	spec["rules"] = rules

	// Update TLS
	if len(req.TLS) > 0 {
		var tlsConfigs []interface{}
		for _, tls := range req.TLS {
			tlsConfig := map[string]interface{}{
				"hosts":      tls.Hosts,
				"secretName": tls.SecretName,
			}
			tlsConfigs = append(tlsConfigs, tlsConfig)
		}
		spec["tls"] = tlsConfigs
	} else {
		delete(spec, "tls")
	}

	updated, err := dynamicClient.Resource(ingressGVR).Namespace(namespace).Update(context.TODO(), existing, metav1.UpdateOptions{})
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	parsed := h.IngressService.ParseIngress(updated)
	
	// Invalidate cache
	h.invalidateIngressCache(namespace, name)
	
	c.JSON(http.StatusOK, parsed)
}

// DeleteIngress handles DELETE /api/v1/ingresses/:namespace/:name
func (h *Handler) DeleteIngress(c *gin.Context) {
	namespace := c.Param("namespace")
	name := c.Param("name")

	ingressGVR := schema.GroupVersionResource{
		Group:    "networking.k8s.io",
		Version:  "v1",
		Resource: "ingresses",
	}

	dynamicClient := h.getDynamicClientFromContext(c)
	err := dynamicClient.Resource(ingressGVR).Namespace(namespace).Delete(context.TODO(), name, metav1.DeleteOptions{})
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	// Invalidate cache
	h.invalidateIngressCache(namespace, name)

	c.JSON(http.StatusOK, gin.H{"message": "Ingress deleted successfully"})
}

// GetIngressStatus handles GET /api/v1/ingresses/:namespace/:name/status
func (h *Handler) GetIngressStatus(c *gin.Context) {
	namespace := c.Param("namespace")
	name := c.Param("name")
	forceRefresh := c.Query("force") == "true"

	// Try to get from cache first
	if h.CacheService != nil && !forceRefresh {
		cacheKey := fmt.Sprintf(services.CacheKeyIngressStatus, namespace, name)
		var cachedStatus models.IngressStatus
		if err := h.CacheService.Get(cacheKey, &cachedStatus); err == nil {
			log.Printf("Cache hit for ingress status %s/%s", namespace, name)
			c.JSON(http.StatusOK, cachedStatus)
			return
		}
		log.Printf("Cache miss for ingress status %s/%s", namespace, name)
	}

	ingressGVR := schema.GroupVersionResource{
		Group:    "networking.k8s.io",
		Version:  "v1",
		Resource: "ingresses",
	}

	dynamicClient := h.getDynamicClientFromContext(c)
	ingress, err := dynamicClient.Resource(ingressGVR).Namespace(namespace).Get(context.TODO(), name, metav1.GetOptions{})
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Ingress not found"})
		return
	}

	// Include DNS check for status endpoint
	clientset := h.getClientsetFromContext(c)
	status := h.IngressService.ParseIngressStatus(ingress, namespace, name, true, clientset)

	// Cache the result (status changes moderately, use status TTL)
	if h.CacheService != nil {
		cacheKey := fmt.Sprintf(services.CacheKeyIngressStatus, namespace, name)
		if err := h.CacheService.Set(cacheKey, status, services.TTLStatus); err != nil {
			log.Printf("Warning: Failed to cache ingress status %s/%s: %v", namespace, name, err)
		}
	}

	c.JSON(http.StatusOK, status)
}

// CheckIngressDNS handles GET/POST /api/v1/ingresses/:namespace/:name/dns-check
func (h *Handler) CheckIngressDNS(c *gin.Context) {
	namespace := c.Param("namespace")
	name := c.Param("name")
	forceRefresh := c.Query("force") == "true"

	// Try to get from cache first (DNS can change, so use short TTL)
	if h.CacheService != nil && !forceRefresh {
		cacheKey := fmt.Sprintf(services.CacheKeyIngressDNS, namespace, name)
		var cachedDNS map[string]interface{}
		if err := h.CacheService.Get(cacheKey, &cachedDNS); err == nil {
			log.Printf("Cache hit for ingress DNS check %s/%s", namespace, name)
			c.JSON(http.StatusOK, cachedDNS)
			return
		}
		log.Printf("Cache miss for ingress DNS check %s/%s", namespace, name)
	}

	ingressGVR := schema.GroupVersionResource{
		Group:    "networking.k8s.io",
		Version:  "v1",
		Resource: "ingresses",
	}

	dynamicClient := h.getDynamicClientFromContext(c)
	ingress, err := dynamicClient.Resource(ingressGVR).Namespace(namespace).Get(context.TODO(), name, metav1.GetOptions{})
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Ingress not found"})
		return
	}

	// Get hosts from the ingress spec
	spec := ingress.Object["spec"].(map[string]interface{})
	var hosts []string
	if rulesList, ok := spec["rules"].([]interface{}); ok {
		for _, ruleObj := range rulesList {
			ruleMap := ruleObj.(map[string]interface{})
			if host, ok := ruleMap["host"].(string); ok && host != "" {
				hosts = append(hosts, host)
			}
		}
	}

	// Check DNS for all hosts
	dnsResults := make(map[string]models.DNSStatus)
	for _, host := range hosts {
		dnsResults[host] = h.IngressService.CheckDNS(host)
	}

	result := gin.H{
		"ingress": fmt.Sprintf("%s/%s", namespace, name),
		"hosts":   hosts,
		"dns":     dnsResults,
	}

	// Cache the result (short TTL for DNS checks)
	if h.CacheService != nil {
		cacheKey := fmt.Sprintf(services.CacheKeyIngressDNS, namespace, name)
		if err := h.CacheService.Set(cacheKey, result, services.TTLShort); err != nil {
			log.Printf("Warning: Failed to cache ingress DNS check %s/%s: %v", namespace, name, err)
		}
	}

	c.JSON(http.StatusOK, result)
}

// convertAnnotation converts an annotation from one controller to another
func convertAnnotation(key, value, fromController, toController string) (string, string) {
	// If same controller, keep as is
	if fromController == toController {
		return key, value
	}

	// If not a controller-specific annotation, return empty to keep original
	if !isControllerSpecificAnnotation(key) {
		return "", ""
	}

	// Extract annotation name without prefix
	var annotationName string
	if strings.HasPrefix(key, "nginx.ingress.kubernetes.io/") {
		annotationName = strings.TrimPrefix(key, "nginx.ingress.kubernetes.io/")
	} else if strings.HasPrefix(key, "haproxy.org/") {
		annotationName = strings.TrimPrefix(key, "haproxy.org/")
	} else if strings.HasPrefix(key, "traefik.ingress.kubernetes.io/") {
		annotationName = strings.TrimPrefix(key, "traefik.ingress.kubernetes.io/")
	} else if strings.HasPrefix(key, "traefik.io/") {
		annotationName = strings.TrimPrefix(key, "traefik.io/")
	} else if strings.HasPrefix(key, "projectcontour.io/") {
		annotationName = strings.TrimPrefix(key, "projectcontour.io/")
	} else {
		return "", ""
	}

	// Map common annotations between controllers
	annotationMap := map[string]map[string]string{
		"rewrite-target": {
			"nginx":   "nginx.ingress.kubernetes.io/rewrite-target",
			"haproxy": "haproxy.org/path-rewrite",
			"traefik": "", // Traefik uses Middleware, not annotation
			"contour": "", // Contour uses HTTPProxy CRD, not annotations
		},
		"ssl-redirect": {
			"nginx":   "nginx.ingress.kubernetes.io/ssl-redirect",
			"haproxy": "haproxy.org/ssl-redirect",
			"traefik": "", // Traefik uses Middleware
			"contour": "", // Contour uses HTTPProxy CRD
		},
		"force-ssl-redirect": {
			"nginx":   "nginx.ingress.kubernetes.io/force-ssl-redirect",
			"haproxy": "haproxy.org/ssl-redirect",
			"traefik": "", // Traefik uses Middleware
			"contour": "", // Contour uses HTTPProxy CRD
		},
		"cors-allow-origin": {
			"nginx":   "nginx.ingress.kubernetes.io/cors-allow-origin",
			"haproxy": "haproxy.org/cors-allow-origin",
			"traefik": "", // Traefik uses Middleware
			"contour": "", // Contour uses HTTPProxy CRD
		},
		"rate-limit": {
			"nginx":   "nginx.ingress.kubernetes.io/limit-rps",
			"haproxy": "haproxy.org/rate-limit",
			"traefik": "", // Traefik uses Middleware
			"contour": "", // Contour uses HTTPProxy CRD
		},
		"proxy-body-size": {
			"nginx":   "nginx.ingress.kubernetes.io/proxy-body-size",
			"haproxy": "haproxy.org/server-body-size",
			"traefik": "", // Traefik uses Middleware
			"contour": "", // Contour uses HTTPProxy CRD
		},
		"backend-protocol": {
			"nginx":   "nginx.ingress.kubernetes.io/backend-protocol",
			"haproxy": "haproxy.org/backend-protocol",
			"traefik": "", // Traefik uses Middleware
			"contour": "", // Contour uses HTTPProxy CRD
		},
		"path-rewrite": {
			"nginx":   "nginx.ingress.kubernetes.io/rewrite-target",
			"haproxy": "haproxy.org/path-rewrite",
			"traefik": "", // Traefik uses Middleware
			"contour": "", // Contour uses HTTPProxy CRD
		},
	}

	// Check if annotation is in our map
	if targetAnnotation, exists := annotationMap[annotationName]; exists {
		if targetKey, ok := targetAnnotation[toController]; ok && targetKey != "" {
			// Special handling for some annotations
			if annotationName == "force-ssl-redirect" && toController == "haproxy" {
				// HAProxy uses "true" for ssl-redirect
				if value == "true" {
					return targetKey, "true"
				}
			}
			return targetKey, value
		}
		// If target controller doesn't support this annotation, return empty
		return "", ""
	}

	// For unknown annotations, try to convert prefix only
	var newPrefix string
	switch toController {
	case "nginx":
		newPrefix = "nginx.ingress.kubernetes.io/"
	case "haproxy":
		newPrefix = "haproxy.org/"
	case "traefik":
		newPrefix = "traefik.ingress.kubernetes.io/"
	case "contour":
		newPrefix = "projectcontour.io/"
	default:
		return "", ""
	}

	return newPrefix + annotationName, value
}

// isControllerSpecificAnnotation checks if an annotation is controller-specific
func isControllerSpecificAnnotation(key string) bool {
	return strings.HasPrefix(key, "nginx.ingress.kubernetes.io/") ||
		strings.HasPrefix(key, "haproxy.org/") ||
		strings.HasPrefix(key, "traefik.ingress.kubernetes.io/") ||
		strings.HasPrefix(key, "traefik.io/") ||
		strings.HasPrefix(key, "projectcontour.io/")
}

// MigrateIngress handles POST /api/v1/ingresses/:namespace/:name/migrate
func (h *Handler) MigrateIngress(c *gin.Context) {
	namespace := c.Param("namespace")
	name := c.Param("name")

	var req models.MigrateIngressRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	// Validate target controller
	targetController := strings.ToLower(req.TargetController)
	if targetController != "nginx" && targetController != "haproxy" && targetController != "traefik" && targetController != "contour" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "targetController must be 'nginx', 'haproxy', 'traefik', or 'contour'"})
		return
	}

	ingressGVR := schema.GroupVersionResource{
		Group:    "networking.k8s.io",
		Version:  "v1",
		Resource: "ingresses",
	}

	dynamicClient := h.getDynamicClientFromContext(c)
	existing, err := dynamicClient.Resource(ingressGVR).Namespace(namespace).Get(context.TODO(), name, metav1.GetOptions{})
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Ingress not found"})
		return
	}

	// Get current ingressClassName
	spec := existing.Object["spec"].(map[string]interface{})
	currentClassName := ""
	if className, ok := spec["ingressClassName"].(string); ok {
		currentClassName = strings.ToLower(className)
	}

	// Determine current controller
	currentController := ""
	if strings.Contains(currentClassName, "haproxy") {
		currentController = "haproxy"
	} else if strings.Contains(currentClassName, "nginx") {
		currentController = "nginx"
	} else if strings.Contains(currentClassName, "traefik") {
		currentController = "traefik"
	} else if strings.Contains(currentClassName, "contour") {
		currentController = "contour"
	}

	// Check if migration is needed
	if currentController == targetController {
		c.JSON(http.StatusBadRequest, gin.H{
			"error": fmt.Sprintf("Ingress is already using %s controller", targetController),
		})
		return
	}

	// Set target ingressClassName
	targetClassName := targetController
	if targetController == "nginx" {
		targetClassName = "nginx"
	} else if targetController == "haproxy" {
		targetClassName = "haproxy"
	} else if targetController == "traefik" {
		targetClassName = "traefik"
	} else if targetController == "contour" {
		targetClassName = "contour"
	}
	spec["ingressClassName"] = targetClassName

	// Handle annotations - convert controller-specific annotations and keep others
	metadata := existing.Object["metadata"].(map[string]interface{})
	annotations := make(map[string]string)
	if existingAnnotations, ok := metadata["annotations"].(map[string]interface{}); ok {
		for k, v := range existingAnnotations {
			if str, ok := v.(string); ok {
				// Convert controller-specific annotations
				convertedKey, convertedValue := convertAnnotation(k, str, currentController, targetController)
				if convertedKey != "" {
					annotations[convertedKey] = convertedValue
				} else if !isControllerSpecificAnnotation(k) {
					// Keep other annotations (cert-manager, kubectl, etc.)
					annotations[k] = str
				}
			}
		}
	}

	// Update cert-manager annotation if certificate exists
	// Find certificate by secret name from TLS
	if tlsList, ok := spec["tls"].([]interface{}); ok {
		for _, tlsObj := range tlsList {
			if tlsMap, ok := tlsObj.(map[string]interface{}); ok {
				if secretName, ok := tlsMap["secretName"].(string); ok && secretName != "" {
					// Try to find and update certificate
					certGVR := schema.GroupVersionResource{
						Group:    "cert-manager.io",
						Version:  "v1",
						Resource: "certificates",
					}
					cert, err := dynamicClient.Resource(certGVR).Namespace(namespace).Get(context.TODO(), secretName, metav1.GetOptions{})
					if err == nil {
						// Update certificate annotation for ingressClassName
						certMetadata := cert.Object["metadata"].(map[string]interface{})
						certAnnotations := make(map[string]string)
						if certExistingAnnotations, ok := certMetadata["annotations"].(map[string]interface{}); ok {
							for k, v := range certExistingAnnotations {
								if str, ok := v.(string); ok {
									certAnnotations[k] = str
								}
							}
						}
						// Update ingressClassName annotation
						certAnnotations["cert-manager.io/acme-http01-ingress-class"] = targetClassName
						certMetadata["annotations"] = certAnnotations
						
						// Update certificate
						_, err = dynamicClient.Resource(certGVR).Namespace(namespace).Update(context.TODO(), cert, metav1.UpdateOptions{})
						if err != nil {
							log.Printf("Warning: Failed to update certificate %s/%s: %v", namespace, secretName, err)
						}
					}
				}
			}
		}
	}

	// Update annotations
	if len(annotations) > 0 {
		metadata["annotations"] = annotations
	} else {
		delete(metadata, "annotations")
	}

	// Update Ingress
	updated, err := dynamicClient.Resource(ingressGVR).Namespace(namespace).Update(context.TODO(), existing, metav1.UpdateOptions{})
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	parsed := h.IngressService.ParseIngress(updated)
	
	// Invalidate cache
	h.invalidateIngressCache(namespace, name)
	
	c.JSON(http.StatusOK, gin.H{
		"message": fmt.Sprintf("Ingress migrated from %s to %s successfully", currentController, targetController),
		"ingress": parsed,
	})
}

