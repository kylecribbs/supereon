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
	"encoding/json"
	"fmt"
	"time"

	corev1 "k8s.io/api/core/v1"
	networkingv1 "k8s.io/api/networking/v1"
	"k8s.io/apimachinery/pkg/api/errors"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/apimachinery/pkg/runtime"
	"k8s.io/apimachinery/pkg/types"
	"k8s.io/client-go/tools/record"
	ctrl "sigs.k8s.io/controller-runtime"
	"sigs.k8s.io/controller-runtime/pkg/client"
	"sigs.k8s.io/controller-runtime/pkg/log"

	forgev1 "github.com/secureai-forge/operator/api/v1"
)

const (
	approvalFinalizer = "forge.sh/approval-request"
	approvedLibsCM    = "approved-libs"
)

// ApprovalRequestReconciler reconciles an ApprovalRequest object.
type ApprovalRequestReconciler struct {
	client.Client
	Scheme   *runtime.Scheme
	Recorder record.EventRecorder
}

// +kubebuilder:rbac:groups=forge.secureai-forge.io,resources=approvalrequests,verbs=get;list;watch;create;update;patch;delete
// +kubebuilder:rbac:groups=forge.secureai-forge.io,resources=approvalrequests/status,verbs=get;update;patch
// +kubebuilder:rbac:groups=forge.secureai-forge.io,resources=modelregistries,verbs=get;list;patch;update
// +kubebuilder:rbac:groups=core,resources=configmaps,verbs=get;list;create;update;patch;delete
// +kubebuilder:rbac:groups=core,resources=events,verbs=create;update;patch
// +kubebuilder:rbac:groups=networking.k8s.io,resources=networkpolicies,verbs=get;list;create;update;patch;delete

// Reconcile handles ApprovalRequest resources.
func (r *ApprovalRequestReconciler) Reconcile(ctx context.Context, req ctrl.Request) (ctrl.Result, error) {
	logger := log.FromContext(ctx)

	approval := &forgev1.ApprovalRequest{}
	if err := r.Get(ctx, req.NamespacedName, approval); err != nil {
		if errors.IsNotFound(err) {
			logger.Info("ApprovalRequest resource not found, ignoring delete event")
			return ctrl.Result{}, nil
		}
		logger.Error(err, "failed to get ApprovalRequest")
		return ctrl.Result{}, err
	}

	logger.Info("Reconciling ApprovalRequest",
		"approvalrequest", approval.Name,
		"type", approval.Spec.Type,
		"requestor", approval.Spec.Requestor,
		"resource", approval.Spec.Resource,
		"status", approval.Status.Status,
	)

	// Handle deletion - remove finalizer and clean up
	if approval.DeletionTimestamp != nil && !approval.DeletionTimestamp.IsZero() {
		return r.handleDeletion(ctx, approval)
	}

	// Add finalizer if not present
	if !containsString(approval.Finalizers, approvalFinalizer) {
		approval.Finalizers = append(approval.Finalizers, approvalFinalizer)
		if err := r.Update(ctx, approval); err != nil {
			logger.Error(err, "failed to add finalizer")
			return ctrl.Result{}, err
		}
		return ctrl.Result{Requeue: true}, nil
	}

	// Handle initial creation - set status to pending if not set
	if approval.Status.Status == "" {
		approval.Status.Status = "pending"
		if err := r.Status().Update(ctx, approval); err != nil {
			logger.Error(err, "failed to set initial pending status")
			return ctrl.Result{}, err
		}

		logger.Info("Approval request created, notifying reviewers",
			"type", approval.Spec.Type,
			"requestor", approval.Spec.Requestor,
			"resource", approval.Spec.Resource,
		)

		return ctrl.Result{RequeueAfter: 1 * time.Minute}, nil
	}

	// Handle approved status - take downstream actions
	if approval.Status.Status == "approved" {
		logger.Info("Approval granted, taking action",
			"type", approval.Spec.Type,
			"resource", approval.Spec.Resource,
			"reviewedBy", approval.Status.ReviewedBy,
		)

		switch approval.Spec.Type {
		case "library":
			if err := r.handleLibraryApproval(ctx, approval); err != nil {
				logger.Error(err, "failed to handle library approval")
				r.Recorder.Event(approval, corev1.EventTypeWarning, "ApprovalFailed",
					fmt.Sprintf("Library approval action failed: %v", err))
				return ctrl.Result{}, err
			}
		case "model":
			if err := r.handleModelApproval(ctx, approval); err != nil {
				logger.Error(err, "failed to handle model approval")
				r.Recorder.Event(approval, corev1.EventTypeWarning, "ApprovalFailed",
					fmt.Sprintf("Model approval action failed: %v", err))
				return ctrl.Result{}, err
			}
		case "egress":
			if err := r.handleEgressApproval(ctx, approval); err != nil {
				logger.Error(err, "failed to handle egress approval")
				r.Recorder.Event(approval, corev1.EventTypeWarning, "ApprovalFailed",
					fmt.Sprintf("Egress approval action failed: %v", err))
				return ctrl.Result{}, err
			}
		default:
			logger.Info("Unknown approval type, no downstream action taken", "type", approval.Spec.Type)
		}

		r.Recorder.Event(approval, corev1.EventTypeNormal, "Approved",
			fmt.Sprintf("Approval request %s approved by %s", approval.Name, approval.Status.ReviewedBy))
	}

	// Handle denied status
	if approval.Status.Status == "denied" {
		logger.Info("Approval denied",
			"type", approval.Spec.Type,
			"resource", approval.Spec.Resource,
			"decision", approval.Status.Decision,
		)

		reason := approval.Status.Decision
		if reason == "" {
			reason = "No reason provided"
		}
		r.Recorder.Event(approval, corev1.EventTypeWarning, "Denied",
			fmt.Sprintf("Approval request %s denied by %s: %s", approval.Name, approval.Status.ReviewedBy, reason))
	}

	return ctrl.Result{}, nil
}

// handleDeletion cleans up resources associated with the ApprovalRequest.
func (r *ApprovalRequestReconciler) handleDeletion(ctx context.Context, approval *forgev1.ApprovalRequest) (ctrl.Result, error) {
	logger := log.FromContext(ctx)

	if !containsString(approval.Finalizers, approvalFinalizer) {
		return ctrl.Result{}, nil
	}

	logger.Info("Cleaning up resources for ApprovalRequest", "approvalrequest", approval.Name)

	// Remove finalizer
	approval.Finalizers = removeString(approval.Finalizers, approvalFinalizer)
	if err := r.Update(ctx, approval); err != nil {
		logger.Error(err, "failed to remove finalizer")
		return ctrl.Result{}, err
	}

	return ctrl.Result{}, nil
}

// handleLibraryApproval creates or updates the approved-libs ConfigMap with the approved library.
func (r *ApprovalRequestReconciler) handleLibraryApproval(ctx context.Context, approval *forgev1.ApprovalRequest) error {
	logger := log.FromContext(ctx)

	cm := &corev1.ConfigMap{}
	err := r.Get(ctx, types.NamespacedName{Name: approvedLibsCM, Namespace: approval.Namespace}, cm)
	if err != nil {
		if !errors.IsNotFound(err) {
			return fmt.Errorf("failed to get approved-libs ConfigMap: %w", err)
		}
		// Create new ConfigMap
		cm = &corev1.ConfigMap{
			ObjectMeta: metav1.ObjectMeta{
				Name:      approvedLibsCM,
				Namespace: approval.Namespace,
				Labels: map[string]string{
					"app.kubernetes.io/managed-by": "forge-operator",
					"forge.secureai-forge.io/kind": "approved-libraries",
				},
			},
			Data: map[string]string{
				"libraries.json": "[]",
			},
		}
	}

	// Parse existing libraries
	var libraries []map[string]interface{}
	if data, ok := cm.Data["libraries.json"]; ok && data != "" {
		if err := json.Unmarshal([]byte(data), &libraries); err != nil {
			libraries = []map[string]interface{}{}
		}
	}

	// Add new library entry
	entry := map[string]interface{}{
		"resource":   approval.Spec.Resource,
		"requestor":  approval.Spec.Requestor,
		"approvedBy": approval.Status.ReviewedBy,
		"approvedAt": time.Now().UTC().Format(time.RFC3339),
		"reason":     approval.Spec.Reason,
		"environment": approval.Spec.Environment,
	}
	libraries = append(libraries, entry)

	// Marshal back
	data, err := json.Marshal(libraries)
	if err != nil {
		return fmt.Errorf("failed to marshal library entries: %w", err)
	}

	if cm.Data == nil {
		cm.Data = make(map[string]string)
	}
	cm.Data["libraries.json"] = string(data)

	if cm.ResourceVersion == "" {
		if err := r.Create(ctx, cm); err != nil {
			return fmt.Errorf("failed to create approved-libs ConfigMap: %w", err)
		}
		logger.Info("Created approved-libs ConfigMap with new library entry", "resource", approval.Spec.Resource)
	} else {
		if err := r.Update(ctx, cm); err != nil {
			return fmt.Errorf("failed to update approved-libs ConfigMap: %w", err)
		}
		logger.Info("Updated approved-libs ConfigMap with new library entry", "resource", approval.Spec.Resource)
	}

	return nil
}

// handleModelApproval patches the ModelRegistry to add the approved model entry.
func (r *ApprovalRequestReconciler) handleModelApproval(ctx context.Context, approval *forgev1.ApprovalRequest) error {
	logger := log.FromContext(ctx)

	// List ModelRegistry CRs in the namespace
	registryList := &forgev1.ModelRegistryList{}
	if err := r.List(ctx, registryList, client.InNamespace(approval.Namespace)); err != nil {
		return fmt.Errorf("failed to list ModelRegistry resources: %w", err)
	}

	if len(registryList.Items) == 0 {
		logger.Info("No ModelRegistry found in namespace, cannot add model entry")
		return nil
	}

	// Use the first ModelRegistry
	registry := &registryList.Items[0]

	// Determine target environment
	env := approval.Spec.Environment
	if env == "" {
		env = "default"
	}

	// Create a new model entry from the approval request
	newModel := forgev1.ModelEntry{
		Name:       approval.Spec.Resource,
		Provider:   "openai", // default provider, can be refined
		ModelID:    approval.Spec.Resource,
		Enabled:    true,
		ApprovedBy: approval.Status.ReviewedBy,
		ApprovedAt: time.Now().UTC().Format(time.RFC3339),
	}

	// Add the model entry to the target environment
	if registry.Spec.Environments == nil {
		registry.Spec.Environments = make(map[string]forgev1.EnvironmentModels)
	}

	envModels, exists := registry.Spec.Environments[env]
	if !exists {
		envModels = forgev1.EnvironmentModels{
			Models: []forgev1.ModelEntry{},
		}
	}
	envModels.Models = append(envModels.Models, newModel)
	registry.Spec.Environments[env] = envModels

	if err := r.Update(ctx, registry); err != nil {
		return fmt.Errorf("failed to update ModelRegistry with new model: %w", err)
	}

	logger.Info("Added approved model to ModelRegistry",
		"model", approval.Spec.Resource,
		"environment", env,
		"registry", registry.Name,
	)

	return nil
}

// handleEgressApproval creates a NetworkPolicy allowing the approved egress.
func (r *ApprovalRequestReconciler) handleEgressApproval(ctx context.Context, approval *forgev1.ApprovalRequest) error {
	logger := log.FromContext(ctx)

	npName := fmt.Sprintf("egress-%s", approval.Name)
	np := &networkingv1.NetworkPolicy{
		ObjectMeta: metav1.ObjectMeta{
			Name:      npName,
			Namespace: approval.Namespace,
			Labels: map[string]string{
				"app.kubernetes.io/managed-by":      "forge-operator",
				"forge.secureai-forge.io/kind":       "approved-egress",
				"forge.secureai-forge.io/approval":   approval.Name,
			},
		},
		Spec: networkingv1.NetworkPolicySpec{
			PodSelector: metav1.LabelSelector{},
			PolicyTypes: []networkingv1.PolicyType{networkingv1.PolicyTypeEgress},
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
	if err := r.Get(ctx, types.NamespacedName{Name: npName, Namespace: approval.Namespace}, existing); err != nil {
		if !errors.IsNotFound(err) {
			return fmt.Errorf("failed to check existing NetworkPolicy: %w", err)
		}
		if err := r.Create(ctx, np); err != nil {
			return fmt.Errorf("failed to create egress NetworkPolicy: %w", err)
		}
		logger.Info("Created egress NetworkPolicy", "networkpolicy", npName)
	} else {
		// Update existing policy annotations/labels
		existing.Labels = np.Labels
		existing.Spec = np.Spec
		if err := r.Update(ctx, existing); err != nil {
			return fmt.Errorf("failed to update egress NetworkPolicy: %w", err)
		}
		logger.Info("Updated egress NetworkPolicy", "networkpolicy", npName)
	}

	return nil
}

// SetupWithManager sets up the controller with the Manager.
func (r *ApprovalRequestReconciler) SetupWithManager(mgr ctrl.Manager) error {
	r.Recorder = mgr.GetEventRecorderFor("approvalrequest-controller")
	return ctrl.NewControllerManagedBy(mgr).
		For(&forgev1.ApprovalRequest{}).
		Owns(&corev1.ConfigMap{}).
		Owns(&networkingv1.NetworkPolicy{}).
		Named("approvalrequest").
		Complete(r)
}

// Helper functions for string slices
func containsString(slice []string, s string) bool {
	for _, item := range slice {
		if item == s {
			return true
		}
	}
	return false
}

func removeString(slice []string, s string) []string {
	result := make([]string, 0, len(slice))
	for _, item := range slice {
		if item != s {
			result = append(result, item)
		}
	}
	return result
}
