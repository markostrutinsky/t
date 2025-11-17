package services

import (
	"context"
	"fmt"
	"log"
	"strings"

	"github.com/cloudflare/cloudflare-go"
	
	"ingress-manager-backend/internal/models"
)

type CloudflareService struct {
	api *cloudflare.API
}

func NewCloudflareService(apiToken string) (*CloudflareService, error) {
	api, err := cloudflare.NewWithAPIToken(apiToken)
	if err != nil {
		return nil, fmt.Errorf("failed to create Cloudflare API client: %v", err)
	}
	
	return &CloudflareService{
		api: api,
	}, nil
}

// ListZones lists all Cloudflare zones
func (s *CloudflareService) ListZones() ([]models.CloudflareZone, error) {
	zones, err := s.api.ListZones(context.Background())
	if err != nil {
		return nil, fmt.Errorf("failed to list zones: %v", err)
	}
	
	result := make([]models.CloudflareZone, 0, len(zones))
	for _, zone := range zones {
		result = append(result, models.CloudflareZone{
			ID:          zone.ID,
			Name:        zone.Name,
			Status:      zone.Status,
			Plan:        zone.Plan.Name,
			NameServers: zone.NameServers,
		})
	}
	
	return result, nil
}

// GetZoneByDomain finds a zone by domain name
func (s *CloudflareService) GetZoneByDomain(domain string) (*models.CloudflareZone, error) {
	zones, err := s.ListZones()
	if err != nil {
		return nil, err
	}
	
	// Try exact match first
	for _, zone := range zones {
		if zone.Name == domain {
			return &zone, nil
		}
	}
	
	// Try to find parent zone (e.g., for subdomain.example.com, find example.com)
	domainParts := strings.Split(domain, ".")
	for i := 1; i < len(domainParts); i++ {
		parentDomain := strings.Join(domainParts[i:], ".")
		for _, zone := range zones {
			if zone.Name == parentDomain {
				return &zone, nil
			}
		}
	}
	
	return nil, fmt.Errorf("zone not found for domain: %s", domain)
}

// ListDNSRecords lists DNS records for a zone
func (s *CloudflareService) ListDNSRecords(zoneID string) ([]models.CloudflareDNSRecord, error) {
	records, _, err := s.api.ListDNSRecords(context.Background(), cloudflare.ZoneIdentifier(zoneID), cloudflare.ListDNSRecordsParams{})
	if err != nil {
		return nil, fmt.Errorf("failed to list DNS records: %v", err)
	}
	
	result := make([]models.CloudflareDNSRecord, 0, len(records))
	for _, record := range records {
		result = append(result, models.CloudflareDNSRecord{
			ID:      record.ID,
			Type:    record.Type,
			Name:    record.Name,
			Content: record.Content,
			TTL:     int(record.TTL),
			Proxied: record.Proxied != nil && *record.Proxied,
			ZoneID:  zoneID,
		})
	}
	
	return result, nil
}

// GetDNSRecordByName finds a DNS record by name in a zone
func (s *CloudflareService) GetDNSRecordByName(zoneID, name string) (*models.CloudflareDNSRecord, error) {
	records, err := s.ListDNSRecords(zoneID)
	if err != nil {
		return nil, err
	}
	
	for _, record := range records {
		if record.Name == name || record.Name == name+"." {
			return &record, nil
		}
	}
	
	return nil, fmt.Errorf("DNS record not found: %s", name)
}

// CreateDNSRecord creates a new DNS record
func (s *CloudflareService) CreateDNSRecord(zoneID string, req models.CreateDNSRecordRequest) (*models.CloudflareDNSRecord, error) {
	ttl := 1 // Auto
	if req.TTL > 0 {
		ttl = req.TTL
	}
	
	record := cloudflare.CreateDNSRecordParams{
		Type:    req.Type,
		Name:    req.Name,
		Content: req.Content,
		TTL:     ttl,
		Proxied: &req.Proxied,
	}
	
	created, err := s.api.CreateDNSRecord(context.Background(), cloudflare.ZoneIdentifier(zoneID), record)
	if err != nil {
		return nil, fmt.Errorf("failed to create DNS record: %v", err)
	}
	
	return &models.CloudflareDNSRecord{
		ID:      created.ID,
		Type:    created.Type,
		Name:    created.Name,
		Content: created.Content,
		TTL:     int(created.TTL),
		Proxied: created.Proxied != nil && *created.Proxied,
		ZoneID:  zoneID,
	}, nil
}

// UpdateDNSRecord updates an existing DNS record
func (s *CloudflareService) UpdateDNSRecord(zoneID, recordID string, req models.UpdateDNSRecordRequest) (*models.CloudflareDNSRecord, error) {
	// Get existing record first
	existing, err := s.api.GetDNSRecord(context.Background(), cloudflare.ZoneIdentifier(zoneID), recordID)
	if err != nil {
		return nil, fmt.Errorf("failed to get DNS record: %v", err)
	}
	
	update := cloudflare.UpdateDNSRecordParams{
		ID:      recordID,
		Type:    existing.Type,
		Name:    existing.Name,
		Content: existing.Content,
		TTL:     existing.TTL,
		Proxied: existing.Proxied,
	}
	
	if req.Type != "" {
		update.Type = req.Type
	}
	if req.Name != "" {
		update.Name = req.Name
	}
	if req.Content != "" {
		update.Content = req.Content
	}
	if req.TTL > 0 {
		update.TTL = req.TTL
	}
	if req.Proxied != nil {
		update.Proxied = req.Proxied
	}
	
	updated, err := s.api.UpdateDNSRecord(context.Background(), cloudflare.ZoneIdentifier(zoneID), update)
	if err != nil {
		return nil, fmt.Errorf("failed to update DNS record: %v", err)
	}
	
	return &models.CloudflareDNSRecord{
		ID:      updated.ID,
		Type:    updated.Type,
		Name:    updated.Name,
		Content: updated.Content,
		TTL:     int(updated.TTL),
		Proxied: updated.Proxied != nil && *updated.Proxied,
		ZoneID:  zoneID,
	}, nil
}

// DeleteDNSRecord deletes a DNS record
func (s *CloudflareService) DeleteDNSRecord(zoneID, recordID string) error {
	err := s.api.DeleteDNSRecord(context.Background(), cloudflare.ZoneIdentifier(zoneID), recordID)
	if err != nil {
		return fmt.Errorf("failed to delete DNS record: %v", err)
	}
	
	return nil
}

// CreateOrUpdateDNSRecord creates or updates a DNS record for a domain
func (s *CloudflareService) CreateOrUpdateDNSRecord(domain string, content string, proxied bool, config *models.CloudflareConfig) error {
	var zoneID string
	
	if config.ZoneID != "" {
		zoneID = config.ZoneID
	} else {
		// Auto-detect zone
		zone, err := s.GetZoneByDomain(domain)
		if err != nil {
			return fmt.Errorf("failed to find zone for domain %s: %v", domain, err)
		}
		zoneID = zone.ID
	}
	
	// Try to find existing record
	existing, err := s.GetDNSRecordByName(zoneID, domain)
	if err == nil {
		// Update existing record
		log.Printf("Updating existing DNS record for %s", domain)
		_, err = s.UpdateDNSRecord(zoneID, existing.ID, models.UpdateDNSRecordRequest{
			Content: content,
			Proxied: &proxied,
		})
		return err
	}
	
	// Create new record
	log.Printf("Creating new DNS record for %s", domain)
	recordType := "A"
	if strings.Contains(content, ":") {
		recordType = "AAAA" // IPv6
	}
	
	_, err = s.CreateDNSRecord(zoneID, models.CreateDNSRecordRequest{
		Type:    recordType,
		Name:    domain,
		Content: content,
		TTL:     1, // Auto
		Proxied: proxied,
		ZoneID:  zoneID,
	})
	
	return err
}

