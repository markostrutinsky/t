package managers

import (
	"context"
	"encoding/json"
	"fmt"
	"log"
	"net"
	"os"
	"strings"
	"sync"
	"time"

	corev1 "k8s.io/api/core/v1"
	networkingv1 "k8s.io/api/networking/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/client-go/kubernetes"

	"ingress-manager-backend/internal/models"
	"ingress-manager-backend/internal/services"
)

type DNSManager struct {
	clientset         *kubernetes.Clientset
	namespace         string
	secretName        string
	defaultNameServers []string // Default NS servers to assign to new zones
	dnsServerIP       string    // Primary IP address of DNS server for A records
	dnsServerIPs      []string  // All available DNS server IPs (for multi-NS requirements)
	zones             map[string]*models.DNSZone
	records           map[string]*models.DNSRecord // zoneID -> []records
	mutex             sync.RWMutex
	cloudflare        *cloudflareIntegration
}

type cloudflareIntegration struct {
	enabled  bool
	zoneID   string
	nsDomain string
	nsPrefix string
	proxied  bool
	service  *services.CloudflareService
}

func NewDNSManager(clientset *kubernetes.Clientset, namespace string) *DNSManager {
	dm := &DNSManager{
		clientset:  clientset,
		namespace:  namespace,
		secretName: "ingress-manager-dns",
		zones:      make(map[string]*models.DNSZone),
		records:    make(map[string]*models.DNSRecord),
	}

	// Load default name servers from environment or ConfigMap
	dm.loadDefaultNameServers()

	// Load DNS server IPs from ConfigMap or auto-detect
	dm.loadDNSServerIPs()

	// Initialize Cloudflare integration if configured
	dm.initCloudflareIntegration()

	// Load zones and records from Kubernetes Secret
	if err := dm.loadFromSecret(); err != nil {
		log.Printf("Warning: Failed to load DNS zones from secret: %v", err)
	}

	return dm
}

// loadDefaultNameServers loads default NS servers from environment or ConfigMap
func (dm *DNSManager) loadDefaultNameServers() {
	// Try to load from ConfigMap first
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	configMap, err := dm.clientset.CoreV1().ConfigMaps(dm.namespace).Get(ctx, "ingress-manager-dns-config", metav1.GetOptions{})
	if err == nil {
		if nsData, ok := configMap.Data["defaultNameServers"]; ok {
			// Parse comma-separated list
			nsList := make([]string, 0)
			parts := strings.Split(nsData, ",")
			for _, ns := range parts {
				ns = strings.TrimSpace(ns)
				if ns != "" {
					nsList = append(nsList, ns)
				}
			}
			if len(nsList) > 0 {
				dm.defaultNameServers = nsList
				log.Printf("Loaded default name servers from ConfigMap: %v", dm.defaultNameServers)
				return
			}
		}
	}

	// Fall back to default values
	// Default shared nameservers under dnsmanager.cloud
	dm.defaultNameServers = []string{
		"ns1.%s.dnsmanager.cloud",
		"ns2.%s.dnsmanager.cloud",
	}
	log.Printf("Using default managed nameservers: %v", dm.defaultNameServers)
}

// loadDNSServerIPs loads DNS server IPs from ConfigMap or auto-detects
func (dm *DNSManager) loadDNSServerIPs() {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	var collected []string

	configMap, err := dm.clientset.CoreV1().ConfigMaps(dm.namespace).Get(ctx, "ingress-manager-dns-config", metav1.GetOptions{})
	if err == nil {
		if rawIPs, ok := configMap.Data["dnsServerIPs"]; ok {
			parsed := parseCSV(rawIPs)
			collected = append(collected, parsed...)
		}
		if ip, ok := configMap.Data["dnsServerIP"]; ok {
			ip = strings.TrimSpace(ip)
			if ip != "" {
				collected = append(collected, ip)
			}
		}
	}

	collected = uniqueNonEmpty(collected)

	if len(collected) == 0 {
		collected = dm.autodetectDNSServerIPs()
	}

	if len(collected) > 0 {
		dm.dnsServerIPs = collected
		dm.dnsServerIP = collected[0]
		log.Printf("Using DNS server IPs: %v", dm.dnsServerIPs)
		return
	}

	dm.dnsServerIPs = nil
	dm.dnsServerIP = ""
	log.Printf("WARNING: DNS server IP not configured. NS A records will not be created automatically.")
	log.Printf("IMPORTANT: Configure DNS server IP via ConfigMap 'ingress-manager-dns-config' with key 'dnsServerIP' or 'dnsServerIPs'")
	log.Printf("Example: kubectl create configmap ingress-manager-dns-config --from-literal=dnsServerIP='1.2.3.4' -n %s", dm.namespace)
}

// loadFromSecret loads DNS zones and records from Kubernetes Secret
func (dm *DNSManager) loadFromSecret() error {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	secret, err := dm.clientset.CoreV1().Secrets(dm.namespace).Get(ctx, dm.secretName, metav1.GetOptions{})
	if err != nil {
		// Secret doesn't exist yet, that's okay
		return nil
	}

	dm.mutex.Lock()
	defer dm.mutex.Unlock()

	// Load zones
	if zonesData, ok := secret.Data["zones"]; ok {
		var zones []*models.DNSZone
		if err := json.Unmarshal(zonesData, &zones); err == nil {
			for _, zone := range zones {
				dm.ensureZoneNameServerIPs(zone)
				dm.zones[zone.ID] = zone
			}
		}
	}

	// Load records
	if recordsData, ok := secret.Data["records"]; ok {
		var records []*models.DNSRecord
		if err := json.Unmarshal(recordsData, &records); err == nil {
			for _, record := range records {
				dm.records[record.ID] = record
			}
		}
	}

	return nil
}

// saveToSecret saves DNS zones and records to Kubernetes Secret
// NOTE: This function should be called while holding the mutex lock
func (dm *DNSManager) saveToSecret() error {
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	// Mutex is already locked by the caller (CreateZone, UpdateZone, etc.)
	// So we don't need to lock it again here

	// Prepare zones data
	zonesList := make([]*models.DNSZone, 0, len(dm.zones))
	for _, zone := range dm.zones {
		dm.ensureZoneNameServerIPs(zone)
		zonesList = append(zonesList, zone)
	}
	zonesData, err := json.Marshal(zonesList)
	if err != nil {
		return fmt.Errorf("failed to marshal zones: %v", err)
	}

	// Prepare records data
	recordsList := make([]*models.DNSRecord, 0, len(dm.records))
	for _, record := range dm.records {
		recordsList = append(recordsList, record)
	}
	recordsData, err := json.Marshal(recordsList)
	if err != nil {
		return fmt.Errorf("failed to marshal records: %v", err)
	}

	secretData := map[string][]byte{
		"zones":   zonesData,
		"records": recordsData,
	}

	// Get or create secret
	log.Printf("Getting Secret: namespace=%s, name=%s", dm.namespace, dm.secretName)
	secret, err := dm.clientset.CoreV1().Secrets(dm.namespace).Get(ctx, dm.secretName, metav1.GetOptions{})
	if err != nil {
		log.Printf("Secret does not exist, creating new one: %v", err)
		// Create new secret
		secret = &corev1.Secret{
			ObjectMeta: metav1.ObjectMeta{
				Name:      dm.secretName,
				Namespace: dm.namespace,
				Labels: map[string]string{
					"app":                "ingress-manager",
					"ingress-manager/dns": "dns-zones",
				},
			},
			Type: corev1.SecretTypeOpaque,
			Data: secretData,
		}
		log.Printf("Creating Secret with %d zones and %d records", len(dm.zones), len(dm.records))
		_, err = dm.clientset.CoreV1().Secrets(dm.namespace).Create(ctx, secret, metav1.CreateOptions{})
		if err != nil {
			log.Printf("Error creating DNS zones secret: %v", err)
			return fmt.Errorf("failed to create secret: %v", err)
		}
		log.Printf("Created DNS zones secret with %d zones and %d records", len(dm.zones), len(dm.records))
	} else {
		log.Printf("Secret exists, updating with %d zones and %d records", len(dm.zones), len(dm.records))
		// Update existing secret
		secret.Data = secretData
		_, err = dm.clientset.CoreV1().Secrets(dm.namespace).Update(ctx, secret, metav1.UpdateOptions{})
		if err != nil {
			log.Printf("Error updating DNS zones secret: %v", err)
			return fmt.Errorf("failed to update secret: %v", err)
		}
		log.Printf("Updated DNS zones secret with %d zones and %d records", len(dm.zones), len(dm.records))
	}

	return nil
}

// generateZoneID generates a unique zone ID
func (dm *DNSManager) generateZoneID() string {
	return fmt.Sprintf("zone-%d", time.Now().UnixNano())
}

// generateRecordID generates a unique record ID
func (dm *DNSManager) generateRecordID() string {
	return fmt.Sprintf("record-%d", time.Now().UnixNano())
}

// CreateZone creates a new DNS zone
func (dm *DNSManager) CreateZone(req models.CreateDNSZoneRequest) (*models.DNSZone, error) {
	dm.mutex.Lock()
	defer dm.mutex.Unlock()

	// Determine desired mode and custom NS (if any)
	mode := dm.normalizeNameServerMode(req.NameServerMode)
	customNameServers := sanitizeCustomNameServers(req.CustomNameServers)
	if mode == models.NameServerModeCustom {
		if len(customNameServers) == 0 {
			return nil, fmt.Errorf("custom name servers are required when mode is set to custom")
		}
	}

	// Check if zone with this name already exists
	for _, zone := range dm.zones {
		if zone.Name == req.Name {
			return nil, fmt.Errorf("zone with name %s already exists", req.Name)
		}
	}

	now := time.Now().Format(time.RFC3339)

	var nameServers []string
	var nameServerIPs []string

	if mode == models.NameServerModeCustom {
		nameServers = append([]string(nil), customNameServers...)
	} else {
		nameServers = []string{
			fmt.Sprintf("ns1.%s", req.Name),
			fmt.Sprintf("ns2.%s", req.Name),
		}
		if len(dm.defaultNameServers) > 0 && dm.defaultNameServers[0] != "ns1.example.com" {
			nameServers = formatDefaultNameServers(dm.defaultNameServers, req.Name)
		}
		nameServerIPs = make([]string, len(nameServers))
		for i := range nameServers {
			nameServerIPs[i] = dm.getDNSServerIPForIndex(i)
		}
	}

	zone := &models.DNSZone{
		ID:                dm.generateZoneID(),
		Name:              req.Name,
		Description:       req.Description,
		NameServers:       nameServers,
		NameServerIPs:     nameServerIPs,
		Enabled:           req.Enabled,
		CreatedAt:         now,
		UpdatedAt:         now,
		Labels:            req.Labels,
		NameServerMode:    mode,
		CustomNameServers: nil,
	}
	if mode == models.NameServerModeCustom {
		zone.CustomNameServers = customNameServers
	}

	dm.zones[zone.ID] = zone

	log.Printf("Saving DNS zone to Secret: zoneID=%s, name=%s", zone.ID, zone.Name)
	if err := dm.saveToSecret(); err != nil {
		// Rollback
		log.Printf("Failed to save zone to Secret, rolling back: %v", err)
		delete(dm.zones, zone.ID)
		return nil, fmt.Errorf("failed to save zone: %v", err)
	}

	// Automatically create A records for NS servers if DNS server IP is configured
	// This is needed for zone-specific NS servers (e.g., ns1.test-devops.xyz)
	if zone.NameServerMode != models.NameServerModeCustom {
		for idx, ns := range zone.NameServers {
			ip := ""
			if len(zone.NameServerIPs) > idx {
				ip = zone.NameServerIPs[idx]
			}
			if ip == "" {
				continue
			}

			if strings.HasSuffix(ns, "."+req.Name) || ns == req.Name {
				nsName := strings.TrimSuffix(ns, "."+req.Name)
				if nsName == "" || nsName == ns {
					continue
				}

				record := &models.DNSRecord{
					ID:        dm.generateRecordID(),
					ZoneID:    zone.ID,
					Type:      "A",
					Name:      nsName,
					Content:   ip,
					TTL:       3600,
					CreatedAt: now,
					UpdatedAt: now,
				}
				dm.records[record.ID] = record
				log.Printf("Created A record for NS server: %s.%s -> %s", nsName, req.Name, ip)
			}
		}

		if len(dm.records) > 0 {
			if err := dm.saveToSecret(); err != nil {
				log.Printf("Warning: Failed to save NS A records: %v", err)
			}
		}
	}

	log.Printf("DNS zone saved successfully: zoneID=%s, name=%s", zone.ID, zone.Name)

	zoneSnapshot := *zone
	zoneSnapshot.NameServers = append([]string(nil), zone.NameServers...)
	go dm.provisionCloudflareNS(&zoneSnapshot)

	return zone, nil
}

// GetAllZones returns all DNS zones
func (dm *DNSManager) GetAllZones() []*models.DNSZone {
	dm.mutex.RLock()
	defer dm.mutex.RUnlock()

	zones := make([]*models.DNSZone, 0, len(dm.zones))
	for _, zone := range dm.zones {
		zones = append(zones, zone)
	}

	return zones
}

// GetZone returns a DNS zone by ID
func (dm *DNSManager) GetZone(id string) *models.DNSZone {
	dm.mutex.RLock()
	defer dm.mutex.RUnlock()

	return dm.zones[id]
}

// UpdateZone updates a DNS zone
func (dm *DNSManager) UpdateZone(id string, req models.UpdateDNSZoneRequest) (*models.DNSZone, error) {
	dm.mutex.Lock()
	defer dm.mutex.Unlock()

	zone, exists := dm.zones[id]
	if !exists {
		return nil, fmt.Errorf("zone not found")
	}

	if req.Name != nil {
		// Check if new name conflicts with existing zone
		for _, z := range dm.zones {
			if z.ID != id && z.Name == *req.Name {
				return nil, fmt.Errorf("zone with name %s already exists", *req.Name)
			}
		}
		zone.Name = *req.Name
	}
	if req.Description != nil {
		zone.Description = *req.Description
	}
	// NameServers cannot be updated - they are managed by the system
	// If user wants to change NS servers, they should update the default NS servers in ConfigMap
	if req.Enabled != nil {
		zone.Enabled = *req.Enabled
	}
	if req.Labels != nil {
		zone.Labels = req.Labels
	}
	zone.UpdatedAt = time.Now().Format(time.RFC3339)

	dm.ensureZoneNameServerIPs(zone)

	if err := dm.saveToSecret(); err != nil {
		return nil, fmt.Errorf("failed to save zone: %v", err)
	}

	return zone, nil
}

// DeleteZone deletes a DNS zone and all its records
func (dm *DNSManager) DeleteZone(id string) error {
	dm.mutex.Lock()
	defer dm.mutex.Unlock()

	zone, exists := dm.zones[id]
	if !exists {
		return fmt.Errorf("zone not found")
	}

	nameServersCopy := append([]string(nil), zone.NameServers...)

	// Delete all records for this zone
	for recordID, record := range dm.records {
		if record.ZoneID == id {
			delete(dm.records, recordID)
		}
	}

	delete(dm.zones, id)

	if err := dm.saveToSecret(); err != nil {
		return fmt.Errorf("failed to save zone: %v", err)
	}

	go dm.cleanupCloudflareNS(nameServersCopy)

	return nil
}

// CreateRecord creates a new DNS record
func (dm *DNSManager) CreateRecord(req models.CreateDNSZoneRecordRequest) (*models.DNSRecord, error) {
	dm.mutex.Lock()
	defer dm.mutex.Unlock()

	// Verify zone exists
	zone, exists := dm.zones[req.ZoneID]
	if !exists {
		return nil, fmt.Errorf("zone not found")
	}
	if !zone.Enabled {
		return nil, fmt.Errorf("zone is disabled")
	}

	// Set default TTL if not provided
	ttl := req.TTL
	if ttl == 0 {
		ttl = 3600 // Default TTL: 1 hour
	}

	now := time.Now().Format(time.RFC3339)
	record := &models.DNSRecord{
		ID:        dm.generateRecordID(),
		ZoneID:    req.ZoneID,
		Type:      req.Type,
		Name:      req.Name,
		Content:   req.Content,
		TTL:       ttl,
		Priority:  req.Priority,
		CreatedAt: now,
		UpdatedAt: now,
		Ingress:   req.Ingress,
	}

	dm.records[record.ID] = record

	if err := dm.saveToSecret(); err != nil {
		// Rollback
		delete(dm.records, record.ID)
		return nil, fmt.Errorf("failed to save record: %v", err)
	}

	return record, nil
}

// GetRecordsByZone returns all DNS records for a zone
func (dm *DNSManager) GetRecordsByZone(zoneID string) []*models.DNSRecord {
	dm.mutex.RLock()
	defer dm.mutex.RUnlock()

	records := make([]*models.DNSRecord, 0)
	for _, record := range dm.records {
		if record.ZoneID == zoneID {
			records = append(records, record)
		}
	}

	return records
}

// GetRecord returns a DNS record by ID
func (dm *DNSManager) GetRecord(id string) *models.DNSRecord {
	dm.mutex.RLock()
	defer dm.mutex.RUnlock()

	return dm.records[id]
}

// UpdateRecord updates a DNS record
func (dm *DNSManager) UpdateRecord(id string, req models.UpdateDNSZoneRecordRequest) (*models.DNSRecord, error) {
	dm.mutex.Lock()
	defer dm.mutex.Unlock()

	record, exists := dm.records[id]
	if !exists {
		return nil, fmt.Errorf("record not found")
	}

	if req.Type != nil {
		record.Type = *req.Type
	}
	if req.Name != nil {
		record.Name = *req.Name
	}
	if req.Content != nil {
		record.Content = *req.Content
	}
	if req.TTL != nil {
		record.TTL = *req.TTL
	}
	if req.Priority != nil {
		record.Priority = *req.Priority
	}
	if req.ClearIngress != nil && *req.ClearIngress {
		record.Ingress = nil
	} else if req.Ingress != nil {
		record.Ingress = req.Ingress
	}
	record.UpdatedAt = time.Now().Format(time.RFC3339)

	if err := dm.saveToSecret(); err != nil {
		return nil, fmt.Errorf("failed to save record: %v", err)
	}

	return record, nil
}

// DeleteRecord deletes a DNS record
func (dm *DNSManager) DeleteRecord(id string) error {
	dm.mutex.Lock()
	defer dm.mutex.Unlock()

	if _, exists := dm.records[id]; !exists {
		return fmt.Errorf("record not found")
	}

	delete(dm.records, id)

	if err := dm.saveToSecret(); err != nil {
		return fmt.Errorf("failed to save record: %v", err)
	}

	return nil
}

func (dm *DNSManager) autodetectDNSServerIPs() []string {
	ips := make([]string, 0)

	ips = append(ips, dm.detectIngressLoadBalancerIPs(dm.namespace)...)
	ips = append(ips, dm.detectServiceLoadBalancerIPs(dm.namespace)...)

	// Fallback to cluster-wide search if namespace-specific lookup failed
	if len(ips) == 0 {
		ips = append(ips, dm.detectIngressLoadBalancerIPs("")...)
		ips = append(ips, dm.detectServiceLoadBalancerIPs("")...)
	}

	ips = uniqueNonEmpty(ips)

	if len(ips) > 0 {
		log.Printf("Auto-detected DNS server IPs: %v", ips)
	}

	return ips
}

func (dm *DNSManager) detectIngressLoadBalancerIPs(namespace string) []string {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	var (
		ingresses *networkingv1.IngressList
		err      error
	)

	if namespace == "" {
		ingresses, err = dm.clientset.NetworkingV1().Ingresses("").List(ctx, metav1.ListOptions{})
	} else {
		ingresses, err = dm.clientset.NetworkingV1().Ingresses(namespace).List(ctx, metav1.ListOptions{})
	}
	if err != nil {
		return nil
	}

	results := make([]string, 0)
	for _, ing := range ingresses.Items {
		for _, lb := range ing.Status.LoadBalancer.Ingress {
			if lb.IP != "" {
				results = append(results, lb.IP)
			}
			if lb.Hostname != "" {
				if resolved := resolveHostname(lb.Hostname); resolved != "" {
					results = append(results, resolved)
				}
			}
		}
	}

	return results
}

func (dm *DNSManager) detectServiceLoadBalancerIPs(namespace string) []string {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	var (
		services *corev1.ServiceList
		err      error
	)

	if namespace == "" {
		services, err = dm.clientset.CoreV1().Services("").List(ctx, metav1.ListOptions{})
	} else {
		services, err = dm.clientset.CoreV1().Services(namespace).List(ctx, metav1.ListOptions{})
	}
	if err != nil {
		return nil
	}

	results := make([]string, 0)
	for _, svc := range services.Items {
		if svc.Spec.Type != corev1.ServiceTypeLoadBalancer {
			continue
		}
		for _, lb := range svc.Status.LoadBalancer.Ingress {
			if lb.IP != "" {
				results = append(results, lb.IP)
			}
			if lb.Hostname != "" {
				if resolved := resolveHostname(lb.Hostname); resolved != "" {
					results = append(results, resolved)
				}
			}
		}
	}

	return results
}

func resolveHostname(host string) string {
	ips, err := net.LookupIP(host)
	if err != nil {
		return ""
	}

	for _, ip := range ips {
		if ipv4 := ip.To4(); ipv4 != nil {
			return ipv4.String()
		}
	}

	if len(ips) > 0 {
		return ips[0].String()
	}

	return ""
}

func parseCSV(value string) []string {
	parts := strings.Split(value, ",")
	result := make([]string, 0, len(parts))
	for _, part := range parts {
		trimmed := strings.TrimSpace(part)
		if trimmed != "" {
			result = append(result, trimmed)
		}
	}
	return result
}

func uniqueNonEmpty(values []string) []string {
	seen := make(map[string]struct{})
	unique := make([]string, 0, len(values))
	for _, v := range values {
		v = strings.TrimSpace(v)
		if v == "" {
			continue
		}
		if _, exists := seen[v]; exists {
			continue
		}
		seen[v] = struct{}{}
		unique = append(unique, v)
	}
	return unique
}

func (dm *DNSManager) getDNSServerIPForIndex(index int) string {
	if len(dm.dnsServerIPs) > index {
		return dm.dnsServerIPs[index]
	}
	if len(dm.dnsServerIPs) > 0 {
		return dm.dnsServerIPs[0]
	}
	return dm.dnsServerIP
}

func formatDefaultNameServers(defaults []string, zone string) []string {
	slug := sanitizeZoneSlug(zone)
	ns := make([]string, 0, len(defaults))
	for _, server := range defaults {
		trimmed := strings.TrimSpace(server)
		if trimmed == "" {
			continue
		}

		formatted := trimmed
		if strings.Contains(trimmed, "%s") {
			formatted = fmt.Sprintf(trimmed, slug)
		} else if strings.Contains(trimmed, "{{zone}}") {
			formatted = strings.ReplaceAll(trimmed, "{{zone}}", slug)
		}

		ns = append(ns, strings.ToLower(formatted))
	}

	if len(ns) == 0 {
		return defaults
	}
	return ns
}

func sanitizeZoneSlug(zone string) string {
	slug := strings.ToLower(strings.TrimSpace(zone))
	if slug == "" {
		return "zone"
	}

	parts := strings.Split(slug, ".")
	if len(parts) > 0 {
		slug = parts[0]
	}

	var builder strings.Builder
	for _, r := range slug {
		switch {
		case r >= 'a' && r <= 'z':
			builder.WriteRune(r)
		case r >= '0' && r <= '9':
			builder.WriteRune(r)
		case r == '-':
			builder.WriteRune(r)
		default:
			builder.WriteRune('-')
		}
	}

	res := strings.Trim(builder.String(), "-")
	if res == "" {
		return "zone"
	}
	return res
}

func sanitizeCustomNameServers(servers []string) []string {
	unique := make([]string, 0, len(servers))
	for _, server := range servers {
		trimmed := strings.TrimSpace(server)
		if trimmed == "" {
			continue
		}
		unique = append(unique, trimmed)
	}
	return unique
}

func (dm *DNSManager) initCloudflareIntegration() {
	enabled := strings.EqualFold(os.Getenv("DNS_CLOUDFLARE_ENABLED"), "true")
	if !enabled {
		return
	}

	token := strings.TrimSpace(os.Getenv("CLOUDFLARE_API_TOKEN"))
	if token == "" {
		log.Printf("Cloudflare integration enabled but CLOUDFLARE_API_TOKEN is not set")
		return
	}

	svc, err := services.NewCloudflareService(token)
	if err != nil {
		log.Printf("Failed to initialise Cloudflare service: %v", err)
		return
	}

	zoneName := strings.TrimSpace(os.Getenv("DNS_CLOUDFLARE_ZONE"))
	if zoneName == "" {
		zoneName = strings.TrimSpace(os.Getenv("DNS_CLOUDFLARE_ROOT_DOMAIN"))
	}
	if zoneName == "" {
		log.Printf("Cloudflare integration enabled but DNS_CLOUDFLARE_ZONE is not set")
		return
	}

	zone, err := svc.GetZoneByDomain(zoneName)
	if err != nil {
		log.Printf("Failed to resolve Cloudflare zone %s: %v", zoneName, err)
		return
	}

	nsDomain := strings.TrimSpace(os.Getenv("DNS_CLOUDFLARE_NAMESERVER_DOMAIN"))
	if nsDomain == "" {
		nsDomain = zone.Name
	}

	nsPrefix := strings.TrimSpace(os.Getenv("DNS_CLOUDFLARE_NAMESERVER_PREFIX"))
	if nsPrefix == "" {
		nsPrefix = "ns"
	}

	proxied := strings.EqualFold(os.Getenv("DNS_CLOUDFLARE_PROXY_RECORDS"), "true")

	dm.cloudflare = &cloudflareIntegration{
		enabled:  true,
		zoneID:   zone.ID,
		nsDomain: nsDomain,
		nsPrefix: nsPrefix,
		proxied:  proxied,
		service:  svc,
	}

	log.Printf("Cloudflare integration enabled for zone %s with NS domain %s", zone.Name, nsDomain)
}

func (dm *DNSManager) provisionCloudflareNS(zone *models.DNSZone) {
	if zone == nil || dm.cloudflare == nil || !dm.cloudflare.enabled {
		return
	}

	if zone.NameServerMode == models.NameServerModeCustom {
		return
	}

	for idx, ns := range zone.NameServers {
		ip := ""
		if len(zone.NameServerIPs) > idx {
			ip = zone.NameServerIPs[idx]
		}
		if ip == "" {
			ip = dm.getDNSServerIPForIndex(idx)
		}
		if ip == "" {
			continue
		}

		if err := dm.cloudflare.upsertRecord(ns, ip); err != nil {
			log.Printf("Failed to upsert Cloudflare record for %s with IP %s: %v", ns, ip, err)
		}
	}
}

func (dm *DNSManager) cleanupCloudflareNS(nameServers []string) {
	if dm.cloudflare == nil || !dm.cloudflare.enabled {
		return
	}

	for _, ns := range nameServers {
		if err := dm.cloudflare.deleteRecord(ns); err != nil {
			log.Printf("Failed to delete Cloudflare record for %s: %v", ns, err)
		}
	}
}

func (ci *cloudflareIntegration) upsertRecord(fqdn, content string) error {
	if ci == nil || !ci.enabled {
		return nil
	}

	recordType := "A"
	if strings.Contains(content, ":") {
		recordType = "AAAA"
	}

	proxied := ci.proxied

	existing, err := ci.service.GetDNSRecordByName(ci.zoneID, fqdn)
	if err == nil && existing != nil {
		_, updateErr := ci.service.UpdateDNSRecord(ci.zoneID, existing.ID, models.UpdateDNSRecordRequest{
			Content: content,
			TTL:     300,
			Proxied: &proxied,
		})
		return updateErr
	}

	_, createErr := ci.service.CreateDNSRecord(ci.zoneID, models.CreateDNSRecordRequest{
		Type:    recordType,
		Name:    fqdn,
		Content: content,
		TTL:     300,
		Proxied: proxied,
		ZoneID:  ci.zoneID,
	})
	return createErr
}

func (ci *cloudflareIntegration) deleteRecord(fqdn string) error {
	if ci == nil || !ci.enabled {
		return nil
	}

	existing, err := ci.service.GetDNSRecordByName(ci.zoneID, fqdn)
	if err != nil || existing == nil {
		return nil
	}

	return ci.service.DeleteDNSRecord(ci.zoneID, existing.ID)
}

func (dm *DNSManager) ensureZoneNameServerIPs(zone *models.DNSZone) {
	if zone == nil {
		return
	}

	if zone.NameServerMode == models.NameServerModeCustom {
		zone.NameServerIPs = nil
		return
	}

	if len(zone.NameServerIPs) < len(zone.NameServers) {
		ips := make([]string, len(zone.NameServers))
		for i := range zone.NameServers {
			ips[i] = dm.getDNSServerIPForIndex(i)
		}
		zone.NameServerIPs = ips
	}
}

func (dm *DNSManager) normalizeNameServerMode(mode string) string {
	switch strings.ToLower(strings.TrimSpace(mode)) {
	case models.NameServerModeCustom:
		return models.NameServerModeCustom
	case models.NameServerModeShared:
		if len(dm.defaultNameServers) > 0 && !isPlaceholderNameServers(dm.defaultNameServers) {
			return models.NameServerModeShared
		}
		return models.NameServerModeDedicated
	case models.NameServerModeDedicated:
		return models.NameServerModeDedicated
	}

	if len(dm.defaultNameServers) > 0 && !isPlaceholderNameServers(dm.defaultNameServers) {
		return models.NameServerModeShared
	}
	return models.NameServerModeDedicated
}

func isPlaceholderNameServers(servers []string) bool {
	for _, server := range servers {
		if strings.Contains(server, "%s") || strings.Contains(server, "{{zone}}") {
			return true
		}
	}
	return false
}



