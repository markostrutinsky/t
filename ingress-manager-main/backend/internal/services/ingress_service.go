package services

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"log"
	"net"
	"regexp"
	"strings"
	"time"

	corev1 "k8s.io/api/core/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/apimachinery/pkg/apis/meta/v1/unstructured"
	"k8s.io/client-go/kubernetes"
	
	"ingress-manager-backend/internal/models"
)

type IngressService struct {
	clientset *kubernetes.Clientset
}

func NewIngressService(clientset *kubernetes.Clientset) *IngressService {
	return &IngressService{
		clientset: clientset,
	}
}

// ParseIngress parses an Ingress resource from unstructured data
func (s *IngressService) ParseIngress(item *unstructured.Unstructured) models.IngressResource {
	metadata := item.Object["metadata"].(map[string]interface{})
	spec := item.Object["spec"].(map[string]interface{})

	name := ""
	if n, ok := metadata["name"].(string); ok {
		name = n
	}

	namespace := ""
	if ns, ok := metadata["namespace"].(string); ok {
		namespace = ns
	}

	var hosts []string
	var paths []models.IngressPath
	var rules []models.IngressRule

	if rulesList, ok := spec["rules"].([]interface{}); ok {
		for _, ruleObj := range rulesList {
			ruleMap := ruleObj.(map[string]interface{})
			rule := models.IngressRule{}

			if host, ok := ruleMap["host"].(string); ok {
				rule.Host = host
				if host != "" {
					hosts = append(hosts, host)
				}
			}

			if httpObj, ok := ruleMap["http"].(map[string]interface{}); ok {
				if pathsList, ok := httpObj["paths"].([]interface{}); ok {
					for _, pathObj := range pathsList {
						pathMap := pathObj.(map[string]interface{})
						path := models.IngressPath{}

						if p, ok := pathMap["path"].(string); ok {
							path.Path = p
						}

						if pt, ok := pathMap["pathType"].(string); ok {
							path.PathType = pt
						}

						if backendObj, ok := pathMap["backend"].(map[string]interface{}); ok {
							if serviceObj, ok := backendObj["service"].(map[string]interface{}); ok {
								if svcName, ok := serviceObj["name"].(string); ok {
									path.Service = svcName
								}

								if portObj, ok := serviceObj["port"].(map[string]interface{}); ok {
									if portNum, ok := portObj["number"].(int64); ok {
										path.Port = int(portNum)
									} else if portNum, ok := portObj["number"].(json.Number); ok {
										if num, err := portNum.Int64(); err == nil {
											path.Port = int(num)
										}
									}
								}
							}
						}

						paths = append(paths, path)
						rule.Paths = append(rule.Paths, path)
					}
				}
			}

			rules = append(rules, rule)
		}
	}

	var tlsConfigs []models.IngressTLS
	if tlsList, ok := spec["tls"].([]interface{}); ok {
		for _, tlsObj := range tlsList {
			tlsMap := tlsObj.(map[string]interface{})
			tls := models.IngressTLS{}

			if hostsList, ok := tlsMap["hosts"].([]interface{}); ok {
				for _, h := range hostsList {
					if host, ok := h.(string); ok {
						tls.Hosts = append(tls.Hosts, host)
					}
				}
			}

			if secretName, ok := tlsMap["secretName"].(string); ok {
				tls.SecretName = secretName
			}

			tlsConfigs = append(tlsConfigs, tls)
		}
	}

	annotations := make(map[string]string)
	if anns, ok := metadata["annotations"].(map[string]interface{}); ok {
		for k, v := range anns {
			if val, ok := v.(string); ok {
				annotations[k] = val
			}
		}
	}

	labels := make(map[string]string)
	if lbls, ok := metadata["labels"].(map[string]interface{}); ok {
		for k, v := range lbls {
			if val, ok := v.(string); ok {
				labels[k] = val
			}
		}
	}

	createdAt := ""
	if creationTimestamp, ok := metadata["creationTimestamp"].(string); ok {
		createdAt = creationTimestamp
	}

	var ingressClassName *string
	if className, ok := spec["ingressClassName"]; ok {
		if classNameStr, ok := className.(string); ok && classNameStr != "" {
			ingressClassName = &classNameStr
		}
	}

	return models.IngressResource{
		Name:            name,
		Namespace:       namespace,
		Hosts:           hosts,
		Paths:           paths,
		Rules:           rules,
		TLS:             tlsConfigs,
		Annotations:     annotations,
		Labels:          labels,
		CreatedAt:       createdAt,
		IngressClassName: ingressClassName,
	}
}

// ParseIngressStatus parses Ingress status information
func (s *IngressService) ParseIngressStatus(item *unstructured.Unstructured, namespace, name string, includeDNS bool, clientset *kubernetes.Clientset) models.IngressStatus {
	status := models.IngressStatus{
		DNSStatus: make(map[string]models.DNSStatus),
	}

	// Parse status from Kubernetes Ingress resource
	if statusObj, ok := item.Object["status"].(map[string]interface{}); ok {
		// Get LoadBalancer IP
		if lb, ok := statusObj["loadBalancer"].(map[string]interface{}); ok {
			if ingress, ok := lb["ingress"].([]interface{}); ok {
				for _, ing := range ingress {
					ingMap := ing.(map[string]interface{})
					if ip, ok := ingMap["ip"].(string); ok && ip != "" {
						status.IngressIPs = append(status.IngressIPs, ip)
						if status.LoadBalancerIP == "" {
							status.LoadBalancerIP = ip
						}
					}
					if hostname, ok := ingMap["hostname"].(string); ok && hostname != "" {
						status.IngressIPs = append(status.IngressIPs, hostname)
					}
				}
			}
		}
	}

	// Fallback: Get IP from the ingress controller's LoadBalancer service
	// This is especially useful for HAProxy and Traefik which don't always update ingress status correctly
	if clientset != nil {
		// Get ingressClassName from spec
		spec, ok := item.Object["spec"].(map[string]interface{})
		if ok {
			var ingressClassName string
			if className, exists := spec["ingressClassName"]; exists {
				if classNameStr, ok := className.(string); ok {
					ingressClassName = strings.ToLower(classNameStr)
				}
			}

			// For HAProxy, Traefik, and Contour, always use LoadBalancer service IP
			// For other controllers, use it as fallback if no IP in status
			shouldUseControllerIP := false
			if ingressClassName == "haproxy" || ingressClassName == "traefik" || ingressClassName == "contour" {
				// Always use controller IP for HAProxy, Traefik, and Contour
				shouldUseControllerIP = true
			} else if status.LoadBalancerIP == "" && len(status.IngressIPs) == 0 {
				// For other controllers, use as fallback
				shouldUseControllerIP = true
			}

			if shouldUseControllerIP && ingressClassName != "" {
				lbIP := s.getLoadBalancerIPForController(clientset, ingressClassName)
				if lbIP != "" {
					// For HAProxy/Traefik/Contour, replace status IPs with controller IP
					// For others, only use if no IP in status
					if ingressClassName == "haproxy" || ingressClassName == "traefik" || ingressClassName == "contour" {
						status.LoadBalancerIP = lbIP
						status.IngressIPs = []string{lbIP}
					} else if status.LoadBalancerIP == "" {
						status.LoadBalancerIP = lbIP
						if len(status.IngressIPs) == 0 {
							status.IngressIPs = []string{lbIP}
						}
					}
				}
			}
		}
	}

	// Get Events for this Ingress
	events, lastEventTime := s.GetIngressEvents(namespace, name, clientset)
	status.Events = events
	status.LastEventTime = lastEventTime

	// Only check DNS if explicitly requested (it's slow)
	if includeDNS {
		// Get hosts from the ingress spec
		spec := item.Object["spec"].(map[string]interface{})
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
		for _, host := range hosts {
			dnsStatus := s.CheckDNS(host)
			status.DNSStatus[host] = dnsStatus
		}
	}

	return status
}

// getLoadBalancerIPForController finds the LoadBalancer IP for a given ingress controller
func (s *IngressService) getLoadBalancerIPForController(clientset *kubernetes.Clientset, ingressClassName string) string {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	// Map ingress class names to service name patterns
	servicePatterns := map[string][]string{
		"haproxy": {"haproxy-ingress", "haproxy"},
		"nginx":   {"ingress-nginx", "nginx-ingress"},
		"traefik": {"traefik"},
		"contour": {"contour-envoy", "envoy", "contour"},
	}

	patterns, exists := servicePatterns[ingressClassName]
	if !exists {
		// Try generic pattern based on class name
		patterns = []string{ingressClassName + "-ingress", ingressClassName}
	}

	// Search all namespaces for LoadBalancer services
	services, err := clientset.CoreV1().Services("").List(ctx, metav1.ListOptions{})
	if err != nil {
		log.Printf("Failed to list services for LoadBalancer IP lookup: %v", err)
		return ""
	}

	for _, svc := range services.Items {
		if svc.Spec.Type != corev1.ServiceTypeLoadBalancer {
			continue
		}

		svcName := strings.ToLower(svc.Name)
		// Check if service name matches any pattern
		for _, pattern := range patterns {
			if strings.Contains(svcName, pattern) {
				// Found matching service, get its LoadBalancer IP
				for _, lb := range svc.Status.LoadBalancer.Ingress {
					if lb.IP != "" {
						log.Printf("Found LoadBalancer IP %s for ingress class %s from service %s/%s", lb.IP, ingressClassName, svc.Namespace, svc.Name)
						return lb.IP
					}
					if lb.Hostname != "" {
						// Try to resolve hostname
						if resolved := s.resolveHostname(lb.Hostname); resolved != "" {
							log.Printf("Found LoadBalancer IP %s (from hostname %s) for ingress class %s from service %s/%s", resolved, lb.Hostname, ingressClassName, svc.Namespace, svc.Name)
							return resolved
						}
					}
				}
			}
		}
	}

	return ""
}

// resolveHostname resolves a hostname to an IP address
func (s *IngressService) resolveHostname(hostname string) string {
	ips, err := net.LookupIP(hostname)
	if err != nil || len(ips) == 0 {
		return ""
	}
	return ips[0].String()
}

// GetIngressEvents gets events for an Ingress
func (s *IngressService) GetIngressEvents(namespace, name string, clientset *kubernetes.Clientset) ([]models.IngressEvent, string) {
	var events []models.IngressEvent
	var lastEventTime string

	// Get events related to this ingress
	fieldSelector := fmt.Sprintf("involvedObject.name=%s,involvedObject.namespace=%s,involvedObject.kind=Ingress", name, namespace)
	eventList, err := clientset.CoreV1().Events(namespace).List(context.TODO(), metav1.ListOptions{
		FieldSelector: fieldSelector,
		Limit:         100,
	})

	if err != nil {
		log.Printf("Error getting events for ingress %s/%s: %v", namespace, name, err)
		return events, ""
	}

	// Group events by reason and type
	eventMap := make(map[string]*models.IngressEvent)
	for _, event := range eventList.Items {
		key := fmt.Sprintf("%s:%s", event.Type, event.Reason)
		
		if existing, ok := eventMap[key]; ok {
			existing.Count++
			if event.LastTimestamp.After(existing.LastSeenTime) {
				existing.LastSeen = event.LastTimestamp.Format(time.RFC3339)
				existing.LastSeenTime = event.LastTimestamp.Time
			}
			if event.FirstTimestamp.Time.Before(existing.FirstSeenTime) {
				existing.FirstSeen = event.FirstTimestamp.Format(time.RFC3339)
				existing.FirstSeenTime = event.FirstTimestamp.Time
			}
			if event.Message != "" {
				existing.Message = event.Message
			}
		} else {
			firstSeen := event.FirstTimestamp.Format(time.RFC3339)
			lastSeen := event.LastTimestamp.Format(time.RFC3339)
			eventMap[key] = &models.IngressEvent{
				Type:          string(event.Type),
				Reason:        event.Reason,
				Message:       event.Message,
				FirstSeen:     firstSeen,
				LastSeen:      lastSeen,
				FirstSeenTime: event.FirstTimestamp.Time,
				LastSeenTime:  event.LastTimestamp.Time,
				Count:         1,
			}
		}

		// Track latest event time
		if event.LastTimestamp.After(time.Time{}) {
			if lastEventTime == "" || event.LastTimestamp.Format(time.RFC3339) > lastEventTime {
				lastEventTime = event.LastTimestamp.Format(time.RFC3339)
			}
		}
	}

	// Convert map to slice
	for _, event := range eventMap {
		events = append(events, *event)
	}

	return events, lastEventTime
}

// CheckDNS checks DNS resolution for a hostname
func (s *IngressService) CheckDNS(hostname string) models.DNSStatus {
	status := models.DNSStatus{
		Resolved: false,
		ResolvedAt: time.Now().Format(time.RFC3339),
	}

	// Resolve DNS
	ips, err := net.LookupIP(hostname)
	if err != nil {
		status.Error = err.Error()
		return status
	}

	if len(ips) == 0 {
		status.Error = "No IP addresses found"
		return status
	}

	status.Resolved = true
	for _, ip := range ips {
		status.IPs = append(status.IPs, ip.String())
	}

	return status
}

// GetNginxIngressLogs gets logs from nginx ingress controller pods for an ingress
func (s *IngressService) GetNginxIngressLogs(ingress *unstructured.Unstructured, clientset *kubernetes.Clientset) ([]string, error) {
	log.Printf("Searching for nginx ingress controller pods for ingress logs...")
	
	// Try multiple common label selectors to find nginx ingress controller pods
	labelSelectors := []string{
		"app.kubernetes.io/name=ingress-nginx",
		"app=ingress-nginx",
		"component=ingress-nginx",
		"app.kubernetes.io/component=controller",
		"app.kubernetes.io/name=nginx-ingress",
	}

	var pods *corev1.PodList
	var podErr error
	var foundSelector string

	for _, selector := range labelSelectors {
		log.Printf("Trying label selector: %s", selector)
		pods, podErr = clientset.CoreV1().Pods("").List(context.TODO(), metav1.ListOptions{
			LabelSelector: selector,
		})
		if podErr == nil && len(pods.Items) > 0 {
			// Filter pods to ensure they are actually nginx ingress controllers
			var filteredPods []corev1.Pod
			for _, pod := range pods.Items {
				if s.IsNginxIngressPod(pod) {
					filteredPods = append(filteredPods, pod)
					log.Printf("Validated nginx ingress pod: %s/%s", pod.Namespace, pod.Name)
				} else {
					log.Printf("Pod %s/%s found by selector but not validated as nginx ingress", pod.Namespace, pod.Name)
				}
			}
			
			if len(filteredPods) > 0 {
				pods.Items = filteredPods
				foundSelector = selector
				log.Printf("Found %d validated nginx ingress pods with selector %s", len(filteredPods), selector)
				break
			} else {
				log.Printf("No validated nginx ingress pods found with selector %s", selector)
			}
		}
		if podErr != nil {
			log.Printf("Error with selector %s: %v", selector, podErr)
		}
	}

	// If no pods found with selectors, try intelligent search in common namespaces
	if pods == nil || len(pods.Items) == 0 {
		log.Printf("No pods found with label selectors, trying intelligent namespace-based search...")
		namespaces := []string{"ingress", "ingress-nginx", "kube-system", "default"}
		
		for _, ns := range namespaces {
			log.Printf("Searching in namespace: %s", ns)
			pods, podErr = clientset.CoreV1().Pods(ns).List(context.TODO(), metav1.ListOptions{})
			if podErr != nil {
				log.Printf("Error listing pods in namespace %s: %v", ns, podErr)
				continue
			}
			
			// Intelligent filtering: look for pods that are likely nginx ingress controllers
			var nginxPods []corev1.Pod
			for _, pod := range pods.Items {
				if s.IsNginxIngressPod(pod) {
					nginxPods = append(nginxPods, pod)
					log.Printf("Found potential nginx ingress pod: %s/%s", pod.Namespace, pod.Name)
				}
			}
			
			if len(nginxPods) > 0 {
				pods.Items = nginxPods
				foundSelector = fmt.Sprintf("namespace=%s (intelligent search)", ns)
				log.Printf("Found %d nginx ingress pods in namespace %s", len(nginxPods), ns)
				break
			}
		}
	}

	if pods == nil || len(pods.Items) == 0 {
		log.Printf("No nginx ingress controller pods found with any method")
		return []string{"No nginx ingress controller pods found"}, nil
	}

	log.Printf("Using pods found with selector: %s", foundSelector)

	// Filter to only running pods (pods are already validated by IsNginxIngressPod)
	var controllerPods []corev1.Pod
	for _, pod := range pods.Items {
		// Only include running pods (IsNginxIngressPod already filtered out admission pods)
		if pod.Status.Phase == corev1.PodRunning {
			controllerPods = append(controllerPods, pod)
			log.Printf("Including running controller pod: %s/%s", pod.Namespace, pod.Name)
		} else {
			log.Printf("Skipping pod %s/%s (status: %s)", pod.Namespace, pod.Name, pod.Status.Phase)
		}
	}
	
	if len(controllerPods) == 0 {
		log.Printf("No running nginx ingress controller pods found after filtering")
		return []string{"No running nginx ingress controller pods found. Please ensure the controller is running."}, nil
	}
	
	log.Printf("Filtered to %d running controller pods (from %d total pods)", len(controllerPods), len(pods.Items))

	// Get metadata values
	metadata := ingress.Object["metadata"].(map[string]interface{})
	ingressName := ""
	if n, ok := metadata["name"].(string); ok {
		ingressName = n
	}

	// Collect hosts from ingress spec for better log matching
	var hostMatchers []string
	if specObj, ok := ingress.Object["spec"].(map[string]interface{}); ok {
		if rulesList, ok := specObj["rules"].([]interface{}); ok {
			for _, ruleObj := range rulesList {
				if ruleMap, ok := ruleObj.(map[string]interface{}); ok {
					if host, ok := ruleMap["host"].(string); ok && host != "" {
						hostMatchers = append(hostMatchers, strings.ToLower(host))
					}
				}
			}
		}
	}
	// Also add ingress name for matching without case sensitivity
	if ingressName != "" {
		hostMatchers = append(hostMatchers, strings.ToLower(ingressName))
	}

	var allLogs []string
	var fallbackLogs []string
	var podErrors []string
	for _, pod := range controllerPods {
		// Get last 1000 lines of logs (increased for better coverage)
		log.Printf("Getting logs from pod %s/%s", pod.Namespace, pod.Name)
		logStream, err := clientset.CoreV1().Pods(pod.Namespace).GetLogs(pod.Name, &corev1.PodLogOptions{
			TailLines: int64Ptr(1000),
		}).Stream(context.TODO())
		if err != nil {
			log.Printf("Error getting logs from pod %s/%s: %v", pod.Namespace, pod.Name, err)
			podErrors = append(podErrors, fmt.Sprintf("Failed to get logs from %s/%s: %v", pod.Namespace, pod.Name, err))
			continue
		}

		buf := new(bytes.Buffer)
		bytesRead, readErr := buf.ReadFrom(logStream)
		logStream.Close()
		
		if readErr != nil {
			log.Printf("Error reading logs from pod %s/%s: %v", pod.Namespace, pod.Name, readErr)
			podErrors = append(podErrors, fmt.Sprintf("Failed to read logs from %s/%s: %v", pod.Namespace, pod.Name, readErr))
			continue
		}
		
		log.Printf("Read %d bytes from pod %s/%s", bytesRead, pod.Namespace, pod.Name)

		// Filter logs that mention this ingress or its hosts
		rawContent := buf.String()
		lines := strings.Split(rawContent, "\n")
		var podLogs []string
		for _, line := range lines {
			lineLower := strings.ToLower(line)
			if lineLower == "" {
				continue
			}
			fallbackLogs = append(fallbackLogs, line)

			matched := false
			if ingressName != "" && strings.Contains(lineLower, strings.ToLower(ingressName)) {
				matched = true
			}
			if !matched && strings.Contains(lineLower, "ingress") {
				matched = true
			}
			if !matched {
				for _, host := range hostMatchers {
					if host != "" && strings.Contains(lineLower, host) {
						matched = true
						break
					}
				}
			}

			if matched {
				podLogs = append(podLogs, line)
				allLogs = append(allLogs, line)
			}
		}
		log.Printf("Found %d matching lines (out of %d total lines) from pod %s/%s for ingress %s", len(podLogs), len(lines), pod.Namespace, pod.Name, ingressName)
	}

	if len(allLogs) == 0 {
		// If we had errors but no logs, return error info
		if len(podErrors) > 0 && len(fallbackLogs) == 0 {
			errorMsg := "No logs found for this ingress. Errors:\n" + strings.Join(podErrors, "\n")
			return []string{errorMsg}, nil
		}
		
		// If we didn't find specific matches, provide recent logs as fallback
		if len(fallbackLogs) == 0 {
			if len(podErrors) > 0 {
				return []string{"No logs found for this ingress. Errors:\n" + strings.Join(podErrors, "\n")}, nil
			}
			return []string{"No logs found for this ingress"}, nil
		}

		if len(fallbackLogs) > 50 {
			fallbackLogs = fallbackLogs[len(fallbackLogs)-50:]
		}

		result := []string{
			"No specific log entries matched this ingress. Showing recent controller logs instead:",
		}
		if len(podErrors) > 0 {
			result = append(result, "Note: Some pods had errors: "+strings.Join(podErrors, "; "))
		}
		result = append(result, fallbackLogs...)
		return result, nil
	}

	// Limit to last 100 lines
	if len(allLogs) > 100 {
		allLogs = allLogs[len(allLogs)-100:]
	}

	log.Printf("Returning %d filtered log lines for ingress %s", len(allLogs), ingressName)
	return allLogs, nil
}

// GetNginxIngressLogsByDomain gets logs from nginx ingress controller pods for a domain
func (s *IngressService) GetNginxIngressLogsByDomain(domain string, clientset *kubernetes.Clientset) ([]string, error) {
	log.Printf("Searching for nginx ingress controller pods for domain: %s", domain)
	
	// Try multiple common label selectors to find nginx ingress controller pods
	labelSelectors := []string{
		"app.kubernetes.io/name=ingress-nginx",
		"app=ingress-nginx",
		"component=ingress-nginx",
		"app.kubernetes.io/component=controller",
		"app.kubernetes.io/name=nginx-ingress",
	}

	var pods *corev1.PodList
	var podErr error
	var foundSelector string

	for _, selector := range labelSelectors {
		log.Printf("Trying label selector: %s", selector)
		pods, podErr = clientset.CoreV1().Pods("").List(context.TODO(), metav1.ListOptions{
			LabelSelector: selector,
		})
		if podErr == nil && len(pods.Items) > 0 {
			// Filter pods to ensure they are actually nginx ingress controllers
			var filteredPods []corev1.Pod
			for _, pod := range pods.Items {
				if s.IsNginxIngressPod(pod) {
					filteredPods = append(filteredPods, pod)
					log.Printf("Validated nginx ingress pod: %s/%s", pod.Namespace, pod.Name)
				} else {
					log.Printf("Pod %s/%s found by selector but not validated as nginx ingress", pod.Namespace, pod.Name)
				}
			}
			
			if len(filteredPods) > 0 {
				pods.Items = filteredPods
				foundSelector = selector
				log.Printf("Found %d validated nginx ingress pods with selector %s", len(filteredPods), selector)
				break
			} else {
				log.Printf("No validated nginx ingress pods found with selector %s", selector)
			}
		}
		if podErr != nil {
			log.Printf("Error with selector %s: %v", selector, podErr)
		}
	}

	// If no pods found with selectors, try intelligent search in common namespaces
	if pods == nil || len(pods.Items) == 0 {
		log.Printf("No pods found with label selectors, trying intelligent namespace-based search...")
		namespaces := []string{"ingress", "ingress-nginx", "kube-system", "default"}
		
		for _, ns := range namespaces {
			log.Printf("Searching in namespace: %s", ns)
			pods, podErr = clientset.CoreV1().Pods(ns).List(context.TODO(), metav1.ListOptions{})
			if podErr != nil {
				log.Printf("Error listing pods in namespace %s: %v", ns, podErr)
				continue
			}
			
			// Intelligent filtering: look for pods that are likely nginx ingress controllers
			var nginxPods []corev1.Pod
			for _, pod := range pods.Items {
				if s.IsNginxIngressPod(pod) {
					nginxPods = append(nginxPods, pod)
					log.Printf("Found potential nginx ingress pod: %s/%s", pod.Namespace, pod.Name)
				}
			}
			
			if len(nginxPods) > 0 {
				pods.Items = nginxPods
				foundSelector = fmt.Sprintf("namespace=%s (intelligent search)", ns)
				log.Printf("Found %d nginx ingress pods in namespace %s", len(nginxPods), ns)
				break
			}
		}
	}

	if pods == nil || len(pods.Items) == 0 {
		log.Printf("No nginx ingress controller pods found with any method")
		return []string{"No nginx ingress controller pods found. Please ensure nginx ingress controller is installed in the cluster."}, nil
	}

	log.Printf("Using pods found with selector: %s", foundSelector)
	
	// Filter out admission and helper pods before getting logs
	var controllerPods []corev1.Pod
	var allRunningPods []corev1.Pod
	
	for _, pod := range pods.Items {
		podName := strings.ToLower(pod.Name)
		
		// Skip admission webhook pods and other helper pods
		if strings.Contains(podName, "admission-create") || 
		   strings.Contains(podName, "admission-patch") ||
		   strings.Contains(podName, "admission-delete") ||
		   strings.Contains(podName, "-create-") ||
		   strings.Contains(podName, "-patch-") ||
		   strings.Contains(podName, "-delete-") {
			log.Printf("Skipping helper pod: %s/%s", pod.Namespace, pod.Name)
			continue
		}
		
		// Only include running pods
		if pod.Status.Phase == corev1.PodRunning {
			allRunningPods = append(allRunningPods, pod)
			
			// Prefer pods with "controller" in name, but also accept other nginx ingress pods
			if strings.Contains(podName, "controller") {
				controllerPods = append(controllerPods, pod)
			}
		}
	}
	
	// If no controller pods found, use all running pods (fallback)
	if len(controllerPods) == 0 {
		log.Printf("No pods with 'controller' in name found, using all running pods as fallback")
		controllerPods = allRunningPods
	}
	
	if len(controllerPods) == 0 {
		log.Printf("No running nginx ingress controller pods found after filtering")
		return []string{"No running nginx ingress controller pods found. Please ensure the controller is running."}, nil
	}
	
	log.Printf("Filtered to %d controller pods (from %d total pods)", len(controllerPods), len(pods.Items))
	log.Printf("Searching for logs containing domain: %s", domain)
	var allLogs []string
	var podErrors []string

	for _, pod := range controllerPods {
		log.Printf("Getting logs from pod %s/%s", pod.Namespace, pod.Name)
		// Get last 1000 lines of logs (increased for better coverage)
		logStream, err := clientset.CoreV1().Pods(pod.Namespace).GetLogs(pod.Name, &corev1.PodLogOptions{
			TailLines: int64Ptr(1000),
		}).Stream(context.TODO())
		if err != nil {
			log.Printf("Error getting logs from pod %s/%s: %v", pod.Namespace, pod.Name, err)
			podErrors = append(podErrors, fmt.Sprintf("Failed to get logs from %s/%s: %v", pod.Namespace, pod.Name, err))
			continue
		}

		buf := new(bytes.Buffer)
		bytesRead, readErr := buf.ReadFrom(logStream)
		logStream.Close()
		
		if readErr != nil {
			log.Printf("Error reading logs from pod %s/%s: %v", pod.Namespace, pod.Name, readErr)
			podErrors = append(podErrors, fmt.Sprintf("Failed to read logs from %s/%s: %v", pod.Namespace, pod.Name, readErr))
			continue
		}
		
		log.Printf("Read %d bytes from pod %s/%s", bytesRead, pod.Namespace, pod.Name)

		// Filter logs that mention this domain (case-insensitive)
		logContent := buf.String()
		lines := strings.Split(logContent, "\n")
		var podLogs []string
		domainLower := strings.ToLower(domain)
		
		for _, line := range lines {
			lineLower := strings.ToLower(line)
			if strings.Contains(lineLower, domainLower) {
				podLogs = append(podLogs, line)
			}
		}
		log.Printf("Found %d matching lines (out of %d total lines) from pod %s/%s for domain %s", len(podLogs), len(lines), pod.Namespace, pod.Name, domain)
		allLogs = append(allLogs, podLogs...)
	}

	// If we had errors but no logs, return error info
	if len(allLogs) == 0 && len(podErrors) > 0 {
		errorMsg := "No logs found for this domain. Errors:\n" + strings.Join(podErrors, "\n")
		return []string{errorMsg}, nil
	}

	if len(allLogs) == 0 {
		return []string{"No logs found for this domain in nginx ingress controller pods"}, nil
	}

	// Limit to last 100 lines
	if len(allLogs) > 100 {
		allLogs = allLogs[len(allLogs)-100:]
	}

	log.Printf("Returning %d filtered log lines for domain %s", len(allLogs), domain)
	return allLogs, nil
}

// GetHaproxyIngressLogs gets logs from HAProxy ingress controller pods for an ingress
func (s *IngressService) GetHaproxyIngressLogs(ingress *unstructured.Unstructured, clientset *kubernetes.Clientset) ([]string, error) {
	log.Printf("Searching for HAProxy ingress controller pods for ingress logs...")
	
	// Try multiple common label selectors to find HAProxy ingress controller pods
	labelSelectors := []string{
		"app.kubernetes.io/name=haproxy-ingress",
		"app=haproxy-ingress",
		"app.kubernetes.io/name=haproxy",
	}

	var pods *corev1.PodList
	var podErr error

	for _, selector := range labelSelectors {
		log.Printf("Trying label selector: %s", selector)
		pods, podErr = clientset.CoreV1().Pods("").List(context.TODO(), metav1.ListOptions{
			LabelSelector: selector,
		})
		if podErr == nil && len(pods.Items) > 0 {
			// Filter pods to ensure they are actually HAProxy ingress controllers
			var filteredPods []corev1.Pod
			for _, pod := range pods.Items {
				if s.IsHaproxyIngressPod(pod) {
					filteredPods = append(filteredPods, pod)
					log.Printf("Validated HAProxy ingress pod: %s/%s", pod.Namespace, pod.Name)
				}
			}
			
			if len(filteredPods) > 0 {
				pods.Items = filteredPods
				log.Printf("Found %d validated HAProxy ingress pods with selector %s", len(filteredPods), selector)
				break
			}
		}
	}

	// If no pods found with selectors, try intelligent search in common namespaces
	if pods == nil || len(pods.Items) == 0 {
		log.Printf("No pods found with label selectors, trying intelligent namespace-based search...")
		namespaces := []string{"haproxy-ingress", "ingress", "kube-system", "default"}
		
		for _, ns := range namespaces {
			pods, podErr = clientset.CoreV1().Pods(ns).List(context.TODO(), metav1.ListOptions{})
			if podErr != nil {
				continue
			}
			
			var haproxyPods []corev1.Pod
			for _, pod := range pods.Items {
				if s.IsHaproxyIngressPod(pod) {
					haproxyPods = append(haproxyPods, pod)
				}
			}
			
			if len(haproxyPods) > 0 {
				pods.Items = haproxyPods
				log.Printf("Found HAProxy ingress pods in namespace %s", ns)
				break
			}
		}
	}

	if pods == nil || len(pods.Items) == 0 {
		log.Printf("No HAProxy ingress controller pods found with any method")
		return []string{"No HAProxy ingress controller pods found"}, nil
	}

	// Filter to only running pods
	var controllerPods []corev1.Pod
	for _, pod := range pods.Items {
		if pod.Status.Phase == corev1.PodRunning {
			controllerPods = append(controllerPods, pod)
		}
	}
	
	if len(controllerPods) == 0 {
		log.Printf("No running HAProxy ingress controller pods found")
		return []string{"No running HAProxy ingress controller pods found. Please ensure the controller is running."}, nil
	}

	log.Printf("Found %d running HAProxy ingress controller pods", len(controllerPods))
	var allLogs []string
	var podErrors []string

	for _, pod := range controllerPods {
		logStream, err := clientset.CoreV1().Pods(pod.Namespace).GetLogs(pod.Name, &corev1.PodLogOptions{
			TailLines: int64Ptr(1000),
		}).Stream(context.TODO())
		if err != nil {
			podErrors = append(podErrors, fmt.Sprintf("Failed to get logs from %s/%s: %v", pod.Namespace, pod.Name, err))
			continue
		}

		buf := new(bytes.Buffer)
		_, readErr := buf.ReadFrom(logStream)
		logStream.Close()
		
		if readErr != nil {
			podErrors = append(podErrors, fmt.Sprintf("Failed to read logs from %s/%s: %v", pod.Namespace, pod.Name, readErr))
			continue
		}

		allLogs = append(allLogs, buf.String())
	}

	if len(allLogs) == 0 && len(podErrors) > 0 {
		errorMsg := "No logs found. Errors:\n" + strings.Join(podErrors, "\n")
		return []string{errorMsg}, nil
	}

	if len(allLogs) == 0 {
		return []string{"No logs found from HAProxy ingress controller pods"}, nil
	}

	// Combine all logs
	combinedLogs := strings.Join(allLogs, "\n")
	lines := strings.Split(combinedLogs, "\n")
	
	// Limit to last 100 lines
	if len(lines) > 100 {
		lines = lines[len(lines)-100:]
	}

	return lines, nil
}

// GetHaproxyIngressLogsByDomain gets logs from HAProxy ingress controller pods for a domain
func (s *IngressService) GetHaproxyIngressLogsByDomain(domain string, clientset *kubernetes.Clientset) ([]string, error) {
	log.Printf("Searching for HAProxy ingress controller pods for domain: %s", domain)
	
	// Try multiple common label selectors
	labelSelectors := []string{
		"app.kubernetes.io/name=haproxy-ingress",
		"app=haproxy-ingress",
		"app.kubernetes.io/name=haproxy",
	}

	var pods *corev1.PodList
	var podErr error

	for _, selector := range labelSelectors {
		pods, podErr = clientset.CoreV1().Pods("").List(context.TODO(), metav1.ListOptions{
			LabelSelector: selector,
		})
		if podErr == nil && len(pods.Items) > 0 {
			var filteredPods []corev1.Pod
			for _, pod := range pods.Items {
				if s.IsHaproxyIngressPod(pod) {
					filteredPods = append(filteredPods, pod)
				}
			}
			
			if len(filteredPods) > 0 {
				pods.Items = filteredPods
				break
			}
		}
	}

	// If no pods found with selectors, try intelligent search
	if pods == nil || len(pods.Items) == 0 {
		namespaces := []string{"haproxy-ingress", "ingress", "kube-system", "default"}
		
		for _, ns := range namespaces {
			pods, podErr = clientset.CoreV1().Pods(ns).List(context.TODO(), metav1.ListOptions{})
			if podErr != nil {
				continue
			}
			
			var haproxyPods []corev1.Pod
			for _, pod := range pods.Items {
				if s.IsHaproxyIngressPod(pod) {
					haproxyPods = append(haproxyPods, pod)
				}
			}
			
			if len(haproxyPods) > 0 {
				pods.Items = haproxyPods
				break
			}
		}
	}

	if pods == nil || len(pods.Items) == 0 {
		return []string{"No HAProxy ingress controller pods found. Please ensure HAProxy ingress controller is installed in the cluster."}, nil
	}

	// Filter to running pods
	var controllerPods []corev1.Pod
	for _, pod := range pods.Items {
		if pod.Status.Phase == corev1.PodRunning {
			controllerPods = append(controllerPods, pod)
		}
	}
	
	if len(controllerPods) == 0 {
		return []string{"No running HAProxy ingress controller pods found. Please ensure the controller is running."}, nil
	}

	var allLogs []string
	var podErrors []string

	for _, pod := range controllerPods {
		logStream, err := clientset.CoreV1().Pods(pod.Namespace).GetLogs(pod.Name, &corev1.PodLogOptions{
			TailLines: int64Ptr(1000),
		}).Stream(context.TODO())
		if err != nil {
			podErrors = append(podErrors, fmt.Sprintf("Failed to get logs from %s/%s: %v", pod.Namespace, pod.Name, err))
			continue
		}

		buf := new(bytes.Buffer)
		_, readErr := buf.ReadFrom(logStream)
		logStream.Close()
		
		if readErr != nil {
			podErrors = append(podErrors, fmt.Sprintf("Failed to read logs from %s/%s: %v", pod.Namespace, pod.Name, readErr))
			continue
		}

		// Filter logs that mention this domain
		logContent := buf.String()
		lines := strings.Split(logContent, "\n")
		var podLogs []string
		domainLower := strings.ToLower(domain)
		
		for _, line := range lines {
			lineLower := strings.ToLower(line)
			if strings.Contains(lineLower, domainLower) {
				podLogs = append(podLogs, line)
			}
		}
		allLogs = append(allLogs, podLogs...)
	}

	if len(allLogs) == 0 && len(podErrors) > 0 {
		errorMsg := "No logs found for this domain. Errors:\n" + strings.Join(podErrors, "\n")
		return []string{errorMsg}, nil
	}

	if len(allLogs) == 0 {
		return []string{"No logs found for this domain in HAProxy ingress controller pods"}, nil
	}

	// Limit to last 100 lines
	if len(allLogs) > 100 {
		allLogs = allLogs[len(allLogs)-100:]
	}

	return allLogs, nil
}

// IsNginxIngressPod checks if a pod is likely an nginx ingress controller
func (s *IngressService) IsNginxIngressPod(pod corev1.Pod) bool {
	podName := strings.ToLower(pod.Name)
	podLabels := pod.Labels
	
	// Exclude admission webhook pods and other helper pods
	excludedPatterns := []string{
		"admission-create",
		"admission-patch",
		"admission-delete",
		"admission-webhook",
		"-create-",
		"-patch-",
		"-delete-",
		"-job",
		"-backup",
		"-cleanup",
	}
	for _, pattern := range excludedPatterns {
		if strings.Contains(podName, pattern) {
			return false
		}
	}
	
	// Exclude pods that are in Completed or Error state (likely jobs)
	if pod.Status.Phase == corev1.PodSucceeded || pod.Status.Phase == corev1.PodFailed {
		// Only exclude if it's clearly a job pod (has job-name label or is in job namespace pattern)
		if strings.Contains(podName, "job") || strings.Contains(podName, "create") || strings.Contains(podName, "patch") {
			return false
		}
	}
	
	// First check container image names (most reliable indicator)
	hasNginxIngressImage := false
	for _, container := range pod.Spec.Containers {
		imageLower := strings.ToLower(container.Image)
		// Check for nginx ingress controller specific images
		if strings.Contains(imageLower, "nginx-ingress") ||
		   strings.Contains(imageLower, "ingress-nginx") ||
		   strings.Contains(imageLower, "k8s.gcr.io/ingress-nginx") ||
		   strings.Contains(imageLower, "quay.io/kubernetes-ingress-controller") ||
		   strings.Contains(imageLower, "registry.k8s.io/ingress-nginx") {
			// Exclude common non-nginx-ingress images
			if !strings.Contains(imageLower, "traefik") && 
			   !strings.Contains(imageLower, "kong") &&
			   !strings.Contains(imageLower, "haproxy") {
				hasNginxIngressImage = true
				break
			}
		}
	}
	
	// If we have a clear nginx ingress image, check it's not an admission pod
	if hasNginxIngressImage {
		// Additional check: make sure it's a running controller pod, not a job
		if pod.Status.Phase == corev1.PodRunning {
			return true
		}
		// For non-running pods, only accept if name clearly indicates controller
		if strings.Contains(podName, "controller") && !strings.Contains(podName, "admission") {
			return true
		}
	}
	
	// Check pod name patterns (must have both nginx AND ingress keywords)
	namePatterns := []*regexp.Regexp{
		regexp.MustCompile(`nginx.*ingress.*controller`),
		regexp.MustCompile(`ingress.*nginx.*controller`),
		regexp.MustCompile(`nginx.*ingress`),
	}
	
	// Check if pod name matches any pattern
	for _, pattern := range namePatterns {
		if pattern.MatchString(podName) {
			return true
		}
	}
	
	// More strict check: must have BOTH nginx AND ingress in name
	hasNginx := strings.Contains(podName, "nginx")
	hasIngress := strings.Contains(podName, "ingress")
	hasController := strings.Contains(podName, "controller")
	
	// Pod likely is nginx ingress if it has nginx AND ingress (not just one)
	if hasNginx && hasIngress {
		// But exclude if it's clearly not a controller (e.g., just a test app)
		if !strings.Contains(podName, "test") && !strings.Contains(podName, "deployment") {
			return true
		}
	}
	
	// If has ingress and controller but no nginx, check labels more carefully
	if hasIngress && hasController && !hasNginx {
		// Only trust if we have specific labels
		labelKeys := []string{
			"app.kubernetes.io/name",
			"name",
		}
		
		for _, key := range labelKeys {
			if val, ok := podLabels[key]; ok {
				valLower := strings.ToLower(val)
				if strings.Contains(valLower, "nginx") && strings.Contains(valLower, "ingress") {
					return true
				}
			}
		}
	}
	
	// Check labels for common nginx ingress controller label patterns
	labelKeys := []string{
		"app.kubernetes.io/name",
		"name",
	}
	
	labelValuePatterns := []*regexp.Regexp{
		regexp.MustCompile(`ingress.*nginx`),
		regexp.MustCompile(`nginx.*ingress`),
	}
	
	for _, key := range labelKeys {
		if val, ok := podLabels[key]; ok {
			valLower := strings.ToLower(val)
			for _, pattern := range labelValuePatterns {
				if pattern.MatchString(valLower) {
					return true
				}
			}
		}
	}
	
	return false
}

// IsHaproxyIngressPod checks if a pod is an HAProxy Ingress Controller pod
func (s *IngressService) IsHaproxyIngressPod(pod corev1.Pod) bool {
	podName := strings.ToLower(pod.Name)
	podLabels := pod.Labels
	
	// Exclude admission webhook pods and other helper pods
	excludedPatterns := []string{
		"admission-create",
		"admission-patch",
		"admission-delete",
		"admission-webhook",
		"-create-",
		"-patch-",
		"-delete-",
		"-job",
		"-backup",
		"-cleanup",
	}
	for _, pattern := range excludedPatterns {
		if strings.Contains(podName, pattern) {
			return false
		}
	}
	
	// Exclude pods that are in Completed or Error state (likely jobs)
	if pod.Status.Phase == corev1.PodSucceeded || pod.Status.Phase == corev1.PodFailed {
		if strings.Contains(podName, "job") || strings.Contains(podName, "create") || strings.Contains(podName, "patch") {
			return false
		}
	}
	
	// First check container image names (most reliable indicator)
	hasHaproxyIngressImage := false
	for _, container := range pod.Spec.Containers {
		imageLower := strings.ToLower(container.Image)
		// Check for HAProxy Ingress Controller specific images
		if strings.Contains(imageLower, "haproxy-ingress") ||
		   strings.Contains(imageLower, "haproxytech/kubernetes-ingress") ||
		   strings.Contains(imageLower, "quay.io/haproxytech/kubernetes-ingress") {
			hasHaproxyIngressImage = true
			break
		}
	}
	
	// If we have a clear haproxy ingress image, check it's not an admission pod
	if hasHaproxyIngressImage {
		if pod.Status.Phase == corev1.PodRunning {
			return true
		}
		if strings.Contains(podName, "controller") && !strings.Contains(podName, "admission") {
			return true
		}
	}
	
	// Check pod name patterns
	namePatterns := []*regexp.Regexp{
		regexp.MustCompile(`haproxy.*ingress.*controller`),
		regexp.MustCompile(`ingress.*haproxy.*controller`),
		regexp.MustCompile(`haproxy.*ingress`),
	}
	
	for _, pattern := range namePatterns {
		if pattern.MatchString(podName) {
			return true
		}
	}
	
	// Check if pod has haproxy AND ingress in name
	hasHaproxy := strings.Contains(podName, "haproxy")
	hasIngress := strings.Contains(podName, "ingress")
	
	if hasHaproxy && hasIngress {
		if !strings.Contains(podName, "test") && !strings.Contains(podName, "deployment") {
			return true
		}
	}
	
	// Check labels for common haproxy ingress controller label patterns
	labelKeys := []string{
		"app.kubernetes.io/name",
		"app",
		"name",
	}
	
	labelValuePatterns := []*regexp.Regexp{
		regexp.MustCompile(`haproxy.*ingress`),
		regexp.MustCompile(`ingress.*haproxy`),
	}
	
	for _, key := range labelKeys {
		if val, ok := podLabels[key]; ok {
			valLower := strings.ToLower(val)
			for _, pattern := range labelValuePatterns {
				if pattern.MatchString(valLower) {
					return true
				}
			}
		}
	}
	
	return false
}

func int64Ptr(i int64) *int64 {
	return &i
}

