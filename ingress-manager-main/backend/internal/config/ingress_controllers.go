package config

import "ingress-manager-backend/internal/models"

// IngressControllerCatalog is the canonical list of supported ingress controllers.
var IngressControllerCatalog = []models.IngressControllerCatalogItem{
	{
		ID:               "nginx",
		Name:             "NGINX Ingress Controller",
		Description:      "The community Kubernetes ingress controller powered by NGINX.",
		Provider:         "Kubernetes SIG Network",
		Category:         "L7 Ingress Controller",
		Homepage:         "https://kubernetes.github.io/ingress-nginx/",
		DocumentationURL: "https://kubernetes.github.io/ingress-nginx/deploy/",
		DefaultNamespace: "ingress-nginx",
		SupportsProtocols: []string{
			"http",
			"https",
			"tcp",
			"udp",
		},
		Tags: []string{"oss", "community", "popular"},
		Helm: &models.IngressControllerHelmSpec{
			Repository: "https://kubernetes.github.io/ingress-nginx",
			Chart:      "ingress-nginx",
			Version:    "4.10.1",
			Values: map[string]any{
				"controller": map[string]any{
					"publishService": map[string]any{
						"enabled": true,
					},
				},
			},
		},
		Manifests: []models.IngressControllerManifestSpec{
			{
				URL:     "https://raw.githubusercontent.com/kubernetes/ingress-nginx/main/deploy/static/provider/cloud/deploy.yaml",
				Version: "latest",
			},
		},
		Notes: []string{
			"Requires LoadBalancer support or external-dns for bare-metal environments.",
		},
	},
	{
		ID:               "traefik",
		Name:             "Traefik",
		Description:      "Traefik Proxy acting as a Kubernetes ingress controller with advanced routing features.",
		Provider:         "Traefik Labs",
		Category:         "L7 Ingress Controller",
		Homepage:         "https://traefik.io/traefik/",
		DocumentationURL: "https://doc.traefik.io/traefik/providers/kubernetes-ingress/",
		DefaultNamespace: "traefik",
		SupportsProtocols: []string{
			"http",
			"https",
			"tcp",
			"udp",
		},
		Tags: []string{"oss", "popular", "gatewayapi"},
		Helm: &models.IngressControllerHelmSpec{
			Repository: "https://traefik.github.io/charts",
			Chart:      "traefik",
			Version:    "26.1.0",
			Values: map[string]any{
				"ingressRoute": map[string]any{
					"dashboard": map[string]any{
						"enabled": true,
					},
				},
				"providers": map[string]any{
					"kubernetesIngress": map[string]any{
						"enabled": true,
						"publishedService": map[string]any{
							"enabled": true,
						},
					},
					"kubernetesCRD": map[string]any{
						"enabled": true,
					},
				},
				"ingressClass": map[string]any{
					"enabled": true,
					"isDefaultClass": false,
				},
				"ports": map[string]any{
					"web": map[string]any{
						"exposedPort": 80,
						"port": 8000,
					},
					"websecure": map[string]any{
						"exposedPort": 443,
						"port": 8443,
					},
				},
				"service": map[string]any{
					"type": "LoadBalancer",
				},
				"globalArguments": []string{
					"--entrypoints.web.address=:8000",
					"--entrypoints.websecure.address=:8443",
				},
			},
		},
		Notes: []string{
			"Supports Kubernetes Ingress and IngressRoute CRDs.",
			"Dashboard is enabled by default on port 9000.",
		},
	},
	{
		ID:               "haproxy",
		Name:             "HAProxy Ingress",
		Description:      "High performance ingress controller powered by HAProxy.",
		Provider:         "HAProxy Technologies",
		Category:         "L7 Ingress Controller",
		Homepage:         "https://haproxy-ingress.github.io/",
		DocumentationURL: "https://haproxy-ingress.github.io/docs/",
		DefaultNamespace: "haproxy-ingress",
		SupportsProtocols: []string{
			"http",
			"https",
		},
		Tags: []string{"oss", "enterprise"},
		Helm: &models.IngressControllerHelmSpec{
			Repository: "https://haproxy-ingress.github.io/charts",
			Chart:      "haproxy-ingress",
			Version:    "0.15.0",
			Values: map[string]any{
				"controller": map[string]any{
					"ingressClassResource": map[string]any{
						"enabled": true,
					},
					"publishService": map[string]any{
						"enabled": true,
					},
				},
				"service": map[string]any{
					"type": "LoadBalancer",
				},
			},
		},
		// HAProxy Ingress uses Helm chart for installation (no raw manifests available)
		Manifests: []models.IngressControllerManifestSpec{},
		Notes: []string{
			"Provides advanced TLS and rate-limiting controls.",
			"Installed via Helm chart as per official documentation.",
		},
	},
	{
		ID:               "kong",
		Name:             "Kong Ingress Controller",
		Description:      "Ingress controller built on Kong API Gateway with plugin ecosystem.",
		Provider:         "Kong Inc.",
		Category:         "API Gateway",
		Homepage:         "https://konghq.com/kubernetes-ingress-controller",
		DocumentationURL: "https://docs.konghq.com/kubernetes-ingress-controller/",
		DefaultNamespace: "kong",
		SupportsProtocols: []string{
			"http",
			"https",
			"grpc",
		},
		Tags: []string{"oss", "api-gateway", "plugins"},
		Helm: &models.IngressControllerHelmSpec{
			Repository: "https://charts.konghq.com",
			Chart:      "kong",
			Version:    "2.38.0",
			Values: map[string]any{
				"ingressController": map[string]any{
					"installCRDs": true,
				},
			},
		},
		Requires: []string{
			"PostgreSQL or Cassandra for database-backed deployments (DB-less available).",
		},
		Notes: []string{
			"Supports declarative configuration and Kong plugins.",
		},
	},
	{
		ID:               "istio-gateway",
		Name:             "Istio IngressGateway",
		Description:      "Ingress gateway based on Istio service mesh for advanced traffic management.",
		Provider:         "Istio",
		Category:         "Service Mesh Gateway",
		Homepage:         "https://istio.io/latest/",
		DocumentationURL: "https://istio.io/latest/docs/setup/platform-setup/",
		DefaultNamespace: "istio-system",
		SupportsProtocols: []string{
			"http",
			"https",
			"grpc",
			"tcp",
		},
		Tags: []string{"oss", "service-mesh", "advanced"},
		Helm: &models.IngressControllerHelmSpec{
			Repository: "https://istio-release.storage.googleapis.com/charts",
			Chart:      "istio-ingress",
			Version:    "1.22.2",
			Values: map[string]any{
				"gateways": map[string]any{
					"istio-ingressgateway": map[string]any{
						"type": "LoadBalancer",
					},
				},
			},
		},
		Requires: []string{
			"Istio base components must be installed (CRDs, istiod).",
		},
		Notes: []string{
			"Best suited when Istio service mesh is already deployed.",
		},
	},
	{
		ID:               "contour",
		Name:             "Contour",
		Description:      "High-performance ingress controller using Envoy as the data plane.",
		Provider:         "Project Contour",
		Category:         "L7 Ingress Controller",
		Homepage:         "https://projectcontour.io/",
		DocumentationURL: "https://projectcontour.io/docs/",
		DefaultNamespace: "projectcontour",
		SupportsProtocols: []string{
			"http",
			"https",
			"tcp",
			"udp",
		},
		Tags: []string{"oss", "envoy", "gatewayapi"},
		Helm: &models.IngressControllerHelmSpec{
			Repository: "https://charts.bitnami.com/bitnami",
			Chart:      "contour",
			Version:    "12.1.2",
			Values: map[string]any{
				"contour": map[string]any{
					"ingressClass": map[string]any{
						"default": false,
					},
					"service": map[string]any{
						"type": "LoadBalancer",
					},
				},
				"envoy": map[string]any{
					"service": map[string]any{
						"type": "LoadBalancer",
					},
				},
			},
		},
		Notes: []string{
			"Uses Envoy as the data plane for high performance.",
			"Supports Kubernetes Ingress, HTTPProxy CRD, and Gateway API.",
		},
	},
}

