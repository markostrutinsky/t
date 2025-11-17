package managers

import (
	"bytes"
	"context"
	"fmt"
	"io"
	"net/http"
	"sort"
	"strings"
	"time"

	"helm.sh/helm/v3/pkg/action"
	"helm.sh/helm/v3/pkg/chart/loader"
	"helm.sh/helm/v3/pkg/cli"
	"helm.sh/helm/v3/pkg/getter"
	"helm.sh/helm/v3/pkg/repo"

	appsv1 "k8s.io/api/apps/v1"
	corev1 "k8s.io/api/core/v1"
	apierrors "k8s.io/apimachinery/pkg/api/errors"
	apimeta "k8s.io/apimachinery/pkg/api/meta"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/apimachinery/pkg/apis/meta/v1/unstructured"
	"k8s.io/apimachinery/pkg/runtime/schema"
	"k8s.io/apimachinery/pkg/util/yaml"
	"k8s.io/client-go/discovery"
	"k8s.io/client-go/discovery/cached/memory"
	"k8s.io/client-go/dynamic"
	"k8s.io/client-go/kubernetes"
	"k8s.io/client-go/rest"
	"k8s.io/client-go/restmapper"
	"k8s.io/client-go/tools/clientcmd"
	"k8s.io/client-go/tools/clientcmd/api"

	"ingress-manager-backend/internal/config"
	"ingress-manager-backend/internal/models"
)

// IngressControllerManager provides catalog metadata and installation discovery.
type IngressControllerManager struct {
	clusterManager *ClusterManager
}

// NewIngressControllerManager returns a new manager scoped to the provided cluster manager.
func NewIngressControllerManager(clusterManager *ClusterManager) *IngressControllerManager {
	return &IngressControllerManager{
		clusterManager: clusterManager,
	}
}

// ListCatalog returns the static catalog of supported ingress controllers.
func (m *IngressControllerManager) ListCatalog() []models.IngressControllerCatalogItem {
	catalog := make([]models.IngressControllerCatalogItem, len(config.IngressControllerCatalog))
	copy(catalog, config.IngressControllerCatalog)

	sort.Slice(catalog, func(i, j int) bool {
		return catalog[i].Name < catalog[j].Name
	})

	return catalog
}

// ListInstalled attempts to detect ingress controllers running in the active cluster.
func (m *IngressControllerManager) ListInstalled(ctx context.Context, clientset kubernetes.Interface) ([]models.IngressControllerInstallation, error) {
	if clientset == nil {
		return nil, fmt.Errorf("no Kubernetes clientset available")
	}

	var installations []models.IngressControllerInstallation
	seen := make(map[string]bool) // Track already found controllers by namespace/name

	// First, try to find controllers using catalog-based detection (standard labels)
	for _, item := range config.IngressControllerCatalog {
		labelSelectors := labelSelectorsForController(item.ID)
		if len(labelSelectors) == 0 {
			continue
		}

		namespaces := candidateNamespacesForController(item.ID, item.DefaultNamespace)

	NamespaceLoop:
		for _, ns := range namespaces {
			for _, selector := range labelSelectors {
				if deployments := m.findDeployments(ctx, clientset, ns, selector); len(deployments) > 0 {
					for _, dep := range deployments {
						key := fmt.Sprintf("%s/%s", dep.Namespace, dep.Name)
						if !seen[key] {
							installations = append(installations, mapDeploymentToInstallation(item, dep))
							seen[key] = true
						}
					}
					break NamespaceLoop
				}

				if daemonsets := m.findDaemonSets(ctx, clientset, ns, selector); len(daemonsets) > 0 {
					for _, ds := range daemonsets {
						key := fmt.Sprintf("%s/%s", ds.Namespace, ds.Name)
						if !seen[key] {
							installations = append(installations, mapDaemonSetToInstallation(item, ds))
							seen[key] = true
						}
					}
					break NamespaceLoop
				}
			}
		}
	}

	// Second, search for ingress controllers by service names (e.g., ingress-nginx-controller)
	services, err := clientset.CoreV1().Services("").List(ctx, metav1.ListOptions{})
	if err == nil {
		for _, svc := range services.Items {
			// Look for LoadBalancer services with ingress-related names
			svcName := strings.ToLower(svc.Name)
			if svc.Spec.Type == corev1.ServiceTypeLoadBalancer {
				name := svc.Name
				ns := svc.Namespace

				// Check if this looks like an ingress controller service
				// More aggressive: check if name contains both "nginx" and "ingress" or matches known patterns
				if (strings.Contains(svcName, "nginx") && strings.Contains(svcName, "ingress")) ||
					isIngressControllerService(name) {
					// Try to find the corresponding deployment or daemonset
					if controller := m.findControllerByService(ctx, clientset, ns, name); controller != nil {
						// Use deployment/daemonset key, not service key, to avoid duplicates
						key := fmt.Sprintf("%s/%s", controller.Namespace, controller.Name)
						if !seen[key] {
							installations = append(installations, *controller)
							seen[key] = true
						}
					}
				}
			}
		}
	}

	// Third, search all namespaces for deployments/daemonsets with ingress-related names
	allNamespaces, err := clientset.CoreV1().Namespaces().List(ctx, metav1.ListOptions{})
	if err == nil {
		for _, ns := range allNamespaces.Items {
			// Search deployments
			deployments, err := clientset.AppsV1().Deployments(ns.Name).List(ctx, metav1.ListOptions{})
			if err == nil {
				for _, dep := range deployments.Items {
					depName := strings.ToLower(dep.Name)
					// More aggressive matching: any name containing both "nginx" and "ingress"
					if (strings.Contains(depName, "nginx") && strings.Contains(depName, "ingress")) ||
						isIngressControllerName(dep.Name) {
						key := fmt.Sprintf("%s/%s", dep.Namespace, dep.Name)
						if !seen[key] {
							// Try to match to catalog item
							item, err := guessControllerFromName(dep.Name)
							if err == nil && item != nil {
								installations = append(installations, mapDeploymentToInstallation(*item, dep))
								seen[key] = true
							} else {
								// Fallback: if name suggests nginx ingress, use nginx catalog item
								if strings.Contains(depName, "nginx") && strings.Contains(depName, "ingress") {
									item, err := findCatalogItem("nginx")
									if err == nil && item != nil {
										installations = append(installations, mapDeploymentToInstallation(*item, dep))
										seen[key] = true
									}
								}
							}
						}
					}
				}
			}

			// Search daemonsets
			daemonsets, err := clientset.AppsV1().DaemonSets(ns.Name).List(ctx, metav1.ListOptions{})
			if err == nil {
				for _, ds := range daemonsets.Items {
					dsName := strings.ToLower(ds.Name)
					// More aggressive matching: any name containing both "nginx" and "ingress"
					if (strings.Contains(dsName, "nginx") && strings.Contains(dsName, "ingress")) ||
						isIngressControllerName(ds.Name) {
						key := fmt.Sprintf("%s/%s", ds.Namespace, ds.Name)
						if !seen[key] {
							item, err := guessControllerFromName(ds.Name)
							if err == nil && item != nil {
								installations = append(installations, mapDaemonSetToInstallation(*item, ds))
								seen[key] = true
							} else {
								// Fallback: if name suggests nginx ingress, use nginx catalog item
								if strings.Contains(dsName, "nginx") && strings.Contains(dsName, "ingress") {
									item, err := findCatalogItem("nginx")
									if err == nil && item != nil {
										installations = append(installations, mapDaemonSetToInstallation(*item, ds))
										seen[key] = true
									}
								}
							}
						}
					}
				}
			}
		}
	}

	sort.Slice(installations, func(i, j int) bool {
		if installations[i].Name == installations[j].Name {
			return installations[i].Namespace < installations[j].Namespace
		}
		return installations[i].Name < installations[j].Name
	})

	if installations == nil {
		installations = []models.IngressControllerInstallation{}
	}

	return installations, nil
}

// InstallController installs the specified ingress controller using manifest definitions or Helm chart.
func (m *IngressControllerManager) InstallController(ctx context.Context, cluster *ClusterConnection, controllerID, namespace string, values map[string]any) error {
	if cluster == nil {
		return fmt.Errorf("no cluster connection provided")
	}

	item, err := findCatalogItem(controllerID)
	if err != nil {
		return err
	}

	ns := namespace
	if ns == "" {
		ns = item.DefaultNamespace
	}

	if ns != "" {
		if err := ensureNamespace(ctx, cluster, ns); err != nil {
			return fmt.Errorf("failed to ensure namespace %s: %w", ns, err)
		}
	}

	// Try Helm installation first if Helm spec is available
	if item.Helm != nil {
		return m.installViaHelm(ctx, cluster, *item, ns, values)
	}

	// Fallback to manifest-based installation
	if len(item.Manifests) == 0 {
		return fmt.Errorf("controller %s does not have manifest-based or helm-based installation configured", controllerID)
	}

	mapper, err := buildRESTMapper(cluster)
	if err != nil {
		return fmt.Errorf("failed to build REST mapper: %w", err)
	}

	for i, manifest := range item.Manifests {
		if err := applyManifest(ctx, cluster, mapper, manifest.URL, ns); err != nil {
			return fmt.Errorf("failed to apply manifest %d (%s): %w", i+1, manifest.URL, err)
		}
	}

	return nil
}

// installViaHelm installs a controller using Helm chart
func (m *IngressControllerManager) installViaHelm(ctx context.Context, cluster *ClusterConnection, item models.IngressControllerCatalogItem, namespace string, values map[string]any) error {
	if item.Helm == nil {
		return fmt.Errorf("Helm spec not available for controller %s", item.ID)
	}

	helmRepo := item.Helm.Repository
	chartName := item.Helm.Chart
	chartVersion := item.Helm.Version
	// Use controller ID as release name (e.g., "haproxy" becomes "haproxy-ingress")
	releaseName := item.ID
	// For HAProxy, use standard release name from docs
	if item.ID == "haproxy" {
		releaseName = "haproxy-ingress"
	}
	// Use repo name - for HAProxy use "haproxy-ingress", otherwise use chart name
	repoName := chartName
	if item.ID == "haproxy" {
		repoName = "haproxy-ingress"
	}

	// Merge default values with custom values
	mergedValues := make(map[string]any)
	if item.Helm.Values != nil {
		for k, v := range item.Helm.Values {
			mergedValues[k] = v
		}
	}
	if len(values) > 0 {
		for k, v := range values {
			mergedValues[k] = v
		}
	}

	if cluster.RestConfig == nil {
		return fmt.Errorf("cluster RestConfig is not available")
	}

	// Create Helm settings
	settings := cli.New()
	settings.SetNamespace(namespace)

	// Create RESTClientGetter from cluster RestConfig
	restClientGetter := &restConfigGetter{
		restConfig: cluster.RestConfig,
		namespace:  namespace,
	}

	// Create repository entry
	repoEntry := &repo.Entry{
		Name: repoName,
		URL:  helmRepo,
	}

	// Add repository
	chartRepo, err := repo.NewChartRepository(repoEntry, getter.All(settings))
	if err != nil {
		return fmt.Errorf("failed to create chart repository: %w", err)
	}

	// Download index file
	if _, err := chartRepo.DownloadIndexFile(); err != nil {
		return fmt.Errorf("failed to download repository index: %w", err)
	}

	// Find chart in repository
	chartURL, err := repo.FindChartInRepoURL(helmRepo, chartName, chartVersion, "", "", "", getter.All(settings))
	if err != nil {
		return fmt.Errorf("failed to find chart %s version %s: %w", chartName, chartVersion, err)
	}

	// Download chart
	chartGetter, err := getter.All(settings).ByScheme("http")
	if err != nil {
		chartGetter, err = getter.All(settings).ByScheme("https")
		if err != nil {
			return fmt.Errorf("failed to get chart getter: %w", err)
		}
	}

	chartData, err := chartGetter.Get(chartURL)
	if err != nil {
		return fmt.Errorf("failed to download chart: %w", err)
	}

	// Load chart
	chart, err := loader.LoadArchive(chartData)
	if err != nil {
		return fmt.Errorf("failed to load chart: %w", err)
	}

	// Create action configuration
	actionConfig := new(action.Configuration)
	if err := actionConfig.Init(restClientGetter, namespace, "secret", func(format string, v ...interface{}) {
		// Log function - can be empty or use log.Printf
	}); err != nil {
		return fmt.Errorf("failed to initialize Helm action config: %w", err)
	}

	// Check if release already exists
	getAction := action.NewGet(actionConfig)
	existingRelease, err := getAction.Run(releaseName)
	
	if err == nil && existingRelease != nil {
		// Check release status
		if existingRelease.Info.Status == "failed" || existingRelease.Info.Status == "pending-install" {
			// Delete failed/pending release before reinstalling
			uninstallAction := action.NewUninstall(actionConfig)
			if _, err := uninstallAction.Run(releaseName); err != nil {
				// Log error but continue - might be partially deleted
				// Try to proceed with install anyway
			}
			// Wait a bit for cleanup
			time.Sleep(2 * time.Second)
		} else {
			// Release exists and is not failed, use upgrade instead
			upgradeAction := action.NewUpgrade(actionConfig)
			upgradeAction.Namespace = namespace
			upgradeAction.Version = chartVersion
			
			release, err := upgradeAction.RunWithContext(ctx, releaseName, chart, mergedValues)
			if err != nil {
				return fmt.Errorf("failed to upgrade Helm chart: %w", err)
			}
			_ = release
			return nil
		}
	}

	// Release doesn't exist, proceed with install
	installAction := action.NewInstall(actionConfig)
	installAction.ReleaseName = releaseName
	installAction.Namespace = namespace
	installAction.CreateNamespace = true
	installAction.Version = chartVersion

	// Install chart
	release, err := installAction.RunWithContext(ctx, chart, mergedValues)
	if err != nil {
		return fmt.Errorf("failed to install Helm chart: %w", err)
	}

	_ = release // Release info available if needed
	return nil
}

// UninstallController removes the specified ingress controller using manifest definitions or Helm.
func (m *IngressControllerManager) UninstallController(ctx context.Context, cluster *ClusterConnection, controllerID, namespace string, purge bool) error {
	if cluster == nil {
		return fmt.Errorf("no cluster connection provided")
	}

	item, err := findCatalogItem(controllerID)
	if err != nil {
		return err
	}

	ns := namespace
	if ns == "" {
		ns = item.DefaultNamespace
	}

	// Try Helm uninstallation first if Helm spec is available
	if item.Helm != nil {
		return m.uninstallViaHelm(ctx, cluster, *item, ns, purge)
	}

	// Fallback to manifest-based uninstallation
	if len(item.Manifests) == 0 {
		return fmt.Errorf("controller %s does not have manifest-based or helm-based uninstallation configured", controllerID)
	}

	mapper, err := buildRESTMapper(cluster)
	if err != nil {
		return fmt.Errorf("failed to build REST mapper: %w", err)
	}

	for i := len(item.Manifests) - 1; i >= 0; i-- {
		manifest := item.Manifests[i]
		if err := deleteManifest(ctx, cluster, mapper, manifest.URL, ns); err != nil {
			return err
		}
	}

	if purge && ns != "" && ns != "default" {
		if err := cluster.Clientset.CoreV1().Namespaces().Delete(ctx, ns, metav1.DeleteOptions{}); err != nil && !apierrors.IsNotFound(err) {
			return fmt.Errorf("failed to delete namespace %s: %w", ns, err)
		}
	}

	return nil
}

// uninstallViaHelm uninstalls a controller using Helm
func (m *IngressControllerManager) uninstallViaHelm(ctx context.Context, cluster *ClusterConnection, item models.IngressControllerCatalogItem, namespace string, purge bool) error {
	if cluster.RestConfig == nil {
		return fmt.Errorf("cluster RestConfig is not available")
	}

	// Use same release name logic as installation
	releaseName := item.ID
	if item.ID == "haproxy" {
		releaseName = "haproxy-ingress"
	}

	// Create Helm settings
	settings := cli.New()
	settings.SetNamespace(namespace)

	// Create RESTClientGetter from cluster RestConfig
	restClientGetter := &restConfigGetter{
		restConfig: cluster.RestConfig,
		namespace:  namespace,
	}

	// Create action configuration
	actionConfig := new(action.Configuration)
	if err := actionConfig.Init(restClientGetter, namespace, "secret", func(format string, v ...interface{}) {
		// Log function - can be empty or use log.Printf
	}); err != nil {
		return fmt.Errorf("failed to initialize Helm action config: %w", err)
	}

	// Create uninstall action
	uninstallAction := action.NewUninstall(actionConfig)

	// Uninstall release
	_, err := uninstallAction.Run(releaseName)
	if err != nil {
		// Ignore error if release not found
		if strings.Contains(err.Error(), "not found") || strings.Contains(err.Error(), "NotFound") {
			// Release already uninstalled or doesn't exist
			return nil
		}
		return fmt.Errorf("failed to uninstall Helm release %s: %w", releaseName, err)
	}

	// Purge namespace if requested
	if purge && namespace != "" && namespace != "default" {
		if err := cluster.Clientset.CoreV1().Namespaces().Delete(ctx, namespace, metav1.DeleteOptions{}); err != nil && !apierrors.IsNotFound(err) {
			return fmt.Errorf("failed to delete namespace %s: %w", namespace, err)
		}
	}

	return nil
}

func ensureNamespace(ctx context.Context, cluster *ClusterConnection, namespace string) error {
	if namespace == "" {
		return nil
	}

	_, err := cluster.Clientset.CoreV1().Namespaces().Get(ctx, namespace, metav1.GetOptions{})
	if err == nil {
		return nil
	}

	if !apierrors.IsNotFound(err) {
		return err
	}

	_, err = cluster.Clientset.CoreV1().Namespaces().Create(ctx, &corev1.Namespace{
		ObjectMeta: metav1.ObjectMeta{
			Name: namespace,
		},
	}, metav1.CreateOptions{})
	return err
}

func buildRESTMapper(cluster *ClusterConnection) (apimeta.RESTMapper, error) {
	if cluster == nil {
		return nil, fmt.Errorf("cluster connection is nil")
	}
	if cluster.RestConfig == nil {
		return nil, fmt.Errorf("cluster rest config is nil")
	}
	discoveryClient, err := discovery.NewDiscoveryClientForConfig(cluster.RestConfig)
	if err != nil {
		return nil, fmt.Errorf("failed to create discovery client: %w", err)
	}
	return restmapper.NewDeferredDiscoveryRESTMapper(memory.NewMemCacheClient(discoveryClient)), nil
}

func applyManifest(ctx context.Context, cluster *ClusterConnection, mapper apimeta.RESTMapper, url, targetNamespace string) error {
	data, err := fetchManifest(url)
	if err != nil {
		return fmt.Errorf("failed to fetch manifest %s: %w", url, err)
	}

	decoder := yaml.NewYAMLOrJSONDecoder(bytes.NewReader(data), 4096)
	for {
		var raw map[string]any
		if err := decoder.Decode(&raw); err != nil {
			if err == io.EOF {
				break
			}
			return fmt.Errorf("failed to decode manifest: %w", err)
		}
		if len(raw) == 0 {
			continue
		}
		obj := &unstructured.Unstructured{Object: raw}
		if err := applyObject(ctx, cluster, mapper, obj, targetNamespace); err != nil {
			return err
		}
	}
	return nil
}

func deleteManifest(ctx context.Context, cluster *ClusterConnection, mapper apimeta.RESTMapper, url, targetNamespace string) error {
	data, err := fetchManifest(url)
	if err != nil {
		return fmt.Errorf("failed to fetch manifest %s: %w", url, err)
	}

	decoder := yaml.NewYAMLOrJSONDecoder(bytes.NewReader(data), 4096)
	for {
		var raw map[string]any
		if err := decoder.Decode(&raw); err != nil {
			if err == io.EOF {
				break
			}
			return fmt.Errorf("failed to decode manifest: %w", err)
		}
		if len(raw) == 0 {
			continue
		}
		obj := &unstructured.Unstructured{Object: raw}
		if err := deleteObject(ctx, cluster, mapper, obj, targetNamespace); err != nil {
			return err
		}
	}
	return nil
}

func applyObject(ctx context.Context, cluster *ClusterConnection, mapper apimeta.RESTMapper, obj *unstructured.Unstructured, targetNamespace string) error {
	gvk := schema.FromAPIVersionAndKind(obj.GetAPIVersion(), obj.GetKind())
	mapping, err := mapper.RESTMapping(gvk.GroupKind(), gvk.Version)
	if err != nil {
		return fmt.Errorf("failed to map GVK %s: %w", gvk.String(), err)
	}

	namespacedResource := cluster.DynamicClient.Resource(mapping.Resource)
	var resource dynamic.ResourceInterface = namespacedResource

	if mapping.Scope.Name() == apimeta.RESTScopeNameNamespace {
		ns := obj.GetNamespace()
		if ns == "" {
			ns = targetNamespace
		}
		if ns == "" {
			return fmt.Errorf("resource %s requires a namespace", gvk.String())
		}
		obj.SetNamespace(ns)
		resource = namespacedResource.Namespace(ns)
	}

	_, err = resource.Create(ctx, obj, metav1.CreateOptions{})
	if err == nil {
		return nil
	}

	if !apierrors.IsAlreadyExists(err) {
		return fmt.Errorf("failed to create %s/%s: %w", obj.GetNamespace(), obj.GetName(), err)
	}

	existing, err := resource.Get(ctx, obj.GetName(), metav1.GetOptions{})
	if err != nil {
		return fmt.Errorf("failed to get existing %s/%s: %w", obj.GetNamespace(), obj.GetName(), err)
	}

	obj.SetResourceVersion(existing.GetResourceVersion())
	_, err = resource.Update(ctx, obj, metav1.UpdateOptions{})
	if err != nil {
		return fmt.Errorf("failed to update %s/%s: %w", obj.GetNamespace(), obj.GetName(), err)
	}
	return nil
}

func deleteObject(ctx context.Context, cluster *ClusterConnection, mapper apimeta.RESTMapper, obj *unstructured.Unstructured, targetNamespace string) error {
	gvk := schema.FromAPIVersionAndKind(obj.GetAPIVersion(), obj.GetKind())
	mapping, err := mapper.RESTMapping(gvk.GroupKind(), gvk.Version)
	if err != nil {
		return fmt.Errorf("failed to map GVK %s: %w", gvk.String(), err)
	}

	namespacedResource := cluster.DynamicClient.Resource(mapping.Resource)
	var resource dynamic.ResourceInterface = namespacedResource

	if mapping.Scope.Name() == apimeta.RESTScopeNameNamespace {
		ns := obj.GetNamespace()
		if ns == "" {
			ns = targetNamespace
		}
		if ns == "" {
			return fmt.Errorf("resource %s requires a namespace for deletion", gvk.String())
		}
		resource = namespacedResource.Namespace(ns)
	}

	err = resource.Delete(ctx, obj.GetName(), metav1.DeleteOptions{})
	if err != nil && !apierrors.IsNotFound(err) {
		return fmt.Errorf("failed to delete %s/%s: %w", obj.GetNamespace(), obj.GetName(), err)
	}
	return nil
}

func fetchManifest(url string) ([]byte, error) {
	client := &http.Client{
		Timeout: 30 * time.Second,
	}
	resp, err := client.Get(url)
	if err != nil {
		return nil, fmt.Errorf("failed to fetch manifest from %s: %w", url, err)
	}
	defer resp.Body.Close()

	if resp.StatusCode >= 400 {
		body, _ := io.ReadAll(resp.Body)
		return nil, fmt.Errorf("unexpected status code %d from %s: %s", resp.StatusCode, url, string(body))
	}

	return io.ReadAll(resp.Body)
}

func findCatalogItem(controllerID string) (*models.IngressControllerCatalogItem, error) {
	for i := range config.IngressControllerCatalog {
		if config.IngressControllerCatalog[i].ID == controllerID {
			return &config.IngressControllerCatalog[i], nil
		}
	}
	return nil, fmt.Errorf("ingress controller %s not found in catalog", controllerID)
}

func (m *IngressControllerManager) findDeployments(ctx context.Context, clientset kubernetes.Interface, namespace, selector string) []appsv1.Deployment {
	var (
		list *appsv1.DeploymentList
		err  error
	)

	if namespace == "*" || namespace == "" {
		list, err = clientset.AppsV1().Deployments("").List(ctx, metav1.ListOptions{LabelSelector: selector})
	} else {
		list, err = clientset.AppsV1().Deployments(namespace).List(ctx, metav1.ListOptions{LabelSelector: selector})
	}

	if err != nil || list == nil || len(list.Items) == 0 {
		return nil
	}

	return list.Items
}

func (m *IngressControllerManager) findDaemonSets(ctx context.Context, clientset kubernetes.Interface, namespace, selector string) []appsv1.DaemonSet {
	var (
		list *appsv1.DaemonSetList
		err  error
	)

	if namespace == "*" || namespace == "" {
		list, err = clientset.AppsV1().DaemonSets("").List(ctx, metav1.ListOptions{LabelSelector: selector})
	} else {
		list, err = clientset.AppsV1().DaemonSets(namespace).List(ctx, metav1.ListOptions{LabelSelector: selector})
	}

	if err != nil || list == nil || len(list.Items) == 0 {
		return nil
	}

	return list.Items
}

func labelSelectorsForController(id string) []string {
	switch id {
	case "nginx":
		return []string{
			"app.kubernetes.io/name=ingress-nginx",
			"app=ingress-nginx",
			"app.kubernetes.io/component=controller",
			"microk8s-application=nginx-ingress-microk8s",
			"name=nginx-ingress-microk8s",
		}
	case "traefik":
		return []string{
			"app.kubernetes.io/name=traefik",
			"app.kubernetes.io/instance=traefik",
			"app=traefik",
			"app=traefik-ingress",
		}
	case "haproxy":
		return []string{
			"app.kubernetes.io/name=haproxy-ingress",
			"app=haproxy-ingress",
		}
	case "kong":
		return []string{
			"app.kubernetes.io/name=kong",
			"app=kong",
		}
	case "istio-gateway":
		return []string{
			"app=istio-ingressgateway",
			"istio=ingressgateway",
		}
	case "contour":
		return []string{
			"app.kubernetes.io/name=contour",
			"app=contour",
			"app.kubernetes.io/component=contour",
		}
	default:
		return nil
	}
}

func candidateNamespacesForController(id, defaultNamespace string) []string {
	seen := make(map[string]struct{})
	add := func(ns string) {
		if ns == "" {
			ns = "*"
		}
		if _, exists := seen[ns]; exists {
			return
		}
		seen[ns] = struct{}{}
	}

	add(defaultNamespace)

	switch id {
	case "nginx":
		add("ingress-nginx")
		add("ingress")
		add("nginx-gateway")
		add("kube-system")
	case "traefik":
		add("traefik")
		add("kube-system")
	case "haproxy":
		add("haproxy-ingress")
		add("kube-system")
	case "kong":
		add("kong")
		add("kube-system")
	case "istio-gateway":
		add("istio-system")
		add("istio-ingress")
	case "contour":
		add("projectcontour")
		add("contour")
		add("contour-system")
	}

	// Fallback to search cluster-wide
	add("*")

	var namespaces []string
	for ns := range seen {
		if ns == "*" {
			namespaces = append(namespaces, "")
			continue
		}
		namespaces = append(namespaces, ns)
	}

	return namespaces
}

func mapDeploymentToInstallation(item models.IngressControllerCatalogItem, dep appsv1.Deployment) models.IngressControllerInstallation {
	status := "Unknown"
	ready := dep.Status.ReadyReplicas
	replicas := dep.Status.Replicas

	conditions := make([]string, 0, len(dep.Status.Conditions))
	for _, c := range dep.Status.Conditions {
		conditions = append(conditions, fmt.Sprintf("%s=%s", c.Type, c.Status))
		if c.Type == appsv1.DeploymentAvailable && c.Status == "True" {
			status = "Available"
		}
	}

	if dep.Status.ReadyReplicas < dep.Status.Replicas {
		status = "Degraded"
	}

	return buildInstallationFromMeta(item, dep.ObjectMeta, status, replicas, ready, dep.Labels, conditions, dep.Spec.Template.Spec.Containers)
}

func mapDaemonSetToInstallation(item models.IngressControllerCatalogItem, ds appsv1.DaemonSet) models.IngressControllerInstallation {
	status := "Unknown"
	ready := ds.Status.NumberAvailable
	replicas := ds.Status.DesiredNumberScheduled

	if ready < replicas {
		status = "Degraded"
	} else if ready > 0 {
		status = "Available"
	}

	return buildInstallationFromMeta(item, ds.ObjectMeta, status, replicas, ready, ds.Labels, nil, ds.Spec.Template.Spec.Containers)
}

func buildInstallationFromMeta(
	item models.IngressControllerCatalogItem,
	meta metav1.ObjectMeta,
	status string,
	replicas, ready int32,
	labels map[string]string,
	conditions []string,
	containers []corev1.Container,
) models.IngressControllerInstallation {
	version := labels["app.kubernetes.io/version"]
	if version == "" {
		if meta.Annotations != nil {
			version = meta.Annotations["app.kubernetes.io/version"]
			if version == "" {
				version = meta.Annotations["kubectl.kubernetes.io/restartedAt"]
			}
		}
	}

	if version == "" && len(containers) > 0 {
		container := containers[0]
		version = container.Image
	}

	return models.IngressControllerInstallation{
		ID:           fmt.Sprintf("%s/%s/%s", meta.Namespace, meta.Name, item.ID),
		Name:         meta.Name,
		Namespace:    meta.Namespace,
		ControllerID: item.ID,
		Version:      version,
		Replicas:     replicas,
		Ready:      ready,
		Status:     status,
		Labels:     labels,
		Conditions: conditions,
		Notes:      item.Notes,
	}
}

// isIngressControllerService checks if a service name looks like an ingress controller service
func isIngressControllerService(name string) bool {
	name = strings.ToLower(name)
	patterns := []string{
		"ingress-nginx",
		"ingress-nginx-controller",
		"nginx-ingress",
		"traefik",
		"haproxy-ingress",
		"kong",
		"istio-ingressgateway",
		"istio-gateway",
	}
	for _, pattern := range patterns {
		if strings.Contains(name, pattern) {
			return true
		}
	}
	return false
}

// isIngressControllerName checks if a deployment/daemonset name looks like an ingress controller
func isIngressControllerName(name string) bool {
	name = strings.ToLower(name)
	if strings.HasPrefix(name, "nginx-ingress-") || strings.Contains(name, "ingress-nginx") || strings.Contains(name, "nginx-ingress") {
		return true
	}
	return strings.Contains(name, "traefik") ||
		strings.Contains(name, "haproxy-ingress") ||
		strings.Contains(name, "kong") ||
		strings.Contains(name, "istio-ingressgateway") ||
		strings.Contains(name, "istio-gateway") ||
		strings.Contains(name, "contour")
}


// findControllerByService tries to find the controller deployment/daemonset for a given service
func (m *IngressControllerManager) findControllerByService(ctx context.Context, clientset kubernetes.Interface, namespace, serviceName string) *models.IngressControllerInstallation {
	// Get service to find selector
	svc, err := clientset.CoreV1().Services(namespace).Get(ctx, serviceName, metav1.GetOptions{})
	if err != nil {
		return nil
	}

	// Try to find deployment with matching labels
	if len(svc.Spec.Selector) > 0 {
		selector := metav1.LabelSelector{MatchLabels: svc.Spec.Selector}
		selectorStr, err := metav1.LabelSelectorAsSelector(&selector)
		if err == nil {
			deployments, err := clientset.AppsV1().Deployments(namespace).List(ctx, metav1.ListOptions{
				LabelSelector: selectorStr.String(),
			})
			if err == nil && len(deployments.Items) > 0 {
				dep := deployments.Items[0]
				item, err := guessControllerFromName(serviceName)
				if err == nil && item != nil {
					inst := mapDeploymentToInstallation(*item, dep)
					return &inst
				}
			}

			// Try daemonsets
			daemonsets, err := clientset.AppsV1().DaemonSets(namespace).List(ctx, metav1.ListOptions{
				LabelSelector: selectorStr.String(),
			})
			if err == nil && len(daemonsets.Items) > 0 {
				ds := daemonsets.Items[0]
				item, err := guessControllerFromName(serviceName)
				if err == nil && item != nil {
					inst := mapDaemonSetToInstallation(*item, ds)
					return &inst
				}
			}
		}
	}

	// Fallback: try to find by name pattern
	name := strings.ToLower(serviceName)
	if strings.Contains(name, "ingress-nginx") || strings.Contains(name, "nginx-ingress") {
		// Search for nginx controller deployment/daemonset
		deployments, _ := clientset.AppsV1().Deployments(namespace).List(ctx, metav1.ListOptions{})
		for _, dep := range deployments.Items {
			depName := strings.ToLower(dep.Name)
			if strings.Contains(depName, "nginx") && strings.Contains(depName, "ingress") {
				item, err := findCatalogItem("nginx")
				if err == nil && item != nil {
					inst := mapDeploymentToInstallation(*item, dep)
					return &inst
				}
			}
		}
		
		// Also search daemonsets
		daemonsets, _ := clientset.AppsV1().DaemonSets(namespace).List(ctx, metav1.ListOptions{})
		for _, ds := range daemonsets.Items {
			dsName := strings.ToLower(ds.Name)
			if strings.Contains(dsName, "nginx") && strings.Contains(dsName, "ingress") {
				item, err := findCatalogItem("nginx")
				if err == nil && item != nil {
					inst := mapDaemonSetToInstallation(*item, ds)
					return &inst
				}
			}
		}
	}

	return nil
}

// guessControllerFromName tries to identify controller type from name
func guessControllerFromName(name string) (*models.IngressControllerCatalogItem, error) {
	name = strings.ToLower(name)
	
	if strings.Contains(name, "nginx") && (strings.Contains(name, "ingress") || strings.Contains(name, "controller")) {
		return findCatalogItem("nginx")
	}
	if strings.Contains(name, "traefik") {
		return findCatalogItem("traefik")
	}
	if strings.Contains(name, "haproxy") && strings.Contains(name, "ingress") {
		return findCatalogItem("haproxy")
	}
	if strings.Contains(name, "contour") {
		return findCatalogItem("contour")
	}
	if strings.Contains(name, "kong") {
		return findCatalogItem("kong")
	}
	if strings.Contains(name, "istio") && (strings.Contains(name, "gateway") || strings.Contains(name, "ingress")) {
		return findCatalogItem("istio-gateway")
	}
	
	return nil, fmt.Errorf("unknown controller type")
}

// restConfigGetter implements genericclioptions.RESTClientGetter using rest.Config
type restConfigGetter struct {
	restConfig *rest.Config
	namespace  string
}

func (r *restConfigGetter) ToRESTConfig() (*rest.Config, error) {
	return r.restConfig, nil
}

func (r *restConfigGetter) ToDiscoveryClient() (discovery.CachedDiscoveryInterface, error) {
	config, err := r.ToRESTConfig()
	if err != nil {
		return nil, err
	}
	discoveryClient, err := discovery.NewDiscoveryClientForConfig(config)
	if err != nil {
		return nil, err
	}
	return memory.NewMemCacheClient(discoveryClient), nil
}

func (r *restConfigGetter) ToRESTMapper() (apimeta.RESTMapper, error) {
	discoveryClient, err := r.ToDiscoveryClient()
	if err != nil {
		return nil, err
	}
	return restmapper.NewDeferredDiscoveryRESTMapper(discoveryClient), nil
}

func (r *restConfigGetter) ToRawKubeConfigLoader() clientcmd.ClientConfig {
	// Create a minimal kubeconfig from rest.Config
	config := api.NewConfig()
	config.Clusters["cluster"] = &api.Cluster{
		Server:                r.restConfig.Host,
		CertificateAuthority:  r.restConfig.CAFile,
		CertificateAuthorityData: r.restConfig.CAData,
	}
	config.Contexts["context"] = &api.Context{
		Cluster:  "cluster",
		AuthInfo: "user",
	}
	config.CurrentContext = "context"
	config.AuthInfos["user"] = &api.AuthInfo{
		ClientCertificate:     r.restConfig.CertFile,
		ClientCertificateData: r.restConfig.CertData,
		ClientKey:             r.restConfig.KeyFile,
		ClientKeyData:         r.restConfig.KeyData,
		Token:                 r.restConfig.BearerToken,
		TokenFile:             r.restConfig.BearerTokenFile,
		Username:              r.restConfig.Username,
		Password:              r.restConfig.Password,
	}
	overrides := &clientcmd.ConfigOverrides{
		Context: api.Context{
			Namespace: r.namespace,
		},
	}
	return clientcmd.NewDefaultClientConfig(*config, overrides)
}


