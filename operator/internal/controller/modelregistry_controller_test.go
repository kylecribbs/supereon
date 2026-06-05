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
	"testing"

	corev1 "k8s.io/api/core/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/apimachinery/pkg/runtime"
	"k8s.io/apimachinery/pkg/types"
	"sigs.k8s.io/controller-runtime/pkg/client"
	"sigs.k8s.io/controller-runtime/pkg/client/fake"
	"sigs.k8s.io/controller-runtime/pkg/reconcile"

	forgev1 "github.com/secureai-forge/operator/api/v1"
)

func newSchemeForModelRegistryTests() *runtime.Scheme {
	s := runtime.NewScheme()
	_ = corev1.AddToScheme(s)
	_ = forgev1.AddToScheme(s)
	return s
}

func newFakeClientForRegistry(objs ...client.Object) *fake.ClientBuilder {
	s := newSchemeForModelRegistryTests()
	return fake.NewClientBuilder().
		WithScheme(s).
		WithObjects(objs...).
		WithStatusSubresource(&forgev1.ModelRegistry{})
}

func TestModelRegistryReconcile_ValidEntries(t *testing.T) {
	s := newSchemeForModelRegistryTests()
	registry := &forgev1.ModelRegistry{
		ObjectMeta: metav1.ObjectMeta{
			Name:      "test-registry",
			Namespace: "default",
		},
		Spec: forgev1.ModelRegistrySpec{
			Environments: map[string]forgev1.EnvironmentModels{
				"development": {
					Models: []forgev1.ModelEntry{
						{
							Name:     "gpt-4",
							Provider: "openai",
							ModelID:  "gpt-4-turbo",
							Enabled:  true,
						},
						{
							Name:     "claude-3",
							Provider: "anthropic",
							ModelID:  "claude-3-sonnet-20240229",
							Enabled:  true,
						},
					},
				},
				"production": {
					Models: []forgev1.ModelEntry{
						{
							Name:     "gpt-4",
							Provider: "openai",
							ModelID:  "gpt-4-turbo",
							Enabled:  false,
						},
					},
				},
			},
		},
	}

	client := newFakeClientForRegistry(registry).Build()
	r := &ModelRegistryReconciler{
		Client: client,
		Scheme: s,
	}

	req := reconcile.Request{
		NamespacedName: types.NamespacedName{Name: "test-registry", Namespace: "default"},
	}

	result, err := r.Reconcile(context.Background(), req)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if result.RequeueAfter == 0 {
		t.Errorf("expected requeue after reconciliation")
	}

	// Verify status
	updated := &forgev1.ModelRegistry{}
	if err := client.Get(context.Background(), req.NamespacedName, updated); err != nil {
		t.Fatalf("failed to get updated registry: %v", err)
	}
	if !updated.Status.Ready {
		t.Errorf("expected Ready=true for valid entries")
	}
	if updated.Status.Models != 2 { // only 2 enabled (gpt-4 and claude-3 in development)
		t.Errorf("expected Models=2 (enabled models), got %d", updated.Status.Models)
	}

	// Verify conditions
	if len(updated.Status.Conditions) == 0 {
		t.Fatalf("expected conditions to be set")
	}
	readyCond := updated.Status.Conditions[len(updated.Status.Conditions)-1]
	if readyCond.Type != "Ready" || string(readyCond.Status) != "True" {
		t.Errorf("expected Ready=True condition, got %s=%s", readyCond.Type, readyCond.Status)
	}

	// Verify environment-specific ConfigMaps were created
	for _, envName := range []string{"development", "production"} {
		cm := &corev1.ConfigMap{}
		if err := client.Get(context.Background(), types.NamespacedName{
			Name:      "model-registry-" + envName,
			Namespace: "default",
		}, cm); err != nil {
			t.Fatalf("expected ConfigMap model-registry-%s to exist: %v", envName, err)
		}
		if _, ok := cm.Data["models.json"]; !ok {
			t.Errorf("expected models.json key in ConfigMap")
		}
	}
}

func TestModelRegistryReconcile_MissingName(t *testing.T) {
	s := newSchemeForModelRegistryTests()
	registry := &forgev1.ModelRegistry{
		ObjectMeta: metav1.ObjectMeta{
			Name:      "invalid-registry",
			Namespace: "default",
		},
		Spec: forgev1.ModelRegistrySpec{
			Environments: map[string]forgev1.EnvironmentModels{
				"test": {
					Models: []forgev1.ModelEntry{
						{
							Provider: "openai",
							Enabled:  true,
						},
					},
				},
			},
		},
	}

	client := newFakeClientForRegistry(registry).Build()
	r := &ModelRegistryReconciler{
		Client: client,
		Scheme: s,
	}

	req := reconcile.Request{
		NamespacedName: types.NamespacedName{Name: "invalid-registry", Namespace: "default"},
	}

	result, err := r.Reconcile(context.Background(), req)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if result.RequeueAfter == 0 {
		t.Errorf("expected requeue after reconciliation")
	}

	updated := &forgev1.ModelRegistry{}
	if err := client.Get(context.Background(), req.NamespacedName, updated); err != nil {
		t.Fatalf("failed to get updated registry: %v", err)
	}
	if updated.Status.Ready {
		t.Errorf("expected Ready=false for invalid entries")
	}

	// Verify validation error condition
	foundValidation := false
	for _, c := range updated.Status.Conditions {
		if c.Type == "ValidationError" {
			foundValidation = true
			break
		}
	}
	if !foundValidation {
		t.Errorf("expected ValidationError condition")
	}
}

func TestModelRegistryReconcile_MissingProvider(t *testing.T) {
	s := newSchemeForModelRegistryTests()
	registry := &forgev1.ModelRegistry{
		ObjectMeta: metav1.ObjectMeta{
			Name:      "no-provider",
			Namespace: "default",
		},
		Spec: forgev1.ModelRegistrySpec{
			Environments: map[string]forgev1.EnvironmentModels{
				"test": {
					Models: []forgev1.ModelEntry{
						{
							Name:    "test-model",
							Enabled: true,
						},
					},
				},
			},
		},
	}

	client := newFakeClientForRegistry(registry).Build()
	r := &ModelRegistryReconciler{
		Client: client,
		Scheme: s,
	}

	req := reconcile.Request{
		NamespacedName: types.NamespacedName{Name: "no-provider", Namespace: "default"},
	}

	result, err := r.Reconcile(context.Background(), req)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if result.RequeueAfter == 0 {
		t.Errorf("expected requeue after reconciliation")
	}

	updated := &forgev1.ModelRegistry{}
	if err := client.Get(context.Background(), req.NamespacedName, updated); err != nil {
		t.Fatalf("failed to get updated registry: %v", err)
	}
	if updated.Status.Ready {
		t.Errorf("expected Ready=false for missing provider")
	}
}

func TestModelRegistryReconcile_InvalidProvider(t *testing.T) {
	s := newSchemeForModelRegistryTests()
	registry := &forgev1.ModelRegistry{
		ObjectMeta: metav1.ObjectMeta{
			Name:      "bad-provider",
			Namespace: "default",
		},
		Spec: forgev1.ModelRegistrySpec{
			Environments: map[string]forgev1.EnvironmentModels{
				"test": {
					Models: []forgev1.ModelEntry{
						{
							Name:     "bad-model",
							Provider: "unsupported_provider",
							Enabled:  true,
						},
					},
				},
			},
		},
	}

	client := newFakeClientForRegistry(registry).Build()
	r := &ModelRegistryReconciler{
		Client: client,
		Scheme: s,
	}

	req := reconcile.Request{
		NamespacedName: types.NamespacedName{Name: "bad-provider", Namespace: "default"},
	}

	result, err := r.Reconcile(context.Background(), req)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if result.RequeueAfter == 0 {
		t.Errorf("expected requeue after reconciliation")
	}

	updated := &forgev1.ModelRegistry{}
	if err := client.Get(context.Background(), req.NamespacedName, updated); err != nil {
		t.Fatalf("failed to get updated registry: %v", err)
	}
	if updated.Status.Ready {
		t.Errorf("expected Ready=false for invalid provider")
	}
}

func TestModelRegistryReconcile_InvalidSHA256(t *testing.T) {
	s := newSchemeForModelRegistryTests()
	registry := &forgev1.ModelRegistry{
		ObjectMeta: metav1.ObjectMeta{
			Name:      "bad-sha256",
			Namespace: "default",
		},
		Spec: forgev1.ModelRegistrySpec{
			Environments: map[string]forgev1.EnvironmentModels{
				"test": {
					Models: []forgev1.ModelEntry{
						{
							Name:       "ollama-model",
							Provider:   "ollama",
							ModelID:    "llama3",
							Enabled:    true,
							HashSha256: "not-a-valid-sha256",
						},
					},
				},
			},
		},
	}

	client := newFakeClientForRegistry(registry).Build()
	r := &ModelRegistryReconciler{
		Client: client,
		Scheme: s,
	}

	req := reconcile.Request{
		NamespacedName: types.NamespacedName{Name: "bad-sha256", Namespace: "default"},
	}

	result, err := r.Reconcile(context.Background(), req)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if result.RequeueAfter == 0 {
		t.Errorf("expected requeue after reconciliation")
	}

	updated := &forgev1.ModelRegistry{}
	if err := client.Get(context.Background(), req.NamespacedName, updated); err != nil {
		t.Fatalf("failed to get updated registry: %v", err)
	}
	if updated.Status.Ready {
		t.Errorf("expected Ready=false for invalid SHA256")
	}

	// Verify validation error mentions SHA256
	foundSHA256Error := false
	for _, c := range updated.Status.Conditions {
		if c.Type == "ValidationError" {
			foundSHA256Error = true
			break
		}
	}
	if !foundSHA256Error {
		t.Errorf("expected ValidationError condition for bad SHA256")
	}
}

func TestModelRegistryReconcile_ValidSHA256(t *testing.T) {
	s := newSchemeForModelRegistryTests()
	registry := &forgev1.ModelRegistry{
		ObjectMeta: metav1.ObjectMeta{
			Name:      "good-sha256",
			Namespace: "default",
		},
		Spec: forgev1.ModelRegistrySpec{
			Environments: map[string]forgev1.EnvironmentModels{
				"test": {
					Models: []forgev1.ModelEntry{
						{
							Name:       "ollama-model",
							Provider:   "ollama",
							ModelID:    "llama3",
							Enabled:    true,
							HashSha256: "abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789",
						},
					},
				},
			},
		},
	}

	client := newFakeClientForRegistry(registry).Build()
	r := &ModelRegistryReconciler{
		Client: client,
		Scheme: s,
	}

	req := reconcile.Request{
		NamespacedName: types.NamespacedName{Name: "good-sha256", Namespace: "default"},
	}

	result, err := r.Reconcile(context.Background(), req)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if result.RequeueAfter == 0 {
		t.Errorf("expected requeue after reconciliation")
	}

	updated := &forgev1.ModelRegistry{}
	if err := client.Get(context.Background(), req.NamespacedName, updated); err != nil {
		t.Fatalf("failed to get updated registry: %v", err)
	}
	if !updated.Status.Ready {
		t.Errorf("expected Ready=true for valid SHA256")
	}
}

func TestModelRegistryReconcile_AzureOpenAI(t *testing.T) {
	s := newSchemeForModelRegistryTests()
	registry := &forgev1.ModelRegistry{
		ObjectMeta: metav1.ObjectMeta{
			Name:      "azure-registry",
			Namespace: "default",
		},
		Spec: forgev1.ModelRegistrySpec{
			Environments: map[string]forgev1.EnvironmentModels{
				"production": {
					Models: []forgev1.ModelEntry{
						{
							Name:     "gpt-4-azure",
							Provider: "azure_openai",
							ModelID:  "gpt-4",
							Enabled:  true,
						},
					},
				},
			},
		},
	}

	client := newFakeClientForRegistry(registry).Build()
	r := &ModelRegistryReconciler{
		Client: client,
		Scheme: s,
	}

	req := reconcile.Request{
		NamespacedName: types.NamespacedName{Name: "azure-registry", Namespace: "default"},
	}

	result, err := r.Reconcile(context.Background(), req)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if result.RequeueAfter == 0 {
		t.Errorf("expected requeue after reconciliation")
	}

	updated := &forgev1.ModelRegistry{}
	if err := client.Get(context.Background(), req.NamespacedName, updated); err != nil {
		t.Fatalf("failed to get updated registry: %v", err)
	}
	if !updated.Status.Ready {
		t.Errorf("expected Ready=true for azure_openai provider")
	}
}

func TestModelRegistryReconcile_NotFound(t *testing.T) {
	s := newSchemeForModelRegistryTests()
	client := newFakeClientForRegistry().Build()
	r := &ModelRegistryReconciler{
		Client: client,
		Scheme: s,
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

func TestValidateModelEntries(t *testing.T) {
	tests := []struct {
		name     string
		envs     map[string]forgev1.EnvironmentModels
		wantErrs int
	}{
		{
			name: "all valid",
			envs: map[string]forgev1.EnvironmentModels{
				"dev": {
					Models: []forgev1.ModelEntry{
						{Name: "m1", Provider: "openai", Enabled: true},
					},
				},
			},
			wantErrs: 0,
		},
		{
			name: "missing name",
			envs: map[string]forgev1.EnvironmentModels{
				"dev": {
					Models: []forgev1.ModelEntry{
						{Provider: "openai", Enabled: true},
					},
				},
			},
			wantErrs: 1,
		},
		{
			name: "missing provider",
			envs: map[string]forgev1.EnvironmentModels{
				"dev": {
					Models: []forgev1.ModelEntry{
						{Name: "m1", Enabled: true},
					},
				},
			},
			wantErrs: 1,
		},
		{
			name: "invalid provider",
			envs: map[string]forgev1.EnvironmentModels{
				"dev": {
					Models: []forgev1.ModelEntry{
						{Name: "m1", Provider: "bad_provider", Enabled: true},
					},
				},
			},
			wantErrs: 1,
		},
		{
			name: "ollama bad sha256",
			envs: map[string]forgev1.EnvironmentModels{
				"dev": {
					Models: []forgev1.ModelEntry{
						{Name: "m1", Provider: "ollama", Enabled: true, HashSha256: "xyz"},
					},
				},
			},
			wantErrs: 1,
		},
		{
			name: "ollama valid sha256",
			envs: map[string]forgev1.EnvironmentModels{
				"dev": {
					Models: []forgev1.ModelEntry{
						{Name: "m1", Provider: "ollama", Enabled: true, HashSha256: "abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789"},
					},
				},
			},
			wantErrs: 0,
		},
		{
			name: "multiple errors",
			envs: map[string]forgev1.EnvironmentModels{
				"dev": {
					Models: []forgev1.ModelEntry{
						{Name: "", Provider: "", Enabled: true},
						{Name: "m2", Provider: "bad", Enabled: true},
					},
				},
			},
			wantErrs: 3, // missing name, missing provider, invalid provider
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			errs := validateModelEntries(tt.envs)
			if len(errs) != tt.wantErrs {
				t.Errorf("got %d errors, want %d. Errors: %v", len(errs), tt.wantErrs, errs)
			}
		})
	}
}
