package handlers

import (
	"context"
	"fmt"
	"log"
	"net/http"

	"github.com/gin-gonic/gin"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/apimachinery/pkg/apis/meta/v1/unstructured"
	"k8s.io/apimachinery/pkg/runtime/schema"
	
	"ingress-manager-backend/internal/models"
	"ingress-manager-backend/internal/services"
	"sigs.k8s.io/yaml"
)

// invalidateCertificateCache invalidates cache for certificate-related data
func (h *Handler) invalidateCertificateCache(namespace, name string) {
	if h.CacheService == nil {
		return
	}

	// Invalidate specific certificate
	if name != "" {
		cacheKey := fmt.Sprintf(services.CacheKeyCertificate, namespace, name)
		h.CacheService.Delete(cacheKey)
		
		yamlKey := fmt.Sprintf(services.CacheKeyCertificateYAML, namespace, name)
		h.CacheService.Delete(yamlKey)
	}

	// Invalidate list caches for this namespace and all namespaces
	h.CacheService.Delete(fmt.Sprintf(services.CacheKeyCertificateList, namespace))
	h.CacheService.Delete(fmt.Sprintf(services.CacheKeyCertificateList, "all"))
}

// invalidateIssuerCache invalidates cache for issuer-related data
func (h *Handler) invalidateIssuerCache(kind, namespace, name string) {
	if h.CacheService == nil {
		return
	}

	if kind == "ClusterIssuer" || kind == "clusterissuer" {
		// Invalidate cluster issuer list
		h.CacheService.Delete(services.CacheKeyClusterIssuerList)
		if name != "" {
			cacheKey := fmt.Sprintf(services.CacheKeyClusterIssuer, name)
			h.CacheService.Delete(cacheKey)
		}
	} else {
		// Invalidate issuer list for namespace and all namespaces
		if namespace != "" {
			h.CacheService.Delete(fmt.Sprintf(services.CacheKeyIssuerList, namespace))
		}
		h.CacheService.Delete(fmt.Sprintf(services.CacheKeyIssuerList, "all"))
		if name != "" {
			cacheKey := fmt.Sprintf(services.CacheKeyIssuer, kind, namespace, name)
			h.CacheService.Delete(cacheKey)
		}
	}
}

// GetAllCertificates handles GET /api/v1/certificates
func (h *Handler) GetAllCertificates(c *gin.Context) {
	namespace := c.Query("namespace")
	forceRefresh := c.Query("force") == "true"
	log.Printf("Getting certificates, namespace: %s", namespace)

	// Try to get from cache first
	if h.CacheService != nil && !forceRefresh {
		nsKey := namespace
		if nsKey == "" {
			nsKey = "all"
		}
		cacheKey := fmt.Sprintf(services.CacheKeyCertificateList, nsKey)
		var cachedCertificates []models.CertificateResource
		if err := h.CacheService.Get(cacheKey, &cachedCertificates); err == nil {
			log.Printf("Cache hit for certificates, namespace: %s", namespace)
			c.JSON(http.StatusOK, cachedCertificates)
			return
		}
		log.Printf("Cache miss for certificates, namespace: %s", namespace)
	}

	certGVR := schema.GroupVersionResource{
		Group:    "cert-manager.io",
		Version:  "v1",
		Resource: "certificates",
	}

	var certificates []models.CertificateResource

	if namespace != "" {
		dynamicClient := h.getDynamicClientFromContext(c)
		certList, err := dynamicClient.Resource(certGVR).Namespace(namespace).List(context.TODO(), metav1.ListOptions{})
		if err != nil {
			log.Printf("Error listing certificates in namespace %s: %v", namespace, err)
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}

		log.Printf("Found %d certificates in namespace %s", len(certList.Items), namespace)
		clientset := h.getClientsetFromContext(c)
		for _, item := range certList.Items {
			cert := h.CertificateService.ParseCertificate(&item, clientset)
			certificates = append(certificates, cert)
		}
	} else {
		clientset := h.getClientsetFromContext(c)
		dynamicClient := h.getDynamicClientFromContext(c)
		namespaces, err := clientset.CoreV1().Namespaces().List(context.TODO(), metav1.ListOptions{})
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}

		for _, ns := range namespaces.Items {
			certList, err := dynamicClient.Resource(certGVR).Namespace(ns.Name).List(context.TODO(), metav1.ListOptions{})
			if err != nil {
				continue
			}

			for _, item := range certList.Items {
				cert := h.CertificateService.ParseCertificate(&item, clientset)
				certificates = append(certificates, cert)
			}
		}
	}

	// Cache the result
	if h.CacheService != nil {
		nsKey := namespace
		if nsKey == "" {
			nsKey = "all"
		}
		cacheKey := fmt.Sprintf(services.CacheKeyCertificateList, nsKey)
		if err := h.CacheService.Set(cacheKey, certificates, services.TTLMedium); err != nil {
			log.Printf("Warning: Failed to cache certificates: %v", err)
		}
	}

	c.JSON(http.StatusOK, certificates)
}

// GetCertificate handles GET /api/v1/certificates/:namespace/:name
func (h *Handler) GetCertificate(c *gin.Context) {
	namespace := c.Param("namespace")
	name := c.Param("name")
	forceRefresh := c.Query("force") == "true"

	// Try to get from cache first
	if h.CacheService != nil && !forceRefresh {
		cacheKey := fmt.Sprintf(services.CacheKeyCertificate, namespace, name)
		var cachedCertificate models.CertificateResource
		if err := h.CacheService.Get(cacheKey, &cachedCertificate); err == nil {
			log.Printf("Cache hit for certificate %s/%s", namespace, name)
			c.JSON(http.StatusOK, cachedCertificate)
			return
		}
		log.Printf("Cache miss for certificate %s/%s", namespace, name)
	}

	certGVR := schema.GroupVersionResource{
		Group:    "cert-manager.io",
		Version:  "v1",
		Resource: "certificates",
	}

	dynamicClient := h.getDynamicClientFromContext(c)
	cert, err := dynamicClient.Resource(certGVR).Namespace(namespace).Get(context.TODO(), name, metav1.GetOptions{})
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Certificate not found"})
		return
	}

	clientset := h.getClientsetFromContext(c)
	parsed := h.CertificateService.ParseCertificate(cert, clientset)

	// Cache the result
	if h.CacheService != nil {
		cacheKey := fmt.Sprintf(services.CacheKeyCertificate, namespace, name)
		if err := h.CacheService.Set(cacheKey, parsed, services.TTLMedium); err != nil {
			log.Printf("Warning: Failed to cache certificate %s/%s: %v", namespace, name, err)
		}
	}

	c.JSON(http.StatusOK, parsed)
}

// GetCertificateYAML handles GET /api/v1/certificates/:namespace/:name/yaml
func (h *Handler) GetCertificateYAML(c *gin.Context) {
	namespace := c.Param("namespace")
	name := c.Param("name")
	forceRefresh := c.Query("force") == "true"

	// Try to get from cache first
	if h.CacheService != nil && !forceRefresh {
		cacheKey := fmt.Sprintf(services.CacheKeyCertificateYAML, namespace, name)
		var cachedYAML string
		if err := h.CacheService.Get(cacheKey, &cachedYAML); err == nil {
			log.Printf("Cache hit for certificate YAML %s/%s", namespace, name)
			c.Header("Content-Type", "application/x-yaml")
			c.Header("Content-Disposition", fmt.Sprintf("attachment; filename=%s-%s-certificate.yaml", namespace, name))
			c.Data(http.StatusOK, "application/x-yaml", []byte(cachedYAML))
			return
		}
		log.Printf("Cache miss for certificate YAML %s/%s", namespace, name)
	}

	certGVR := schema.GroupVersionResource{
		Group:    "cert-manager.io",
		Version:  "v1",
		Resource: "certificates",
	}

	dynamicClient := h.getDynamicClientFromContext(c)
	cert, err := dynamicClient.Resource(certGVR).Namespace(namespace).Get(context.TODO(), name, metav1.GetOptions{})
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Certificate not found"})
		return
	}

	// Convert to YAML
	yamlBytes, err := yaml.Marshal(cert.Object)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	// Cache the result
	if h.CacheService != nil {
		cacheKey := fmt.Sprintf(services.CacheKeyCertificateYAML, namespace, name)
		if err := h.CacheService.Set(cacheKey, string(yamlBytes), services.TTLMedium); err != nil {
			log.Printf("Warning: Failed to cache certificate YAML %s/%s: %v", namespace, name, err)
		}
	}

	c.Header("Content-Type", "application/x-yaml")
	c.Header("Content-Disposition", fmt.Sprintf("attachment; filename=%s-%s-certificate.yaml", namespace, name))
	c.Data(http.StatusOK, "application/x-yaml", yamlBytes)
}

// CreateCertificate handles POST /api/v1/certificates
func (h *Handler) CreateCertificate(c *gin.Context) {
	var req models.CreateCertificateRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	certGVR := schema.GroupVersionResource{
		Group:    "cert-manager.io",
		Version:  "v1",
		Resource: "certificates",
	}

	// Build Certificate spec
	cert := &unstructured.Unstructured{
		Object: map[string]interface{}{
			"apiVersion": "cert-manager.io/v1",
			"kind":       "Certificate",
			"metadata": map[string]interface{}{
				"name":      req.Name,
				"namespace": req.Namespace,
			},
			"spec": map[string]interface{}{
				"dnsNames":    req.DNSNames,
				"secretName":  req.SecretName,
				"issuerRef": map[string]interface{}{
					"name":  req.IssuerRef.Name,
					"kind":  req.IssuerRef.Kind,
					"group": req.IssuerRef.Group,
				},
			},
		},
	}

	// Add annotations
	metadata := cert.Object["metadata"].(map[string]interface{})
	annotations := make(map[string]string)
	if len(req.Annotations) > 0 {
		for k, v := range req.Annotations {
			annotations[k] = v
		}
	}
	
	// Add ingressClassName annotation for cert-manager HTTP-01 challenge
	if req.IngressClassName != nil && *req.IngressClassName != "" {
		annotations["cert-manager.io/acme-http01-ingress-class"] = *req.IngressClassName
	}
	
	if len(annotations) > 0 {
		metadata["annotations"] = annotations
	}

	// Add labels
	if len(req.Labels) > 0 {
		metadata["labels"] = req.Labels
	}

	dynamicClient := h.getDynamicClientFromContext(c)
	created, err := dynamicClient.Resource(certGVR).Namespace(req.Namespace).Create(context.TODO(), cert, metav1.CreateOptions{})
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	clientset := h.getClientsetFromContext(c)
	parsed := h.CertificateService.ParseCertificate(created, clientset)
	
	// Invalidate cache
	h.invalidateCertificateCache(req.Namespace, req.Name)
	
	c.JSON(http.StatusCreated, parsed)
}

// UpdateCertificate handles PUT /api/v1/certificates/:namespace/:name
func (h *Handler) UpdateCertificate(c *gin.Context) {
	namespace := c.Param("namespace")
	name := c.Param("name")

	var req models.UpdateCertificateRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	certGVR := schema.GroupVersionResource{
		Group:    "cert-manager.io",
		Version:  "v1",
		Resource: "certificates",
	}

	dynamicClient := h.getDynamicClientFromContext(c)
	existing, err := dynamicClient.Resource(certGVR).Namespace(namespace).Get(context.TODO(), name, metav1.GetOptions{})
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Certificate not found"})
		return
	}

	// Update metadata
	metadata := existing.Object["metadata"].(map[string]interface{})
	
	// Handle annotations
	annotations := make(map[string]string)
	if existingAnnotations, ok := metadata["annotations"].(map[string]interface{}); ok {
		for k, v := range existingAnnotations {
			if str, ok := v.(string); ok {
				annotations[k] = str
			}
		}
	}
	if len(req.Annotations) > 0 {
		for k, v := range req.Annotations {
			annotations[k] = v
		}
	}
	
	// Update ingressClassName annotation for cert-manager HTTP-01 challenge
	if req.IngressClassName != nil {
		if *req.IngressClassName != "" {
			annotations["cert-manager.io/acme-http01-ingress-class"] = *req.IngressClassName
		} else {
			// Remove annotation if ingressClassName is empty
			delete(annotations, "cert-manager.io/acme-http01-ingress-class")
		}
	}
	
	if len(annotations) > 0 {
		metadata["annotations"] = annotations
	} else {
		delete(metadata, "annotations")
	}
	
	if len(req.Labels) > 0 {
		metadata["labels"] = req.Labels
	}

	// Update spec
	spec := existing.Object["spec"].(map[string]interface{})
	if len(req.DNSNames) > 0 {
		spec["dnsNames"] = req.DNSNames
	}
	if req.SecretName != "" {
		spec["secretName"] = req.SecretName
	}
	if req.IssuerRef.Name != "" {
		issuerRef := map[string]interface{}{
			"name":  req.IssuerRef.Name,
			"kind":  req.IssuerRef.Kind,
			"group": req.IssuerRef.Group,
		}
		spec["issuerRef"] = issuerRef
	}

	updated, err := dynamicClient.Resource(certGVR).Namespace(namespace).Update(context.TODO(), existing, metav1.UpdateOptions{})
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	clientset := h.getClientsetFromContext(c)
	parsed := h.CertificateService.ParseCertificate(updated, clientset)
	
	// Invalidate cache
	h.invalidateCertificateCache(namespace, name)
	
	c.JSON(http.StatusOK, parsed)
}

// DeleteCertificate handles DELETE /api/v1/certificates/:namespace/:name
func (h *Handler) DeleteCertificate(c *gin.Context) {
	namespace := c.Param("namespace")
	name := c.Param("name")

	certGVR := schema.GroupVersionResource{
		Group:    "cert-manager.io",
		Version:  "v1",
		Resource: "certificates",
	}

	dynamicClient := h.getDynamicClientFromContext(c)
	err := dynamicClient.Resource(certGVR).Namespace(namespace).Delete(context.TODO(), name, metav1.DeleteOptions{})
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	// Invalidate cache
	h.invalidateCertificateCache(namespace, name)

	c.JSON(http.StatusOK, gin.H{"message": "Certificate deleted successfully"})
}

// RenewCertificate handles POST /api/v1/certificates/:namespace/:name/renew
func (h *Handler) RenewCertificate(c *gin.Context) {
	namespace := c.Param("namespace")
	name := c.Param("name")

	certGVR := schema.GroupVersionResource{
		Group:    "cert-manager.io",
		Version:  "v1",
		Resource: "certificates",
	}

	dynamicClient := h.getDynamicClientFromContext(c)
	cert, err := dynamicClient.Resource(certGVR).Namespace(namespace).Get(context.TODO(), name, metav1.GetOptions{})
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Certificate not found"})
		return
	}

	// Get secret name from certificate spec
	spec := cert.Object["spec"].(map[string]interface{})
	secretName := ""
	if sn, ok := spec["secretName"].(string); ok {
		secretName = sn
	}

	if secretName == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Certificate does not have a secretName configured"})
		return
	}

	// Delete the secret to trigger certificate renewal
	clientset := h.getClientsetFromContext(c)
	err = clientset.CoreV1().Secrets(namespace).Delete(context.TODO(), secretName, metav1.DeleteOptions{})
	if err != nil {
		log.Printf("Error deleting secret %s/%s: %v", namespace, secretName, err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": fmt.Sprintf("Failed to delete secret: %v", err)})
		return
	}

	// Invalidate cache for this certificate
	h.invalidateCertificateCache(namespace, name)

	c.JSON(http.StatusOK, gin.H{"message": "Certificate renewal triggered successfully"})
}

// GetIssuers handles GET /api/v1/issuers
func (h *Handler) GetIssuers(c *gin.Context) {
	namespace := c.Query("namespace")
	forceRefresh := c.Query("force") == "true"

	// Try to get from cache first
	if h.CacheService != nil && !forceRefresh {
		nsKey := namespace
		if nsKey == "" {
			nsKey = "all"
		}
		cacheKey := fmt.Sprintf(services.CacheKeyIssuerList, nsKey)
		var cachedIssuers []models.Issuer
		if err := h.CacheService.Get(cacheKey, &cachedIssuers); err == nil {
			log.Printf("Cache hit for issuers, namespace: %s", namespace)
			c.JSON(http.StatusOK, cachedIssuers)
			return
		}
		log.Printf("Cache miss for issuers, namespace: %s", namespace)
	}

	issuerGVR := schema.GroupVersionResource{
		Group:    "cert-manager.io",
		Version:  "v1",
		Resource: "issuers",
	}

	var issuers []models.Issuer

	if namespace != "" {
		dynamicClient := h.getDynamicClientFromContext(c)
		issuerList, err := dynamicClient.Resource(issuerGVR).Namespace(namespace).List(context.TODO(), metav1.ListOptions{})
		if err != nil {
			log.Printf("Error listing issuers in namespace %s: %v", namespace, err)
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}

		for _, item := range issuerList.Items {
			metadata := item.Object["metadata"].(map[string]interface{})
			name := ""
			if n, ok := metadata["name"].(string); ok {
				name = n
			}
			ns := ""
			if nsVal, ok := metadata["namespace"].(string); ok {
				ns = nsVal
			}
			var spec map[string]interface{}
			if s, ok := item.Object["spec"].(map[string]interface{}); ok {
				spec = s
			}
			var status map[string]interface{}
			if st, ok := item.Object["status"].(map[string]interface{}); ok {
				status = st
			}
			issuers = append(issuers, models.Issuer{
				Name:      name,
				Namespace: ns,
				Kind:      "Issuer",
				Spec:      spec,
				Status:    status,
			})
		}
	} else {
		clientset := h.getClientsetFromContext(c)
		dynamicClient := h.getDynamicClientFromContext(c)
		namespaces, err := clientset.CoreV1().Namespaces().List(context.TODO(), metav1.ListOptions{})
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}

		for _, ns := range namespaces.Items {
			issuerList, err := dynamicClient.Resource(issuerGVR).Namespace(ns.Name).List(context.TODO(), metav1.ListOptions{})
			if err != nil {
				continue
			}

			for _, item := range issuerList.Items {
				metadata := item.Object["metadata"].(map[string]interface{})
				name := ""
				if n, ok := metadata["name"].(string); ok {
					name = n
				}
				var spec map[string]interface{}
				if s, ok := item.Object["spec"].(map[string]interface{}); ok {
					spec = s
				}
				var status map[string]interface{}
				if st, ok := item.Object["status"].(map[string]interface{}); ok {
					status = st
				}
				issuers = append(issuers, models.Issuer{
					Name:      name,
					Namespace: ns.Name,
					Kind:      "Issuer",
					Spec:      spec,
					Status:    status,
				})
			}
		}
	}

	// Cache the result
	if h.CacheService != nil {
		nsKey := namespace
		if nsKey == "" {
			nsKey = "all"
		}
		cacheKey := fmt.Sprintf(services.CacheKeyIssuerList, nsKey)
		if err := h.CacheService.Set(cacheKey, issuers, services.TTLMedium); err != nil {
			log.Printf("Warning: Failed to cache issuers: %v", err)
		}
	}

	c.JSON(http.StatusOK, issuers)
}

// GetClusterIssuers handles GET /api/v1/clusterissuers
func (h *Handler) GetClusterIssuers(c *gin.Context) {
	forceRefresh := c.Query("force") == "true"

	// Try to get from cache first
	if h.CacheService != nil && !forceRefresh {
		cacheKey := services.CacheKeyClusterIssuerList
		var cachedIssuers []models.Issuer
		if err := h.CacheService.Get(cacheKey, &cachedIssuers); err == nil {
			log.Printf("Cache hit for cluster issuers")
			c.JSON(http.StatusOK, cachedIssuers)
			return
		}
		log.Printf("Cache miss for cluster issuers")
	}

	clusterIssuerGVR := schema.GroupVersionResource{
		Group:    "cert-manager.io",
		Version:  "v1",
		Resource: "clusterissuers",
	}

	var issuers []models.Issuer

	dynamicClient := h.getDynamicClientFromContext(c)
	clusterIssuerList, err := dynamicClient.Resource(clusterIssuerGVR).List(context.TODO(), metav1.ListOptions{})
	if err != nil {
		log.Printf("Error listing cluster issuers: %v", err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	for _, item := range clusterIssuerList.Items {
		metadata := item.Object["metadata"].(map[string]interface{})
		name := ""
		if n, ok := metadata["name"].(string); ok {
			name = n
		}
		log.Printf("ClusterIssuer found: %s", name)
		var spec map[string]interface{}
		if s, ok := item.Object["spec"].(map[string]interface{}); ok {
			spec = s
		}
		var status map[string]interface{}
		if st, ok := item.Object["status"].(map[string]interface{}); ok {
			status = st
		}
		issuers = append(issuers, models.Issuer{
			Name:      name,
			Namespace: "",
			Kind:      "ClusterIssuer",
			Spec:      spec,
			Status:    status,
		})
	}

	// Cache the result
	if h.CacheService != nil {
		cacheKey := services.CacheKeyClusterIssuerList
		if err := h.CacheService.Set(cacheKey, issuers, services.TTLMedium); err != nil {
			log.Printf("Warning: Failed to cache cluster issuers: %v", err)
		}
	}

	log.Printf("Returning %d cluster issuers", len(issuers))
	c.JSON(http.StatusOK, issuers)
}

// CreateIssuer handles POST /api/v1/issuers
func (h *Handler) CreateIssuer(c *gin.Context) {
	var req models.CreateIssuerRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	if req.Kind != "Issuer" && req.Kind != "ClusterIssuer" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "kind must be 'Issuer' or 'ClusterIssuer'"})
		return
	}

	var gvr schema.GroupVersionResource
	if req.Kind == "ClusterIssuer" {
		gvr = schema.GroupVersionResource{
			Group:    "cert-manager.io",
			Version:  "v1",
			Resource: "clusterissuers",
		}
	} else {
		gvr = schema.GroupVersionResource{
			Group:    "cert-manager.io",
			Version:  "v1",
			Resource: "issuers",
		}
		if req.Namespace == "" {
			c.JSON(http.StatusBadRequest, gin.H{"error": "namespace is required for Issuer"})
			return
		}
	}

	issuer := &unstructured.Unstructured{
		Object: map[string]interface{}{
			"apiVersion": "cert-manager.io/v1",
			"kind":       req.Kind,
			"metadata": map[string]interface{}{
				"name": req.Name,
			},
			"spec": req.Spec,
		},
	}

	dynamicClient := h.getDynamicClientFromContext(c)
	var created *unstructured.Unstructured
	var err error

	if req.Kind == "ClusterIssuer" {
		created, err = dynamicClient.Resource(gvr).Create(context.TODO(), issuer, metav1.CreateOptions{})
	} else {
		created, err = dynamicClient.Resource(gvr).Namespace(req.Namespace).Create(context.TODO(), issuer, metav1.CreateOptions{})
	}

	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	metadata := created.Object["metadata"].(map[string]interface{})
	name := ""
	if n, ok := metadata["name"].(string); ok {
		name = n
	}
	namespace := ""
	if ns, ok := metadata["namespace"].(string); ok {
		namespace = ns
	}
	var spec map[string]interface{}
	if s, ok := created.Object["spec"].(map[string]interface{}); ok {
		spec = s
	}
	var status map[string]interface{}
	if st, ok := created.Object["status"].(map[string]interface{}); ok {
		status = st
	}

	// Invalidate cache
	h.invalidateIssuerCache(req.Kind, namespace, name)

	c.JSON(http.StatusCreated, models.Issuer{
		Name:      name,
		Namespace: namespace,
		Kind:      req.Kind,
		Spec:      spec,
		Status:    status,
	})
}

// UpdateIssuer handles PUT /api/v1/issuers/:kind/:namespace/:name
func (h *Handler) UpdateIssuer(c *gin.Context) {
	kind := c.Param("kind")
	namespace := c.Param("namespace")
	name := c.Param("name")

	if kind != "issuer" && kind != "clusterissuer" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "kind must be 'issuer' or 'clusterissuer'"})
		return
	}

	var req models.UpdateIssuerRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	var gvr schema.GroupVersionResource
	var resourceKind string
	if kind == "clusterissuer" {
		gvr = schema.GroupVersionResource{
			Group:    "cert-manager.io",
			Version:  "v1",
			Resource: "clusterissuers",
		}
		resourceKind = "ClusterIssuer"
	} else {
		gvr = schema.GroupVersionResource{
			Group:    "cert-manager.io",
			Version:  "v1",
			Resource: "issuers",
		}
		resourceKind = "Issuer"
		if namespace == "" {
			c.JSON(http.StatusBadRequest, gin.H{"error": "namespace is required for Issuer"})
			return
		}
	}

	dynamicClient := h.getDynamicClientFromContext(c)
	var existing *unstructured.Unstructured
	var err error

	if kind == "clusterissuer" {
		existing, err = dynamicClient.Resource(gvr).Get(context.TODO(), name, metav1.GetOptions{})
	} else {
		existing, err = dynamicClient.Resource(gvr).Namespace(namespace).Get(context.TODO(), name, metav1.GetOptions{})
	}

	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Issuer not found"})
		return
	}

	// Update spec
	existing.Object["spec"] = req.Spec

	var updated *unstructured.Unstructured
	if kind == "clusterissuer" {
		updated, err = dynamicClient.Resource(gvr).Update(context.TODO(), existing, metav1.UpdateOptions{})
	} else {
		updated, err = dynamicClient.Resource(gvr).Namespace(namespace).Update(context.TODO(), existing, metav1.UpdateOptions{})
	}

	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	metadata := updated.Object["metadata"].(map[string]interface{})
	updatedName := ""
	if n, ok := metadata["name"].(string); ok {
		updatedName = n
	}
	updatedNamespace := ""
	if ns, ok := metadata["namespace"].(string); ok {
		updatedNamespace = ns
	}
	var spec map[string]interface{}
	if s, ok := updated.Object["spec"].(map[string]interface{}); ok {
		spec = s
	}
	var status map[string]interface{}
	if st, ok := updated.Object["status"].(map[string]interface{}); ok {
		status = st
	}

	// Invalidate cache
	h.invalidateIssuerCache(resourceKind, updatedNamespace, updatedName)

	c.JSON(http.StatusOK, models.Issuer{
		Name:      updatedName,
		Namespace: updatedNamespace,
		Kind:      resourceKind,
		Spec:      spec,
		Status:    status,
	})
}

// DeleteIssuer handles DELETE /api/v1/issuers/:kind/:namespace/:name
func (h *Handler) DeleteIssuer(c *gin.Context) {
	kind := c.Param("kind")
	namespace := c.Param("namespace")
	name := c.Param("name")

	if kind != "issuer" && kind != "clusterissuer" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "kind must be 'issuer' or 'clusterissuer'"})
		return
	}

	var gvr schema.GroupVersionResource
	if kind == "clusterissuer" {
		gvr = schema.GroupVersionResource{
			Group:    "cert-manager.io",
			Version:  "v1",
			Resource: "clusterissuers",
		}
	} else {
		gvr = schema.GroupVersionResource{
			Group:    "cert-manager.io",
			Version:  "v1",
			Resource: "issuers",
		}
		if namespace == "" {
			c.JSON(http.StatusBadRequest, gin.H{"error": "namespace is required for Issuer"})
			return
		}
	}

	dynamicClient := h.getDynamicClientFromContext(c)
	var err error

	if kind == "clusterissuer" {
		err = dynamicClient.Resource(gvr).Delete(context.TODO(), name, metav1.DeleteOptions{})
	} else {
		err = dynamicClient.Resource(gvr).Namespace(namespace).Delete(context.TODO(), name, metav1.DeleteOptions{})
	}

	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	// Invalidate cache
	resourceKind := "Issuer"
	if kind == "clusterissuer" {
		resourceKind = "ClusterIssuer"
	}
	h.invalidateIssuerCache(resourceKind, namespace, name)

	c.JSON(http.StatusOK, gin.H{"message": "Issuer deleted successfully"})
}

