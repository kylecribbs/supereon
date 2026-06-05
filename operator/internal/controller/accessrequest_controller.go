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

	rbacv1 "k8s.io/api/rbac/v1"
	"k8s.io/apimachinery/pkg/api/errors"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/apimachinery/pkg/runtime"
	"k8s.io/apimachinery/pkg/types"
	ctrl "sigs.k8s.io/controller-runtime"
	"sigs.k8s.io/controller-runtime/pkg/client"
	"sigs.k8s.io/controller-runtime/pkg/log"

	forgev1 "github.com/secureai-forge/operator/api/v1"
)

// AccessRequestReconciler reconciles an AccessRequest object.
type AccessRequestReconciler struct {
	client.Client
	Scheme *runtime.Scheme
}

// +kubebuilder:rbac:groups=forge.secureai-forge.io,resources=accessrequests,verbs=get;list;watch;create;update;patch;delete
// +kubebuilder:rbac:groups=forge.secureai-forge.io,resources=accessrequests/status,verbs=get;update;patch
// +kubebuilder:rbac:groups=rbac.authorization.k8s.io,resources=rolebindings,verbs=get;list;create;delete
// +kubebuilder:rbac:groups=rbac.authorization.k8s.io,resources=roles,verbs=get;list

// Reconcile handles AccessRequest resources.
func (r *AccessRequestReconciler) Reconcile(ctx context.Context, req ctrl.Request) (ctrl.Result, error) {
	logger := log.FromContext(ctx)

	accessReq := &forgev1.AccessRequest{}
	if err := r.Get(ctx, req.NamespacedName, accessReq); err != nil {
		if errors.IsNotFound(err) {
			logger.Info("AccessRequest resource not found, ignoring delete event")
			return ctrl.Result{}, nil
		}
		logger.Error(err, "failed to get AccessRequest")
		return ctrl.Result{}, err
	}

	logger.Info("Reconciling AccessRequest",
		"accessrequest", accessReq.Name,
		"user", accessReq.Spec.UserID,
		"namespace", accessReq.Spec.Namespace,
		"status", accessReq.Status.Status,
	)

	// Handle initial state - set to pending
	if accessReq.Status.Status == "" {
		accessReq.Status.Status = "pending"
		if err := r.Status().Update(ctx, accessReq); err != nil {
			logger.Error(err, "failed to set initial pending status")
			return ctrl.Result{}, err
		}
		return ctrl.Result{RequeueAfter: 10 * time.Second}, nil
	}

	// Handle approval
	if accessReq.Status.Status == "approved" {
		if err := r.createRoleBinding(ctx, accessReq); err != nil {
			logger.Error(err, "failed to create RoleBinding for approved access")
			return ctrl.Result{}, err
		}

		// Parse duration and set expiry
		duration, err := time.ParseDuration(accessReq.Spec.Duration)
		if err != nil {
			duration = 1 * time.Hour // default to 1 hour if parse fails
		}
		expiresAt := time.Now().UTC().Add(duration)
		accessReq.Status.ExpiresAt = expiresAt.Format(time.RFC3339)

		if err := r.Status().Update(ctx, accessReq); err != nil {
			logger.Error(err, "failed to update AccessRequest status with expiry")
			return ctrl.Result{}, err
		}

		logger.Info("Access granted, RoleBinding created",
			"user", accessReq.Spec.UserID,
			"namespace", accessReq.Spec.Namespace,
			"expiresAt", accessReq.Status.ExpiresAt,
		)

		// Requeue to check for expiration
		return ctrl.Result{RequeueAfter: duration}, nil
	}

	// Handle expiration check
	if accessReq.Status.Status == "approved" && accessReq.Status.ExpiresAt != "" {
		expiresAt, err := time.Parse(time.RFC3339, accessReq.Status.ExpiresAt)
		if err == nil && time.Now().UTC().After(expiresAt) {
			logger.Info("Access request has expired, revoking",
				"user", accessReq.Spec.UserID,
				"namespace", accessReq.Spec.Namespace,
			)

			if err := r.revokeRoleBinding(ctx, accessReq); err != nil {
				logger.Error(err, "failed to revoke RoleBinding")
				return ctrl.Result{}, err
			}

			accessReq.Status.Status = "expired"
			if err := r.Status().Update(ctx, accessReq); err != nil {
				logger.Error(err, "failed to update status to expired")
				return ctrl.Result{}, err
			}
		} else if err == nil {
			// Requeue at expiration time
			remaining := time.Until(expiresAt)
			return ctrl.Result{RequeueAfter: remaining}, nil
		}
	}

	// Handle denial
	if accessReq.Status.Status == "denied" {
		logger.Info("Access request was denied",
			"user", accessReq.Spec.UserID,
			"namespace", accessReq.Spec.Namespace,
		)
	}

	// Handle revocation
	if accessReq.Status.Status == "revoked" {
		if err := r.revokeRoleBinding(ctx, accessReq); err != nil {
			logger.Error(err, "failed to revoke RoleBinding")
			return ctrl.Result{}, err
		}
		logger.Info("Access revoked",
			"user", accessReq.Spec.UserID,
			"namespace", accessReq.Spec.Namespace,
		)
	}

	return ctrl.Result{}, nil
}

func (r *AccessRequestReconciler) createRoleBinding(ctx context.Context, accessReq *forgev1.AccessRequest) error {
	logger := log.FromContext(ctx)

	roleBindingName := fmt.Sprintf("forge-access-%s", accessReq.Name)
	roleBinding := &rbacv1.RoleBinding{
		ObjectMeta: metav1.ObjectMeta{
			Name:      roleBindingName,
			Namespace: accessReq.Spec.Namespace,
			Labels: map[string]string{
				"app.kubernetes.io/managed-by": "forge-operator",
				"forge.secureai-forge.io/access-request": accessReq.Name,
			},
		},
		Subjects: []rbacv1.Subject{
			{
				Kind:     "User",
				Name:     accessReq.Spec.UserID,
				APIGroup: "rbac.authorization.k8s.io",
			},
		},
		RoleRef: rbacv1.RoleRef{
			APIGroup: "rbac.authorization.k8s.io",
			Kind:     "ClusterRole",
			Name:     "view",
		},
	}

	existing := &rbacv1.RoleBinding{}
	if err := r.Get(ctx, types.NamespacedName{Name: roleBindingName, Namespace: accessReq.Spec.Namespace}, existing); err != nil {
		if !errors.IsNotFound(err) {
			return err
		}
		return r.Create(ctx, roleBinding)
	}

	logger.Info("RoleBinding already exists", "rolebinding", roleBindingName)
	return nil
}

func (r *AccessRequestReconciler) revokeRoleBinding(ctx context.Context, accessReq *forgev1.AccessRequest) error {
	roleBindingName := fmt.Sprintf("forge-access-%s", accessReq.Name)
	roleBinding := &rbacv1.RoleBinding{
		ObjectMeta: metav1.ObjectMeta{
			Name:      roleBindingName,
			Namespace: accessReq.Spec.Namespace,
		},
	}

	if err := r.Delete(ctx, roleBinding); err != nil {
		if errors.IsNotFound(err) {
			return nil
		}
		return err
	}

	return nil
}

// SetupWithManager sets up the controller with the Manager.
func (r *AccessRequestReconciler) SetupWithManager(mgr ctrl.Manager) error {
	return ctrl.NewControllerManagedBy(mgr).
		For(&forgev1.AccessRequest{}).
		Owns(&rbacv1.RoleBinding{}).
		Named("accessrequest").
		Complete(r)
}
