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
	"testing"

	corev1 "k8s.io/api/core/v1"
	networkingv1 "k8s.io/api/networking/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/apimachinery/pkg/runtime"
	"k8s.io/apimachinery/pkg/types"
	"k8s.io/client-go/tools/record"
	"sigs.k8s.io/controller-runtime/pkg/client"
	"sigs.k8s.io/controller-runtime/pkg/client/fake"
	"sigs.k8s.io/controller-runtime/pkg/reconcile"

	forgev1 "github.com/secureai-forge/operator/api/v1"
)

func newSchemeForApprovalTests() *runtime.Scheme {
	s := runtime.NewScheme()
	_ = corev1.AddToScheme(s)
	_ = networkingv1.AddToScheme(s)
	_ = forgev1.AddToScheme(s)
	return s
}

func newFakeClientForApproval(objs ...client.Object) *fake.ClientBuilder {
	s := newSchemeForApprovalTests()
	return fake.NewClientBuilder().
		WithScheme(s).
		WithObjects(objs...).
		WithStatusSubresource(&forgev1.ApprovalRequest{})
}

func TestApprovalRequestReconcile_Pending(t *testing.T) {
	s := newSchemeForApprovalTests()
	approval := &forgev1.ApprovalRequest{
		ObjectMeta: metav1.ObjectMeta{
			Name:      "test-approval",
			Namespace: "default",
		},
		Spec: forgev1.ApprovalRequestSpec{
			Type:      "library",
			Requestor: "test@user.com",
			Resource:  "fastapi==0.115.0",
			Reason:    "Need for API",
		},
	}

	client := newFakeClientForApproval(approval).Build()
	recorder := record.NewFakeRecorder(10)
	r := &ApprovalRequestReconciler{
		Client:   client,
		Scheme:   s,
		Recorder: recorder,
	}

	req := reconcile.Request{
		NamespacedName: types.NamespacedName{Name: "test-approval", Namespace: "default"},
	}

	// First reconcile: should add finalizer
	result, err := r.Reconcile(context.Background(), req)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if !result.Requeue {
		t.Errorf("expected requeue after finalizer addition")
	}

	// Verify finalizer was added
	updated := &forgev1.ApprovalRequest{}
	if err := client.Get(context.Background(), req.NamespacedName, updated); err != nil {
		t.Fatalf("failed to get updated approval: %v", err)
	}
	if !containsString(updated.Finalizers, approvalFinalizer) {
		t.Errorf("expected finalizer %s to be present", approvalFinalizer)
	}

	// Second reconcile: should set status to pending
	result, err = r.Reconcile(context.Background(), req)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if result.RequeueAfter == 0 {
		t.Errorf("expected requeue after setting pending status")
	}

	if err := client.Get(context.Background(), req.NamespacedName, updated); err != nil {
		t.Fatalf("failed to get updated approval: %v", err)
	}
	if updated.Status.Status != "pending" {
		t.Errorf("expected status 'pending', got '%s'", updated.Status.Status)
	}
}

func TestApprovalRequestReconcile_Approved_Library(t *testing.T) {
	s := newSchemeForApprovalTests()
	approval := &forgev1.ApprovalRequest{
		ObjectMeta: metav1.ObjectMeta{
			Name:      "lib-approval",
			Namespace: "default",
			Finalizers: []string{approvalFinalizer},
		},
		Spec: forgev1.ApprovalRequestSpec{
			Type:      "library",
			Requestor: "dev@user.com",
			Resource:  "requests==2.32.0",
			Reason:    "HTTP library needed",
		},
		Status: forgev1.ApprovalRequestStatus{
			Status:     "approved",
			ReviewedBy: "admin@user.com",
			Decision:   "Approved for development use",
		},
	}

	client := newFakeClientForApproval(approval).Build()
	recorder := record.NewFakeRecorder(10)
	r := &ApprovalRequestReconciler{
		Client:   client,
		Scheme:   s,
		Recorder: recorder,
	}

	req := reconcile.Request{
		NamespacedName: types.NamespacedName{Name: "lib-approval", Namespace: "default"},
	}

	result, err := r.Reconcile(context.Background(), req)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if result.Requeue {
		t.Errorf("expected no requeue after approved")
	}

	// Verify ConfigMap was created
	cm := &corev1.ConfigMap{}
	if err := client.Get(context.Background(), types.NamespacedName{Name: approvedLibsCM, Namespace: "default"}, cm); err != nil {
		t.Fatalf("failed to get approved-libs ConfigMap: %v", err)
	}

	var libraries []map[string]interface{}
	if err := json.Unmarshal([]byte(cm.Data["libraries.json"]), &libraries); err != nil {
		t.Fatalf("failed to parse libraries.json: %v", err)
	}
	if len(libraries) != 1 {
		t.Fatalf("expected 1 library entry, got %d", len(libraries))
	}
	if libraries[0]["resource"] != "requests==2.32.0" {
		t.Errorf("expected resource 'requests==2.32.0', got '%v'", libraries[0]["resource"])
	}
	if libraries[0]["approvedBy"] != "admin@user.com" {
		t.Errorf("expected approvedBy 'admin@user.com', got '%v'", libraries[0]["approvedBy"])
	}

	// Verify event was emitted
	fakeRecorder := recorder
	select {
	case event := <-fakeRecorder.Events:
		if event == "" {
			t.Errorf("expected non-empty event")
		}
	default:
		t.Errorf("expected event to be emitted")
	}
}

func TestApprovalRequestReconcile_Approved_Model(t *testing.T) {
	s := newSchemeForApprovalTests()
	registry := &forgev1.ModelRegistry{
		ObjectMeta: metav1.ObjectMeta{
			Name:      "test-registry",
			Namespace: "default",
		},
		Spec: forgev1.ModelRegistrySpec{
			Environments: map[string]forgev1.EnvironmentModels{
				"production": {
					Models: []forgev1.ModelEntry{},
				},
			},
		},
	}

	approval := &forgev1.ApprovalRequest{
		ObjectMeta: metav1.ObjectMeta{
			Name:      "model-approval",
			Namespace: "default",
			Finalizers: []string{approvalFinalizer},
		},
		Spec: forgev1.ApprovalRequestSpec{
			Type:        "model",
			Requestor:   "ml@user.com",
			Resource:    "gpt-4-turbo",
			Reason:      "New model needed",
			Environment: "production",
		},
		Status: forgev1.ApprovalRequestStatus{
			Status:     "approved",
			ReviewedBy: "admin@user.com",
		},
	}

	client := newFakeClientForApproval(approval, registry).Build()
	recorder := record.NewFakeRecorder(10)
	r := &ApprovalRequestReconciler{
		Client:   client,
		Scheme:   s,
		Recorder: recorder,
	}

	req := reconcile.Request{
		NamespacedName: types.NamespacedName{Name: "model-approval", Namespace: "default"},
	}

	result, err := r.Reconcile(context.Background(), req)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if result.Requeue {
		t.Errorf("expected no requeue after approved")
	}

	// Verify ModelRegistry was updated
	updated := &forgev1.ModelRegistry{}
	if err := client.Get(context.Background(), types.NamespacedName{Name: "test-registry", Namespace: "default"}, updated); err != nil {
		t.Fatalf("failed to get updated ModelRegistry: %v", err)
	}

	envModels, ok := updated.Spec.Environments["production"]
	if !ok {
		t.Fatalf("expected 'production' environment")
	}
	if len(envModels.Models) != 1 {
		t.Fatalf("expected 1 model in production, got %d", len(envModels.Models))
	}
	if envModels.Models[0].Name != "gpt-4-turbo" {
		t.Errorf("expected model name 'gpt-4-turbo', got '%s'", envModels.Models[0].Name)
	}
	if !envModels.Models[0].Enabled {
		t.Errorf("expected model to be enabled")
	}
}

func TestApprovalRequestReconcile_Approved_Egress(t *testing.T) {
	s := newSchemeForApprovalTests()
	approval := &forgev1.ApprovalRequest{
		ObjectMeta: metav1.ObjectMeta{
			Name:      "egress-approval",
			Namespace: "default",
			Finalizers: []string{approvalFinalizer},
		},
		Spec: forgev1.ApprovalRequestSpec{
			Type:      "egress",
			Requestor: "dev@user.com",
			Resource:  "api.external.com:443",
			Reason:    "Need to reach external API",
		},
		Status: forgev1.ApprovalRequestStatus{
			Status:     "approved",
			ReviewedBy: "admin@user.com",
		},
	}

	client := newFakeClientForApproval(approval).Build()
	recorder := record.NewFakeRecorder(10)
	r := &ApprovalRequestReconciler{
		Client:   client,
		Scheme:   s,
		Recorder: recorder,
	}

	req := reconcile.Request{
		NamespacedName: types.NamespacedName{Name: "egress-approval", Namespace: "default"},
	}

	result, err := r.Reconcile(context.Background(), req)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if result.Requeue {
		t.Errorf("expected no requeue after approved")
	}

	// Verify NetworkPolicy was created
	np := &networkingv1.NetworkPolicy{}
	if err := client.Get(context.Background(), types.NamespacedName{Name: "egress-egress-approval", Namespace: "default"}, np); err != nil {
		t.Fatalf("failed to get egress NetworkPolicy: %v", err)
	}

	if len(np.Spec.Egress) != 1 {
		t.Errorf("expected 1 egress rule, got %d", len(np.Spec.Egress))
	}
	if len(np.Spec.PolicyTypes) != 1 || np.Spec.PolicyTypes[0] != networkingv1.PolicyTypeEgress {
		t.Errorf("expected PolicyTypeEgress")
	}
}

func TestApprovalRequestReconcile_Denied(t *testing.T) {
	s := newSchemeForApprovalTests()
	approval := &forgev1.ApprovalRequest{
		ObjectMeta: metav1.ObjectMeta{
			Name:      "denied-approval",
			Namespace: "default",
			Finalizers: []string{approvalFinalizer},
		},
		Spec: forgev1.ApprovalRequestSpec{
			Type:      "library",
			Requestor: "dev@user.com",
			Resource:  "bad-lib==1.0.0",
		},
		Status: forgev1.ApprovalRequestStatus{
			Status:     "denied",
			ReviewedBy: "admin@user.com",
			Decision:   "Security review failed",
		},
	}

	client := newFakeClientForApproval(approval).Build()
	recorder := record.NewFakeRecorder(10)
	r := &ApprovalRequestReconciler{
		Client:   client,
		Scheme:   s,
		Recorder: recorder,
	}

	req := reconcile.Request{
		NamespacedName: types.NamespacedName{Name: "denied-approval", Namespace: "default"},
	}

	result, err := r.Reconcile(context.Background(), req)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if result.Requeue {
		t.Errorf("expected no requeue after denied")
	}

	// Verify event was emitted
	fakeRecorder := recorder
	select {
	case event := <-fakeRecorder.Events:
		if event == "" {
			t.Errorf("expected non-empty event")
		}
	default:
		t.Errorf("expected warning event to be emitted for denial")
	}
}

func TestApprovalRequestReconcile_Deletion(t *testing.T) {
	s := newSchemeForApprovalTests()
	now := metav1.Now()
	approval := &forgev1.ApprovalRequest{
		ObjectMeta: metav1.ObjectMeta{
			Name:              "delete-test",
			Namespace:         "default",
			Finalizers:        []string{approvalFinalizer},
			DeletionTimestamp: &now,
		},
		Spec: forgev1.ApprovalRequestSpec{
			Type:      "library",
			Requestor: "dev@user.com",
			Resource:  "test-lib",
		},
	}

	client := newFakeClientForApproval(approval).Build()
	recorder := record.NewFakeRecorder(10)
	r := &ApprovalRequestReconciler{
		Client:   client,
		Scheme:   s,
		Recorder: recorder,
	}

	req := reconcile.Request{
		NamespacedName: types.NamespacedName{Name: "delete-test", Namespace: "default"},
	}

	result, err := r.Reconcile(context.Background(), req)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if result.Requeue {
		t.Errorf("expected no requeue after deletion handling")
	}

	// After the finalizer is removed from a deletion-timestamped object,
	// the fake client auto-deletes the object (matching Kubernetes API behavior).
	// Verify the object is no longer found.
	updated := &forgev1.ApprovalRequest{}
	if err := client.Get(context.Background(), req.NamespacedName, updated); err == nil {
		t.Errorf("expected object to be deleted after finalizer removal")
	}
}

func TestApprovalRequestReconcile_NotFound(t *testing.T) {
	s := newSchemeForApprovalTests()
	client := newFakeClientForApproval().Build()
	recorder := record.NewFakeRecorder(10)
	r := &ApprovalRequestReconciler{
		Client:   client,
		Scheme:   s,
		Recorder: recorder,
	}

	req := reconcile.Request{
		NamespacedName: types.NamespacedName{Name: "nonexistent", Namespace: "default"},
	}

	result, err := r.Reconcile(context.Background(), req)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if result.Requeue {
		t.Errorf("expected no requeue for not-found resource")
	}
}

func TestApprovalRequestReconcile_Approved_NoModelRegistry(t *testing.T) {
	s := newSchemeForApprovalTests()
	approval := &forgev1.ApprovalRequest{
		ObjectMeta: metav1.ObjectMeta{
			Name:      "model-no-registry",
			Namespace: "default",
			Finalizers: []string{approvalFinalizer},
		},
		Spec: forgev1.ApprovalRequestSpec{
			Type:      "model",
			Requestor: "ml@user.com",
			Resource:  "test-model",
		},
		Status: forgev1.ApprovalRequestStatus{
			Status:     "approved",
			ReviewedBy: "admin@user.com",
		},
	}

	client := newFakeClientForApproval(approval).Build()
	recorder := record.NewFakeRecorder(10)
	r := &ApprovalRequestReconciler{
		Client:   client,
		Scheme:   s,
		Recorder: recorder,
	}

	req := reconcile.Request{
		NamespacedName: types.NamespacedName{Name: "model-no-registry", Namespace: "default"},
	}

	result, err := r.Reconcile(context.Background(), req)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if result.Requeue {
		t.Errorf("expected no requeue")
	}
}
