package services

import (
	"context"
	"encoding/json"
	"fmt"
	"log"

	corev1 "k8s.io/api/core/v1"
	networkingv1 "k8s.io/api/networking/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/apimachinery/pkg/apis/meta/v1/unstructured"
	"k8s.io/apimachinery/pkg/runtime/schema"
	"k8s.io/client-go/dynamic"
	"k8s.io/client-go/kubernetes"
	
	"ingress-manager-backend/internal/models"
)

type NetworkService struct {
	clientset     *kubernetes.Clientset
	dynamicClient dynamic.Interface
}

func NewNetworkService(clientset *kubernetes.Clientset, dynamicClient dynamic.Interface) *NetworkService {
	return &NetworkService{
		clientset:     clientset,
		dynamicClient: dynamicClient,
	}
}

// GetNetworkTopology collects and builds the network topology graph
func (ns *NetworkService) GetNetworkTopology(namespace string) (*models.NetworkTopology, error) {
	topology := &models.NetworkTopology{
		Nodes: []models.NetworkNode{},
		Edges: []models.NetworkEdge{},
	}

	// Collect all resources
	ingresses, err := ns.getIngresses(namespace)
	if err != nil {
		log.Printf("Error getting ingresses: %v", err)
	}

	services, err := ns.getServices(namespace)
	if err != nil {
		log.Printf("Error getting services: %v", err)
	}

	endpoints, err := ns.getEndpoints(namespace)
	if err != nil {
		log.Printf("Error getting endpoints: %v", err)
	}

	pods, err := ns.getPods(namespace)
	if err != nil {
		log.Printf("Error getting pods: %v", err)
	}

	// Build nodes
	nodeMap := make(map[string]*models.NetworkNode)
	edgeIDCounter := 0

	// Add Ingress nodes
	for _, ingress := range ingresses {
		nodeID := fmt.Sprintf("ingress-%s-%s", ingress.Namespace, ingress.Name)
		hosts := []string{}
		for _, rule := range ingress.Spec.Rules {
			if rule.Host != "" {
				hosts = append(hosts, rule.Host)
			}
		}

		node := &models.NetworkNode{
			ID:          nodeID,
			Type:        "ingress",
			Name:        ingress.Name,
			Namespace:   ingress.Namespace,
			Labels:      ingress.Labels,
			Annotations: ingress.Annotations,
			Hosts:       hosts,
		}
		nodeMap[nodeID] = node
		topology.Nodes = append(topology.Nodes, *node)

		// Add edges from Ingress to Services
		for _, rule := range ingress.Spec.Rules {
			if rule.HTTP != nil {
				for _, path := range rule.HTTP.Paths {
					if path.Backend.Service != nil {
						serviceName := path.Backend.Service.Name
						servicePort := path.Backend.Service.Port.Number
						
						serviceNodeID := fmt.Sprintf("service-%s-%s", ingress.Namespace, serviceName)
						
						// Create edge
						edgeIDCounter++
						edge := models.NetworkEdge{
							ID:       fmt.Sprintf("edge-%d", edgeIDCounter),
							From:     nodeID,
							To:       serviceNodeID,
							Type:     "ingress-to-service",
							Label:    fmt.Sprintf(":%d", servicePort),
							Port:     int(servicePort),
							Protocol: "HTTP",
						}
						topology.Edges = append(topology.Edges, edge)
					}
				}
			}
		}
	}

	// Add Service nodes
	for _, svc := range services {
		nodeID := fmt.Sprintf("service-%s-%s", svc.Namespace, svc.Name)
		
		ports := []models.NetworkPort{}
		for _, port := range svc.Spec.Ports {
			ports = append(ports, models.NetworkPort{
				Port:     int(port.Port),
				Protocol: string(port.Protocol),
				Name:     port.Name,
				TargetPort: port.TargetPort.String(),
			})
		}

		node := &models.NetworkNode{
			ID:          nodeID,
			Type:        "service",
			Name:        svc.Name,
			Namespace:   svc.Namespace,
			Labels:      svc.Labels,
			Annotations: svc.Annotations,
			Ports:       ports,
		}

		// Set status based on service type
		status := "ClusterIP"
		if svc.Spec.Type == corev1.ServiceTypeLoadBalancer {
			if len(svc.Status.LoadBalancer.Ingress) > 0 {
				status = "LoadBalancer"
				if svc.Status.LoadBalancer.Ingress[0].IP != "" {
					node.IP = svc.Status.LoadBalancer.Ingress[0].IP
				}
			}
		} else if svc.Spec.Type == corev1.ServiceTypeNodePort {
			status = "NodePort"
		} else if svc.Spec.Type == corev1.ServiceTypeExternalName {
			status = "ExternalName"
		}
		node.Status = status

		nodeMap[nodeID] = node
		topology.Nodes = append(topology.Nodes, *node)

		// Add edges from Service to Endpoints/Pods
		endpoint, exists := endpoints[fmt.Sprintf("%s/%s", svc.Namespace, svc.Name)]
		if exists {
			for _, subset := range endpoint.Subsets {
				for _, addr := range subset.Addresses {
					var podNodeID string
					if addr.TargetRef != nil && addr.TargetRef.Kind == "Pod" {
						podNodeID = fmt.Sprintf("pod-%s-%s", addr.TargetRef.Namespace, addr.TargetRef.Name)
					} else {
						podNodeID = fmt.Sprintf("endpoint-%s-%s", svc.Namespace, addr.IP)
					}

					for _, port := range subset.Ports {
						edgeIDCounter++
						edge := models.NetworkEdge{
							ID:       fmt.Sprintf("edge-%d", edgeIDCounter),
							From:     nodeID,
							To:       podNodeID,
							Type:     "service-to-pod",
							Label:    fmt.Sprintf(":%d", port.Port),
							Port:     int(port.Port),
							Protocol: string(port.Protocol),
						}
						topology.Edges = append(topology.Edges, edge)
					}
				}
			}
		}
	}

	// Add Pod nodes
	for _, pod := range pods {
		nodeID := fmt.Sprintf("pod-%s-%s", pod.Namespace, pod.Name)
		
		status := string(pod.Status.Phase)
		ip := pod.Status.PodIP

		node := &models.NetworkNode{
			ID:        nodeID,
			Type:      "pod",
			Name:      pod.Name,
			Namespace: pod.Namespace,
			Labels:    pod.Labels,
			Status:    status,
			IP:        ip,
		}

		// Add container ports
		ports := []models.NetworkPort{}
		for _, container := range pod.Spec.Containers {
			for _, port := range container.Ports {
				ports = append(ports, models.NetworkPort{
					Port:     int(port.ContainerPort),
					Protocol: string(port.Protocol),
					Name:     port.Name,
				})
			}
		}
		node.Ports = ports

		// Only add if not already added as endpoint
		if _, exists := nodeMap[nodeID]; !exists {
			nodeMap[nodeID] = node
			topology.Nodes = append(topology.Nodes, *node)
		}
	}

	return topology, nil
}

func (ns *NetworkService) getIngresses(namespace string) ([]networkingv1.Ingress, error) {
	ingressGVR := schema.GroupVersionResource{
		Group:    "networking.k8s.io",
		Version:  "v1",
		Resource: "ingresses",
	}

	var ingresses []networkingv1.Ingress

	if namespace != "" {
		list, err := ns.dynamicClient.Resource(ingressGVR).Namespace(namespace).List(context.TODO(), metav1.ListOptions{})
		if err != nil {
			return nil, err
		}

		for _, item := range list.Items {
			ingress, err := ns.unstructuredToIngress(&item)
			if err != nil {
				log.Printf("Error converting ingress: %v", err)
				continue
			}
			ingresses = append(ingresses, *ingress)
		}
	} else {
		namespaces, err := ns.clientset.CoreV1().Namespaces().List(context.TODO(), metav1.ListOptions{})
		if err != nil {
			return nil, err
		}

		for _, namespace := range namespaces.Items {
			list, err := ns.dynamicClient.Resource(ingressGVR).Namespace(namespace.Name).List(context.TODO(), metav1.ListOptions{})
			if err != nil {
				continue
			}

			for _, item := range list.Items {
				ingress, err := ns.unstructuredToIngress(&item)
				if err != nil {
					log.Printf("Error converting ingress: %v", err)
					continue
				}
				ingresses = append(ingresses, *ingress)
			}
		}
	}

	return ingresses, nil
}

func (ns *NetworkService) getServices(namespace string) ([]corev1.Service, error) {
	var services []corev1.Service

	if namespace != "" {
		list, err := ns.clientset.CoreV1().Services(namespace).List(context.TODO(), metav1.ListOptions{})
		if err != nil {
			return nil, err
		}
		services = list.Items
	} else {
		list, err := ns.clientset.CoreV1().Services("").List(context.TODO(), metav1.ListOptions{})
		if err != nil {
			return nil, err
		}
		services = list.Items
	}

	return services, nil
}

func (ns *NetworkService) getEndpoints(namespace string) (map[string]*corev1.Endpoints, error) {
	endpointsMap := make(map[string]*corev1.Endpoints)

	var endpointsList *corev1.EndpointsList
	var err error

	if namespace != "" {
		endpointsList, err = ns.clientset.CoreV1().Endpoints(namespace).List(context.TODO(), metav1.ListOptions{})
	} else {
		endpointsList, err = ns.clientset.CoreV1().Endpoints("").List(context.TODO(), metav1.ListOptions{})
	}

	if err != nil {
		return nil, err
	}

	for _, endpoint := range endpointsList.Items {
		key := fmt.Sprintf("%s/%s", endpoint.Namespace, endpoint.Name)
		endpointsMap[key] = endpoint.DeepCopy()
	}

	return endpointsMap, nil
}

func (ns *NetworkService) getPods(namespace string) ([]corev1.Pod, error) {
	var pods []corev1.Pod

	if namespace != "" {
		list, err := ns.clientset.CoreV1().Pods(namespace).List(context.TODO(), metav1.ListOptions{})
		if err != nil {
			return nil, err
		}
		pods = list.Items
	} else {
		list, err := ns.clientset.CoreV1().Pods("").List(context.TODO(), metav1.ListOptions{})
		if err != nil {
			return nil, err
		}
		pods = list.Items
	}

	return pods, nil
}

// unstructuredToIngress converts unstructured to Ingress
func (ns *NetworkService) unstructuredToIngress(u *unstructured.Unstructured) (*networkingv1.Ingress, error) {
	jsonBytes, err := u.MarshalJSON()
	if err != nil {
		return nil, err
	}

	var ingress networkingv1.Ingress
	if err := json.Unmarshal(jsonBytes, &ingress); err != nil {
		return nil, err
	}

	return &ingress, nil
}

