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

// AppReconciler reconciles an App object.
type AppReconciler struct {
	client.Client
	Scheme *runtime.Scheme
}

// +kubebuilder:rbac:groups=forge.secureai-forge.io,resources=apps,verbs=get;list;watch;create;update;patch;delete
// +kubebuilder:rbac:groups=forge.secureai-forge.io,resources=apps/status,verbs=get;update;patch
// +kubebuilder:rbac:groups=forge.secureai-forge.io,resources=apps/finalizers,verbs=update
// +kubebuilder:rbac:groups=core,resources=namespaces,verbs=get;list;create;delete
// +kubebuilder:rbac:groups=core,resources=resourcequotas,verbs=get;list;create;update;delete
// +kubebuilder:rbac:groups=networking.k8s.io,resources=networkpolicies,verbs=get;list;create;update;delete

// Reconcile handles App resources.
func (r *AppReconciler) Reconcile(ctx context.Context, req ctrl.Request) (ctrl.Result, error) {
	logger := log.FromContext(ctx)

	app := &forgev1.App{}
	if err := r.Get(ctx, req.NamespacedName, app); err != nil {
		if errors.IsNotFound(err) {
			logger.Info("App resource not found, ignoring delete event")
			return ctrl.Result{}, nil
		}
		logger.Error(err, "failed to get App")
		return ctrl.Result{}, err
	}

	logger.Info("Reconciling App",
		"app", app.Name,
		"language", app.Spec.Language,
		"environment", app.Spec.Environment,
	)

	// Handle deletion
	if app.DeletionTimestamp != nil && !app.DeletionTimestamp.IsZero() {
		return r.handleDelete(ctx, app)
	}

	// Ensure namespace exists
	nsName := fmt.Sprintf("forge-%s-%s", app.Name, app.Spec.Environment)
	ns := &corev1.Namespace{}
	if err := r.Get(ctx, types.NamespacedName{Name: nsName}, ns); err != nil {
		if !errors.IsNotFound(err) {
			logger.Error(err, "failed to get namespace")
			return ctrl.Result{}, err
		}
		ns = &corev1.Namespace{
			ObjectMeta: metav1.ObjectMeta{
				Name:   nsName,
				Labels: map[string]string{
					"app.kubernetes.io/name":       app.Name,
					"app.kubernetes.io/managed-by": "forge-operator",
					"forge.secureai-forge.io/environment": app.Spec.Environment,
				},
			},
		}
		if err := r.Create(ctx, ns); err != nil {
			logger.Error(err, "failed to create namespace")
			return ctrl.Result{}, err
		}
		logger.Info("Created namespace", "namespace", nsName)
	}

	// Set up resource quota
	if err := r.ensureResourceQuota(ctx, app, nsName); err != nil {
		return ctrl.Result{}, err
	}

	// Set up network policies
	if err := r.ensureNetworkPolicies(ctx, app, nsName); err != nil {
		return ctrl.Result{}, err
	}

	// Update status
	app.Status.Phase = "provisioned"
	app.Status.Namespace = nsName
	app.Status.LastDeployedAt = time.Now().UTC().Format(time.RFC3339)
	if app.Spec.Impact == "high" || app.Spec.Impact == "moderate" {
		app.Status.ComplianceStatus = "compliant"
	} else {
		app.Status.ComplianceStatus = "low-risk"
	}
	app.Status.Conditions = append(app.Status.Conditions, forgev1.AppCondition{
		Type:               "Provisioned",
		Status:             "True",
		LastTransitionTime: time.Now().UTC().Format(time.RFC3339),
		Reason:             "NamespaceProvisioned",
		Message:            "App namespace and policies have been provisioned",
	})

	if err := r.Status().Update(ctx, app); err != nil {
		logger.Error(err, "failed to update App status")
		return ctrl.Result{}, err
	}

	return ctrl.Result{RequeueAfter: 5 * time.Minute}, nil
}

func (r *AppReconciler) handleDelete(ctx context.Context, app *forgev1.App) (ctrl.Result, error) {
	logger := log.FromContext(ctx)
	logger.Info("Cleaning up App", "app", app.Name)

	nsName := fmt.Sprintf("forge-%s-%s", app.Name, app.Spec.Environment)
	ns := &corev1.Namespace{}
	if err := r.Get(ctx, types.NamespacedName{Name: nsName}, ns); err != nil {
		if errors.IsNotFound(err) {
			return ctrl.Result{}, nil
		}
		logger.Error(err, "failed to get namespace for cleanup")
		return ctrl.Result{}, err
	}

	if err := r.Delete(ctx, ns); err != nil {
		if !errors.IsNotFound(err) {
			logger.Error(err, "failed to delete namespace")
			return ctrl.Result{}, err
		}
	}

	logger.Info("Cleaned up App resources", "namespace", nsName)
	return ctrl.Result{}, nil
}

func (r *AppReconciler) ensureResourceQuota(ctx context.Context, app *forgev1.App, nsName string) error {
	logger := log.FromContext(ctx)

	quota := &corev1.ResourceQuota{
		ObjectMeta: metav1.ObjectMeta{
			Name:      fmt.Sprintf("forge-quota-%s", app.Name),
			Namespace: nsName,
			Labels: map[string]string{
				"app.kubernetes.io/managed-by": "forge-operator",
				"app.kubernetes.io/name":       app.Name,
			},
		},
		Spec: corev1.ResourceQuotaSpec{
			Hard: corev1.ResourceList{
				corev1.ResourceCPU:    resource.MustParse("4"),
				corev1.ResourceMemory: resource.MustParse("8Gi"),
			},
		},
	}

	if app.Spec.Resources.CPU != "" {
		quota.Spec.Hard[corev1.ResourceCPU] = resource.MustParse(app.Spec.Resources.CPU)
	}
	if app.Spec.Resources.Memory != "" {
		quota.Spec.Hard[corev1.ResourceMemory] = resource.MustParse(app.Spec.Resources.Memory)
	}

	existing := &corev1.ResourceQuota{}
	if err := r.Get(ctx, types.NamespacedName{Name: quota.Name, Namespace: nsName}, existing); err != nil {
		if !errors.IsNotFound(err) {
			return err
		}
		if err := r.Create(ctx, quota); err != nil {
			return err
		}
		logger.Info("Created resource quota", "namespace", nsName)
		return nil
	}

	existing.Spec.Hard = quota.Spec.Hard
	if err := r.Update(ctx, existing); err != nil {
		return err
	}
	logger.Info("Updated resource quota", "namespace", nsName)
	return nil
}

func (r *AppReconciler) ensureNetworkPolicies(ctx context.Context, app *forgev1.App, nsName string) error {
	logger := log.FromContext(ctx)

	// Default deny ingress/egress
	denyAll := &networkingv1.NetworkPolicy{
		ObjectMeta: metav1.ObjectMeta{
			Name:      fmt.Sprintf("forge-deny-%s", app.Name),
			Namespace: nsName,
			Labels: map[string]string{
				"app.kubernetes.io/managed-by": "forge-operator",
				"app.kubernetes.io/name":       app.Name,
			},
		},
		Spec: networkingv1.NetworkPolicySpec{
			PodSelector: metav1.LabelSelector{},
			PolicyTypes: []networkingv1.PolicyType{
				networkingv1.PolicyTypeIngress,
				networkingv1.PolicyTypeEgress,
			},
		},
	}

	existing := &networkingv1.NetworkPolicy{}
	if err := r.Get(ctx, types.NamespacedName{Name: denyAll.Name, Namespace: nsName}, existing); err != nil {
		if !errors.IsNotFound(err) {
			return err
		}
		if err := r.Create(ctx, denyAll); err != nil {
			return err
		}
		logger.Info("Created default deny network policy", "namespace", nsName)
	}

	// Allow ingress if networking.ingress is true
	if app.Spec.Networking.Ingress {
		ingressPolicy := &networkingv1.NetworkPolicy{
			ObjectMeta: metav1.ObjectMeta{
				Name:      fmt.Sprintf("forge-ingress-%s", app.Name),
				Namespace: nsName,
				Labels: map[string]string{
					"app.kubernetes.io/managed-by": "forge-operator",
					"app.kubernetes.io/name":       app.Name,
				},
			},
			Spec: networkingv1.NetworkPolicySpec{
				PodSelector: metav1.LabelSelector{
					MatchLabels: map[string]string{
						"app.kubernetes.io/name": app.Name,
					},
				},
				Ingress: []networkingv1.NetworkPolicyIngressRule{
					{
						From: []networkingv1.NetworkPolicyPeer{
							{
								IPBlock: &networkingv1.IPBlock{
									CIDR: "0.0.0.0/0",
								},
							},
						},
					},
				},
				PolicyTypes: []networkingv1.PolicyType{networkingv1.PolicyTypeIngress},
			},
		}

		existingIngress := &networkingv1.NetworkPolicy{}
		if err := r.Get(ctx, types.NamespacedName{Name: ingressPolicy.Name, Namespace: nsName}, existingIngress); err != nil {
			if !errors.IsNotFound(err) {
				return err
			}
			if err := r.Create(ctx, ingressPolicy); err != nil {
				return err
			}
			logger.Info("Created ingress network policy", "namespace", nsName)
		}
	}

	// Allow DNS egress
	dnsEgress := &networkingv1.NetworkPolicy{
		ObjectMeta: metav1.ObjectMeta{
			Name:      fmt.Sprintf("forge-dns-%s", app.Name),
			Namespace: nsName,
			Labels: map[string]string{
				"app.kubernetes.io/managed-by": "forge-operator",
				"app.kubernetes.io/name":       app.Name,
			},
		},
		Spec: networkingv1.NetworkPolicySpec{
			PodSelector: metav1.LabelSelector{},
			Egress: []networkingv1.NetworkPolicyEgressRule{
				{
					To: []networkingv1.NetworkPolicyPeer{
						{
							NamespaceSelector: &metav1.LabelSelector{},
						},
					},
					Ports: []networkingv1.NetworkPolicyPort{
						{
							Protocol: ptr.To(corev1.ProtocolUDP),
							Port:     ptr.To(intstr.FromInt(53)),
						},
					},
				},
			},
			PolicyTypes: []networkingv1.PolicyType{networkingv1.PolicyTypeEgress},
		},
	}

	existingDNS := &networkingv1.NetworkPolicy{}
	if err := r.Get(ctx, types.NamespacedName{Name: dnsEgress.Name, Namespace: nsName}, existingDNS); err != nil {
		if !errors.IsNotFound(err) {
			return err
		}
		if err := r.Create(ctx, dnsEgress); err != nil {
			return err
		}
		logger.Info("Created DNS egress network policy", "namespace", nsName)
	}

	return nil
}

// SetupWithManager sets up the controller with the Manager.
func (r *AppReconciler) SetupWithManager(mgr ctrl.Manager) error {
	return ctrl.NewControllerManagedBy(mgr).
		For(&forgev1.App{}).
		Owns(&corev1.Namespace{}).
		Owns(&corev1.ResourceQuota{}).
		Owns(&networkingv1.NetworkPolicy{}).
		Named("app").
		Complete(r)
}
