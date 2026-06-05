/*
Copyright 2025 SecureAI Forge.

Licensed under the Apache License, Version 2.0 (the "License");
you may not use this file except in compliance with the License.
You may obtain a copy of the License at

    http://www.apache.org/licenses/LICENSE-2.0

Unless required by applicable law or agreed to in writing, software
distributed under the License is distributed on an "AS IS" BASIS,
WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
See the License for the specific language governing permissions and
limitations under the License.
*/

package controller

import (
	"context"
	"fmt"
	"time"

	appsv1 "k8s.io/api/apps/v1"
	corev1 "k8s.io/api/core/v1"
	networkingv1 "k8s.io/api/networking/v1"
	"k8s.io/apimachinery/pkg/api/errors"
	"k8s.io/apimachinery/pkg/api/resource"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/apimachinery/pkg/runtime"
	"k8s.io/apimachinery/pkg/types"
	"k8s.io/apimachinery/pkg/util/intstr"
	"k8s.io/utils/ptr"
	ctrl "sigs.k8s.io/controller-runtime"
	"sigs.k8s.io/controller-runtime/pkg/client"
	"sigs.k8s.io/controller-runtime/pkg/log"

	forgev1 "github.com/secureai-forge/operator/api/v1"
)

// ForgeDeploymentReconciler reconciles a ForgeDeployment object.
type ForgeDeploymentReconciler struct {
	client.Client
	Scheme *runtime.Scheme
}

// +kubebuilder:rbac:groups=forge.secureai-forge.io,resources=forgedeployments,verbs=get;list;watch;create;update;patch;delete
// +kubebuilder:rbac:groups=forge.secureai-forge.io,resources=forgedeployments/status,verbs=get;update;patch
// +kubebuilder:rbac:groups=apps,resources=deployments,verbs=get;list;create;update;patch;delete
// +kubebuilder:rbac:groups=core,resources=services,verbs=get;list;create;update;patch;delete
// +kubebuilder:rbac:groups=networking.k8s.io,resources=networkpolicies,verbs=get;list;create;update;delete
// +kubebuilder:rbac:groups=core,resources=pods,verbs=get;list

// Reconcile handles ForgeDeployment resources.
func (r *ForgeDeploymentReconciler) Reconcile(ctx context.Context, req ctrl.Request) (ctrl.Result, error) {
	logger := log.FromContext(ctx)

	deploy := &forgev1.ForgeDeployment{}
	if err := r.Get(ctx, req.NamespacedName, deploy); err != nil {
		if errors.IsNotFound(err) {
			logger.Info("ForgeDeployment resource not found, ignoring delete event")
			return ctrl.Result{}, nil
		}
		logger.Error(err, "failed to get ForgeDeployment")
		return ctrl.Result{}, err
	}

	logger.Info("Reconciling ForgeDeployment",
		"deployment", deploy.Name,
		"app", deploy.Spec.AppName,
		"environment", deploy.Spec.Environment,
		"image", fmt.Sprintf("%s:%s", deploy.Spec.Image, deploy.Spec.Tag),
	)

	// Handle deletion
	if deploy.DeletionTimestamp != nil && !deploy.DeletionTimestamp.IsZero() {
		return r.handleDelete(ctx, deploy)
	}

	// Determine target namespace
	targetNamespace := deploy.Spec.Namespace
	if targetNamespace == "" {
		targetNamespace = req.Namespace
	}

	// Create or update Kubernetes Deployment
	k8sDeploy, err := r.ensureDeployment(ctx, deploy, targetNamespace)
	if err != nil {
		logger.Error(err, "failed to ensure Deployment")
		return ctrl.Result{}, err
	}

	// Create Service
	if err := r.ensureService(ctx, deploy, targetNamespace); err != nil {
		logger.Error(err, "failed to ensure Service")
		return ctrl.Result{}, err
	}

	// Create NetworkPolicy
	if err := r.ensureNetworkPolicy(ctx, deploy, targetNamespace); err != nil {
		logger.Error(err, "failed to ensure NetworkPolicy")
		return ctrl.Result{}, err
	}

	// Update status
	deploy.Status.DeploymentID = fmt.Sprintf("%s-%s", deploy.Name, deploy.Spec.Environment)
	deploy.Status.Phase = "running"
	deploy.Status.URL = fmt.Sprintf("https://%s-%s.forge.svc.cluster.local", deploy.Spec.AppName, deploy.Spec.Environment)

	// Check if the deployment is actually healthy
	if k8sDeploy.Status.ReadyReplicas > 0 {
		deploy.Status.Healthy = true
	}

	if err := r.Status().Update(ctx, deploy); err != nil {
		logger.Error(err, "failed to update ForgeDeployment status")
		return ctrl.Result{}, err
	}

	return ctrl.Result{RequeueAfter: 30 * time.Second}, nil
}

func (r *ForgeDeploymentReconciler) handleDelete(ctx context.Context, deploy *forgev1.ForgeDeployment) (ctrl.Result, error) {
	logger := log.FromContext(ctx)
	logger.Info("Cleaning up ForgeDeployment", "deployment", deploy.Name)

	targetNamespace := deploy.Spec.Namespace
	if targetNamespace == "" {
		targetNamespace = deploy.Namespace
	}

	// Delete the Deployment
	k8sDeploy := &appsv1.Deployment{
		ObjectMeta: metav1.ObjectMeta{
			Name:      deploy.Name,
			Namespace: targetNamespace,
		},
	}
	if err := r.Delete(ctx, k8sDeploy); err != nil && !errors.IsNotFound(err) {
		logger.Error(err, "failed to delete Kubernetes Deployment")
		return ctrl.Result{}, err
	}

	// Delete the Service
	svc := &corev1.Service{
		ObjectMeta: metav1.ObjectMeta{
			Name:      deploy.Name,
			Namespace: targetNamespace,
		},
	}
	if err := r.Delete(ctx, svc); err != nil && !errors.IsNotFound(err) {
		logger.Error(err, "failed to delete Service")
		return ctrl.Result{}, err
	}

	return ctrl.Result{}, nil
}

func (r *ForgeDeploymentReconciler) ensureDeployment(ctx context.Context, deploy *forgev1.ForgeDeployment, namespace string) (*appsv1.Deployment, error) {
	logger := log.FromContext(ctx)

	labels := map[string]string{
		"app.kubernetes.io/name":       deploy.Spec.AppName,
		"app.kubernetes.io/managed-by": "forge-operator",
		"forge.secureai-forge.io/environment": deploy.Spec.Environment,
		"forge.secureai-forge.io/deployment":  deploy.Name,
	}

	replicas := deploy.Spec.Replicas
	if replicas < 1 {
		replicas = 1
	}

	container := corev1.Container{
		Name:  deploy.Spec.AppName,
		Image: fmt.Sprintf("%s:%s", deploy.Spec.Image, deploy.Spec.Tag),
		Ports: []corev1.ContainerPort{
			{
				ContainerPort: 8080,
				Protocol:      corev1.ProtocolTCP,
			},
		},
		ReadinessProbe: &corev1.Probe{
			ProbeHandler: corev1.ProbeHandler{
				HTTPGet: &corev1.HTTPGetAction{
					Path: "/healthz",
					Port: intstr.FromInt32(8080),
				},
			},
			InitialDelaySeconds: 5,
			PeriodSeconds:       10,
		},
		LivenessProbe: &corev1.Probe{
			ProbeHandler: corev1.ProbeHandler{
				HTTPGet: &corev1.HTTPGetAction{
					Path: "/healthz",
					Port: intstr.FromInt32(8080),
				},
			},
			InitialDelaySeconds: 15,
			PeriodSeconds:       20,
		},
	}

	// Set resource limits if specified
	if deploy.Spec.Resources.CPU != "" || deploy.Spec.Resources.Memory != "" {
		container.Resources = corev1.ResourceRequirements{
			Limits: corev1.ResourceList{},
			Requests: corev1.ResourceList{},
		}
		if deploy.Spec.Resources.CPU != "" {
			cpuLimit := resource.MustParse(deploy.Spec.Resources.CPU)
			container.Resources.Limits[corev1.ResourceCPU] = cpuLimit
			container.Resources.Requests[corev1.ResourceCPU] = cpuLimit
		}
		if deploy.Spec.Resources.Memory != "" {
			memLimit := resource.MustParse(deploy.Spec.Resources.Memory)
			container.Resources.Limits[corev1.ResourceMemory] = memLimit
			container.Resources.Requests[corev1.ResourceMemory] = memLimit
		}
	}

	desiredDeploy := &appsv1.Deployment{
		ObjectMeta: metav1.ObjectMeta{
			Name:      deploy.Name,
			Namespace: namespace,
			Labels:    labels,
		},
		Spec: appsv1.DeploymentSpec{
			Replicas: ptr.To(replicas),
			Selector: &metav1.LabelSelector{
				MatchLabels: map[string]string{
					"app.kubernetes.io/name": deploy.Spec.AppName,
				},
			},
			Template: corev1.PodTemplateSpec{
				ObjectMeta: metav1.ObjectMeta{
					Labels: labels,
				},
				Spec: corev1.PodSpec{
					Containers: []corev1.Container{container},
				},
			},
		},
	}

	existing := &appsv1.Deployment{}
	if err := r.Get(ctx, types.NamespacedName{Name: deploy.Name, Namespace: namespace}, existing); err != nil {
		if !errors.IsNotFound(err) {
			return nil, err
		}
		if err := r.Create(ctx, desiredDeploy); err != nil {
			return nil, err
		}
		logger.Info("Created Kubernetes Deployment", "deployment", deploy.Name, "namespace", namespace)
		return desiredDeploy, nil
	}

	// Update existing deployment
	existing.Spec.Replicas = desiredDeploy.Spec.Replicas
	existing.Spec.Template = desiredDeploy.Spec.Template
	existing.Labels = desiredDeploy.Labels
	if err := r.Update(ctx, existing); err != nil {
		return nil, err
	}
	logger.Info("Updated Kubernetes Deployment", "deployment", deploy.Name)

	return existing, nil
}

func (r *ForgeDeploymentReconciler) ensureService(ctx context.Context, deploy *forgev1.ForgeDeployment, namespace string) error {
	_ = log.FromContext(ctx)

	svc := &corev1.Service{
		ObjectMeta: metav1.ObjectMeta{
			Name:      deploy.Name,
			Namespace: namespace,
			Labels: map[string]string{
				"app.kubernetes.io/name":       deploy.Spec.AppName,
				"app.kubernetes.io/managed-by": "forge-operator",
			},
		},
		Spec: corev1.ServiceSpec{
			Selector: map[string]string{
				"app.kubernetes.io/name": deploy.Spec.AppName,
			},
			Ports: []corev1.ServicePort{
				{
					Protocol:   corev1.ProtocolTCP,
					Port:       80,
					TargetPort: intstr.FromInt32(8080),
				},
			},
			Type: corev1.ServiceTypeClusterIP,
		},
	}

	existing := &corev1.Service{}
	if err := r.Get(ctx, types.NamespacedName{Name: deploy.Name, Namespace: namespace}, existing); err != nil {
		if !errors.IsNotFound(err) {
			return err
		}
		return r.Create(ctx, svc)
	}

	existing.Spec.Ports = svc.Spec.Ports
	existing.Spec.Selector = svc.Spec.Selector
	existing.Labels = svc.Labels
	return r.Update(ctx, existing)
}

func (r *ForgeDeploymentReconciler) ensureNetworkPolicy(ctx context.Context, deploy *forgev1.ForgeDeployment, namespace string) error {
	_ = log.FromContext(ctx)

	policy := &networkingv1.NetworkPolicy{
		ObjectMeta: metav1.ObjectMeta{
			Name:      fmt.Sprintf("forge-deploy-%s", deploy.Name),
			Namespace: namespace,
			Labels: map[string]string{
				"app.kubernetes.io/managed-by": "forge-operator",
				"forge.secureai-forge.io/deployment": deploy.Name,
			},
		},
		Spec: networkingv1.NetworkPolicySpec{
			PodSelector: metav1.LabelSelector{
				MatchLabels: map[string]string{
					"app.kubernetes.io/name": deploy.Spec.AppName,
				},
			},
			PolicyTypes: []networkingv1.PolicyType{
				networkingv1.PolicyTypeIngress,
				networkingv1.PolicyTypeEgress,
			},
			Ingress: []networkingv1.NetworkPolicyIngressRule{
				{
					From: []networkingv1.NetworkPolicyPeer{
						{
							PodSelector: &metav1.LabelSelector{},
						},
					},
					Ports: []networkingv1.NetworkPolicyPort{
						{
							Protocol: ptr.To(corev1.ProtocolTCP),
							Port:     ptr.To(intstr.FromInt(8080)),
						},
					},
				},
			},
			Egress: []networkingv1.NetworkPolicyEgressRule{
				{
					To: []networkingv1.NetworkPolicyPeer{
						{
							IPBlock: &networkingv1.IPBlock{
								CIDR: "0.0.0.0/0",
							},
						},
					},
				},
			},
		},
	}

	existing := &networkingv1.NetworkPolicy{}
	if err := r.Get(ctx, types.NamespacedName{Name: policy.Name, Namespace: namespace}, existing); err != nil {
		if !errors.IsNotFound(err) {
			return err
		}
		return r.Create(ctx, policy)
	}

	existing.Spec = policy.Spec
	existing.Labels = policy.Labels
	return r.Update(ctx, existing)
}

// SetupWithManager sets up the controller with the Manager.
func (r *ForgeDeploymentReconciler) SetupWithManager(mgr ctrl.Manager) error {
	return ctrl.NewControllerManagedBy(mgr).
		For(&forgev1.ForgeDeployment{}).
		Owns(&appsv1.Deployment{}).
		Owns(&corev1.Service{}).
		Owns(&networkingv1.NetworkPolicy{}).
		Named("forgedeployment").
		Complete(r)
}
