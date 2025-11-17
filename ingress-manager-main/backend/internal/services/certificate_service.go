package services

import (
	"context"
	"crypto/x509"
	"encoding/pem"
	"fmt"
	"log"
	"time"

	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/apimachinery/pkg/apis/meta/v1/unstructured"
	"k8s.io/client-go/kubernetes"
	
	"ingress-manager-backend/internal/models"
)

type CertificateService struct {
	clientset *kubernetes.Clientset
}

func NewCertificateService(clientset *kubernetes.Clientset) *CertificateService {
	return &CertificateService{
		clientset: clientset,
	}
}

// ParseCertificate parses a Certificate resource from unstructured data
func (s *CertificateService) ParseCertificate(item *unstructured.Unstructured, clientset *kubernetes.Clientset) models.CertificateResource {
	metadata := item.Object["metadata"].(map[string]interface{})
	spec := item.Object["spec"].(map[string]interface{})
	
	// Status may be nil for newly created certificates
	var status map[string]interface{}
	if statusVal, ok := item.Object["status"]; ok && statusVal != nil {
		if statusMap, ok := statusVal.(map[string]interface{}); ok {
			status = statusMap
		}
	}

	name := ""
	if n, ok := metadata["name"].(string); ok {
		name = n
	}

	namespace := ""
	if ns, ok := metadata["namespace"].(string); ok {
		namespace = ns
	}

	secretName := ""
	if sn, ok := spec["secretName"].(string); ok {
		secretName = sn
	}

	var dnsNames []string
	if dnsList, ok := spec["dnsNames"].([]interface{}); ok {
		for _, dns := range dnsList {
			if dnsStr, ok := dns.(string); ok {
				dnsNames = append(dnsNames, dnsStr)
			}
		}
	}

	issuerRef := models.CertificateIssuerRef{}
	if ir, ok := spec["issuerRef"].(map[string]interface{}); ok {
		if n, ok := ir["name"].(string); ok {
			issuerRef.Name = n
		}
		if k, ok := ir["kind"].(string); ok {
			issuerRef.Kind = k
		}
		if g, ok := ir["group"].(string); ok {
			issuerRef.Group = g
		}
	}

	issuer := issuerRef.Name
	if issuerRef.Kind != "" {
		issuer = fmt.Sprintf("%s/%s", issuerRef.Kind, issuerRef.Name)
	}

	statusStr := "Unknown"
	if status != nil {
		if conditions, ok := status["conditions"].([]interface{}); ok {
			for _, cond := range conditions {
				condMap := cond.(map[string]interface{})
				if t, ok := condMap["type"].(string); ok && t == "Ready" {
					if statusVal, ok := condMap["status"].(string); ok {
						if statusVal == "True" {
							statusStr = "Ready"
						} else {
							statusStr = "Pending"
						}
					}
					break
				}
			}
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

	// Try to get certificate expiration info from the Secret
	notBefore := ""
	notAfter := ""
	daysUntilExpiry := 0
	
	if secretName != "" && namespace != "" && clientset != nil {
		secret, err := clientset.CoreV1().Secrets(namespace).Get(context.TODO(), secretName, metav1.GetOptions{})
		if err != nil {
			log.Printf("Warning: Could not get secret %s/%s for certificate %s/%s: %v", namespace, secretName, namespace, name, err)
		} else if secret != nil {
			// Try to parse the certificate from tls.crt (cert-manager stores the certificate here)
			if certData, ok := secret.Data["tls.crt"]; ok && len(certData) > 0 {
				notBefore, notAfter, daysUntilExpiry = s.ParseCertificateDates(certData)
				if notAfter == "" {
					log.Printf("Warning: Could not parse certificate from secret %s/%s", namespace, secretName)
				}
			} else {
				log.Printf("Warning: Secret %s/%s does not contain tls.crt key or it is empty", namespace, secretName)
			}
		}
	} else {
		log.Printf("Warning: Certificate %s/%s does not have secretName configured", namespace, name)
	}

	return models.CertificateResource{
		Name:           name,
		Namespace:      namespace,
		Issuer:         issuer,
		IssuerRef:      issuerRef,
		SecretName:     secretName,
		DNSNames:       dnsNames,
		Status:         statusStr,
		Annotations:    annotations,
		Labels:         labels,
		CreatedAt:      createdAt,
		NotBefore:      notBefore,
		NotAfter:       notAfter,
		DaysUntilExpiry: daysUntilExpiry,
	}
}

// ParseCertificateDates parses certificate dates from PEM data
func (s *CertificateService) ParseCertificateDates(certData []byte) (notBefore string, notAfter string, daysUntilExpiry int) {
	// Handle certificate chain - cert-manager stores the full chain in tls.crt
	// The first certificate is the leaf certificate we want
	var cert *x509.Certificate
	var err error
	
	// Try to decode all certificates in the chain
	var block *pem.Block
	rest := certData
	
	for {
		block, rest = pem.Decode(rest)
		if block == nil {
			break
		}
		
		// Skip non-certificate blocks
		if block.Type != "CERTIFICATE" {
			continue
		}
		
		parsedCert, parseErr := x509.ParseCertificate(block.Bytes)
		if parseErr != nil {
			continue
		}
		
		// Use the first valid certificate (leaf certificate)
		if cert == nil {
			cert = parsedCert
			err = nil
		}
	}
	
	if cert == nil || err != nil {
		log.Printf("Warning: Could not parse certificate from PEM data")
		return "", "", 0
	}

	notBefore = cert.NotBefore.Format(time.RFC3339)
	notAfter = cert.NotAfter.Format(time.RFC3339)
	
	now := time.Now()
	if cert.NotAfter.After(now) {
		daysUntilExpiry = int(cert.NotAfter.Sub(now).Hours() / 24)
	} else {
		daysUntilExpiry = 0
	}

	return notBefore, notAfter, daysUntilExpiry
}

