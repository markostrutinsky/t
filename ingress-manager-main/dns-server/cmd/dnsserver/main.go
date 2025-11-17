package main

import (
	"context"
	"log"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/miekg/dns"
	"k8s.io/client-go/kubernetes"
	"k8s.io/client-go/rest"
	"k8s.io/client-go/tools/clientcmd"

	"ingress-manager-dns/internal/dnsserver"
)

func main() {
	namespace := getEnv("NAMESPACE", "ingress-manager")
	secretName := getEnv("SECRET_NAME", "ingress-manager-dns")
	refreshInterval := parseDuration(getEnv("DNS_REFRESH_INTERVAL", "30s"))
	port := getEnv("DNS_PORT", "53")

	config, err := getKubernetesConfig()
	if err != nil {
		log.Fatalf("failed to get kubernetes config: %v", err)
	}

	clientset, err := kubernetes.NewForConfig(config)
	if err != nil {
		log.Fatalf("failed to create kubernetes client: %v", err)
	}

	server := dnsserver.New(clientset, namespace, secretName, refreshInterval)

	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	server.Start(ctx)

	udpServer := &dns.Server{Addr: ":" + port, Net: "udp", Handler: server}
	tcpServer := &dns.Server{Addr: ":" + port, Net: "tcp", Handler: server}

	go func() {
		if err := udpServer.ListenAndServe(); err != nil {
			log.Fatalf("udp server failed: %v", err)
		}
	}()

	go func() {
		if err := tcpServer.ListenAndServe(); err != nil {
			log.Fatalf("tcp server failed: %v", err)
		}
	}()

	log.Printf("DNS server listening on :%s", port)

	<-ctx.Done()

	sctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	if err := udpServer.ShutdownContext(sctx); err != nil {
		log.Printf("failed to shutdown udp server: %v", err)
	}
	if err := tcpServer.ShutdownContext(sctx); err != nil {
		log.Printf("failed to shutdown tcp server: %v", err)
	}
}

func getKubernetesConfig() (*rest.Config, error) {
	config, err := rest.InClusterConfig()
	if err == nil {
		return config, nil
	}

	home := os.Getenv("HOME")
	if home == "" {
		home = os.Getenv("USERPROFILE")
	}
	kubeconfig := os.Getenv("KUBECONFIG")
	if kubeconfig == "" {
		kubeconfig = home + "/.kube/config"
	}

	return clientcmd.BuildConfigFromFlags("", kubeconfig)
}

func getEnv(key, fallback string) string {
	if value := os.Getenv(key); value != "" {
		return value
	}
	return fallback
}

func parseDuration(value string) time.Duration {
	d, err := time.ParseDuration(value)
	if err != nil {
		log.Printf("invalid duration %s, falling back to 30s", value)
		return 30 * time.Second
	}
	return d
}

