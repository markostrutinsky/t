package dnsserver

import (
	"context"
	"encoding/json"
	"fmt"
	"log"
	"net"
	"strings"
	"sync"
	"time"

	"github.com/miekg/dns"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/client-go/kubernetes"

	"ingress-manager-dns/internal/types"
)

const (
	defaultTTL       = 300
	soaRefresh       = 3600
	soaRetry         = 600
	soaExpire        = 86400
	soaMinimum       = 300
	defaultMboxLocal = "hostmaster"
)

// Server serves DNS responses based on zones stored in Kubernetes secrets.
type Server struct {
	clientset  *kubernetes.Clientset
	namespace  string
	secretName string
	refresh    time.Duration

	mutex   sync.RWMutex
	zones   map[string]*types.DNSZone
	records map[string][]types.DNSRecord
}

// New creates a new DNS authoritative server.
func New(clientset *kubernetes.Clientset, namespace, secretName string, refresh time.Duration) *Server {
	return &Server{
		clientset:  clientset,
		namespace:  namespace,
		secretName: secretName,
		refresh:    refresh,
		zones:      make(map[string]*types.DNSZone),
		records:    make(map[string][]types.DNSRecord),
	}
}

// Start begins background refresh of zone data.
func (s *Server) Start(ctx context.Context) {
	s.refreshZones(ctx)

	ticker := time.NewTicker(s.refresh)
	go func() {
		for {
			select {
			case <-ctx.Done():
				ticker.Stop()
				return
			case <-ticker.C:
				s.refreshZones(ctx)
			}
		}
	}()
}

type zoneSnapshot struct {
	zones   map[string]*types.DNSZone
	records map[string][]types.DNSRecord
}

func (s *Server) refreshZones(ctx context.Context) {
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()

	secret, err := s.clientset.CoreV1().Secrets(s.namespace).Get(ctx, s.secretName, metav1.GetOptions{})
	if err != nil {
		log.Printf("dnsserver: failed to load secret %s/%s: %v", s.namespace, s.secretName, err)
		return
	}

	snap := zoneSnapshot{
		zones:   make(map[string]*types.DNSZone),
		records: make(map[string][]types.DNSRecord),
	}

	if zonesRaw, ok := secret.Data["zones"]; ok {
		var zones []*types.DNSZone
		if err := json.Unmarshal(zonesRaw, &zones); err != nil {
			log.Printf("dnsserver: failed to unmarshal zones: %v", err)
		} else {
			for _, zone := range zones {
				if zone == nil || zone.Name == "" {
					continue
				}
				snap.zones[strings.ToLower(zone.Name)] = zone
			}
		}
	}

	if recordsRaw, ok := secret.Data["records"]; ok {
		var records []*types.DNSRecord
		if err := json.Unmarshal(recordsRaw, &records); err != nil {
			log.Printf("dnsserver: failed to unmarshal records: %v", err)
		} else {
			for _, rec := range records {
				if rec == nil || rec.ZoneID == "" {
					continue
				}
				zone := s.findZoneByID(snap.zones, rec.ZoneID)
				if zone == nil {
					continue
				}
				zoneKey := strings.ToLower(zone.Name)
				snap.records[zoneKey] = append(snap.records[zoneKey], *rec)
			}
		}
	}

	s.mutex.Lock()
	s.zones = snap.zones
	s.records = snap.records
	s.mutex.Unlock()
}

func (s *Server) findZoneByID(zoneMap map[string]*types.DNSZone, id string) *types.DNSZone {
	for _, zone := range zoneMap {
		if zone.ID == id {
			return zone
		}
	}
	return nil
}

// ServeDNS implements dns.Handler.
func (s *Server) ServeDNS(w dns.ResponseWriter, r *dns.Msg) {
	msg := new(dns.Msg)
	msg.SetReply(r)
	msg.Authoritative = true
	msg.RecursionAvailable = false

	if len(r.Question) == 0 {
		msg.Rcode = dns.RcodeFormatError
		_ = w.WriteMsg(msg)
		return
	}

	q := r.Question[0]
	zone, records := s.lookupZone(q.Name)
	if zone == nil {
		msg.Rcode = dns.RcodeNameError
		_ = w.WriteMsg(msg)
		return
	}

	answers := s.buildAnswers(zone, records, q)
	if len(answers) == 0 {
		msg.Rcode = dns.RcodeNameError
		msg.Ns = append(msg.Ns, s.buildSOA(zone))
		_ = w.WriteMsg(msg)
		return
	}

	msg.Answer = answers
	_ = w.WriteMsg(msg)
}

func (s *Server) lookupZone(qName string) (*types.DNSZone, []types.DNSRecord) {
	s.mutex.RLock()
	defer s.mutex.RUnlock()

	question := strings.TrimSuffix(strings.ToLower(qName), ".")

	var bestZone *types.DNSZone
	var bestRecords []types.DNSRecord
	bestLen := -1

	for zoneName, zone := range s.zones {
		if !strings.HasSuffix(question, zoneName) {
			continue
		}
		if len(zoneName) > bestLen {
			bestZone = zone
			bestRecords = s.records[zoneName]
			bestLen = len(zoneName)
		}
	}

	return bestZone, bestRecords
}

func (s *Server) buildAnswers(zone *types.DNSZone, records []types.DNSRecord, q dns.Question) []dns.RR {
	zoneFQDN := ensureDot(strings.ToLower(zone.Name))
	qName := strings.ToLower(q.Name)

	switch q.Qtype {
	case dns.TypeSOA:
		return []dns.RR{s.buildSOA(zone)}
	case dns.TypeNS:
		if qName == zoneFQDN {
			return s.buildNSRecords(zone)
		}
	}

	answers := make([]dns.RR, 0)
	if q.Qtype == dns.TypeANY {
		answers = append(answers, s.buildSOA(zone))
		answers = append(answers, s.buildNSRecords(zone)...)
	}

	for _, record := range records {
		fqdn := ensureDot(strings.ToLower(buildRecordFQDN(record.Name, zone.Name)))
		if fqdn != qName {
			continue
		}

		rrs := s.recordToRRs(zone, record, q.Qtype)
		answers = append(answers, rrs...)
	}

	if q.Qtype == dns.TypeANY && len(answers) == 0 {
		answers = append(answers, s.buildNSRecords(zone)...)
	}

	return answers
}

func (s *Server) buildNSRecords(zone *types.DNSZone) []dns.RR {
	records := make([]dns.RR, 0, len(zone.NameServers))
	zoneFQDN := ensureDot(zone.Name)
	for _, ns := range zone.NameServers {
		nsHost := ensureDot(ns)
		records = append(records, &dns.NS{
			Hdr: dns.RR_Header{
				Name:   strings.ToLower(zoneFQDN),
				Rrtype: dns.TypeNS,
				Class:  dns.ClassINET,
				Ttl:    defaultTTL,
			},
			Ns: nsHost,
		})
	}
	return records
}

func (s *Server) buildSOA(zone *types.DNSZone) dns.RR {
	primary := ""
	if len(zone.NameServers) > 0 {
		primary = ensureDot(zone.NameServers[0])
	} else {
		primary = ensureDot(fmt.Sprintf("ns1.%s", zone.Name))
	}

	serial := uint32(time.Now().Unix())
	if ts, err := time.Parse(time.RFC3339, zone.UpdatedAt); err == nil {
		serial = uint32(ts.Unix())
	}

	return &dns.SOA{
		Hdr: dns.RR_Header{
			Name:   ensureDot(strings.ToLower(zone.Name)),
			Rrtype: dns.TypeSOA,
			Class:  dns.ClassINET,
			Ttl:    defaultTTL,
		},
		Ns:      primary,
		Mbox:    ensureDot(fmt.Sprintf("%s.%s", defaultMboxLocal, zone.Name)),
		Serial:  serial,
		Refresh: soaRefresh,
		Retry:   soaRetry,
		Expire:  soaExpire,
		Minttl:  soaMinimum,
	}
}

func (s *Server) recordToRRs(zone *types.DNSZone, record types.DNSRecord, qtype uint16) []dns.RR {
	recordType := dns.StringToType[strings.ToUpper(record.Type)]
	if qtype != dns.TypeANY && recordType != qtype {
		return nil
	}

	ttl := uint32(record.TTL)
	if ttl == 0 {
		ttl = defaultTTL
	}

	name := ensureDot(strings.ToLower(buildRecordFQDN(record.Name, zone.Name)))
	content := strings.TrimSpace(record.Content)

	switch recordType {
	case dns.TypeA:
		ip := net.ParseIP(content).To4()
		if ip == nil {
			return nil
		}
		return []dns.RR{&dns.A{Hdr: buildRRHeader(name, dns.TypeA, ttl), A: ip}}
	case dns.TypeAAAA:
		ip := net.ParseIP(content).To16()
		if ip == nil {
			return nil
		}
		return []dns.RR{&dns.AAAA{Hdr: buildRRHeader(name, dns.TypeAAAA, ttl), AAAA: ip}}
	case dns.TypeCNAME:
		target := ensureDot(strings.ToLower(content))
		return []dns.RR{&dns.CNAME{Hdr: buildRRHeader(name, dns.TypeCNAME, ttl), Target: target}}
	case dns.TypeTXT:
		return []dns.RR{&dns.TXT{Hdr: buildRRHeader(name, dns.TypeTXT, ttl), Txt: []string{content}}}
	case dns.TypeMX:
		return []dns.RR{&dns.MX{Hdr: buildRRHeader(name, dns.TypeMX, ttl), Preference: uint16(record.Priority), Mx: ensureDot(content)}}
	case dns.TypeNS:
		target := ensureDot(content)
		return []dns.RR{&dns.NS{Hdr: buildRRHeader(name, dns.TypeNS, ttl), Ns: target}}
	case dns.TypeSRV:
		priority, weight, port, target := parseSRVContent(record)
		return []dns.RR{&dns.SRV{Hdr: buildRRHeader(name, dns.TypeSRV, ttl), Priority: priority, Weight: weight, Port: port, Target: ensureDot(target)}}
	case dns.TypePTR:
		target := ensureDot(content)
		return []dns.RR{&dns.PTR{Hdr: buildRRHeader(name, dns.TypePTR, ttl), Ptr: target}}
	}

	return nil
}

func buildRRHeader(name string, t uint16, ttl uint32) dns.RR_Header {
	return dns.RR_Header{Name: name, Rrtype: t, Class: dns.ClassINET, Ttl: ttl}
}

func parseSRVContent(record types.DNSRecord) (uint16, uint16, uint16, string) {
	parts := strings.Fields(record.Content)
	if len(parts) < 4 {
		return uint16(record.Priority), 0, 0, record.Content
	}

	var priority, weight, port uint16
	fmt.Sscanf(parts[0], "%d", &priority)
	fmt.Sscanf(parts[1], "%d", &weight)
	fmt.Sscanf(parts[2], "%d", &port)
	return priority, weight, port, parts[3]
}

func ensureDot(value string) string {
	value = strings.TrimSpace(value)
	if value == "" {
		return value
	}
	if !strings.HasSuffix(value, ".") {
		value += "."
	}
	return value
}

func buildRecordFQDN(name, zone string) string {
	name = strings.TrimSpace(name)
	if name == "" || name == "@" {
		return zone
	}
	if strings.HasSuffix(name, zone) {
		return name
	}
	return fmt.Sprintf("%s.%s", name, zone)
}

