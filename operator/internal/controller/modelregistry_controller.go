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
	"regexp"
	"time"

	corev1 "k8s.io/api/core/v1"
	"k8s.io/apimachinery/pkg/api/errors"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/apimachinery/pkg/runtime"
	"k8s.io/apimachinery/pkg/types"
	ctrl "sigs.k8s.io/controller-runtime"
	"sigs.k8s.io/controller-runtime/pkg/client"
	"sigs.k8s.io/controller-runtime/pkg/log"

	forgev1 "github.com/secureai-forge/operator/api/v1"
)

var sha256Regex = regexp.MustCompile(`^[a-f0-9]{64}$`)

// ModelRegistryReconciler reconciles a ModelRegistry object.
type ModelRegistryReconciler struct {
	client.Client
	Scheme *runtime.Scheme
}

// +kubebuilder:rbac:groups=forge.secureai-forge.io,resources=modelregistries,verbs=get;list;watch;create;update;patch;delete
// +kubebuilder:rbac:groups=forge.secureai-forge.io,resources=modelregistries/status,verbs=get;update;patch
// +kubebuilder:rbac:groups=core,resources=configmaps,verbs=get;list;create;update;patch;delete

// Reconcile handles ModelRegistry resources.
func (r *ModelRegistryReconciler) Reconcile(ctx context.Context, req ctrl.Request) (ctrl.Result, error) {
	logger := log.FromContext(ctx)

	registry := &forgev1.ModelRegistry{}
	if err := r.Get(ctx, req.NamespacedName, registry); err != nil {
		if errors.IsNotFound(err) {
			logger.Info("ModelRegistry resource not found, ignoring delete event")
			return ctrl.Result{}, nil
		}
		logger.Error(err, "failed to get ModelRegistry")
		return ctrl.Result{}, err
	}

	logger.Info("Reconciling ModelRegistry",
		"registry", registry.Name,
		"environments", len(registry.Spec.Environments),
	)

	// Validate all model entries
	validationErrors := validateModelEntries(registry.Spec.Environments)

	// Update conditions based on validation
	conditions := []metav1.Condition{}
	ready := true

	if len(validationErrors) > 0 {
		ready = false
		for i, errMsg := range validationErrors {
			conditions = append(conditions, metav1.Condition{
				Type:               "ValidationError",
				Status:             metav1.ConditionTrue,
				LastTransitionTime: metav1.Now(),
				Reason:             "ValidationFailed",
				Message:            errMsg,
				ObservedGeneration: registry.Generation,
			})
			if i >= 9 { // cap at 10 conditions
				break
			}
		}
	}

	// Add Ready condition
	readyStatus := metav1.ConditionTrue
	readyMsg := "All model entries are valid"
	if !ready {
		readyStatus = metav1.ConditionFalse
		readyMsg = "One or more model entries failed validation"
	}
	conditions = append(conditions, metav1.Condition{
		Type:               "Ready",
		Status:             readyStatus,
		LastTransitionTime: metav1.Now(),
		Reason:             "ValidationComplete",
		Message:            readyMsg,
		ObservedGeneration: registry.Generation,
	})

	// Sync models to environment-specific ConfigMaps
	if ready {
		for envName, envModels := range registry.Spec.Environments {
			configMapName := fmt.Sprintf("model-registry-%s", envName)

			configData, err := json.Marshal(envModels)
			if err != nil {
				logger.Error(err, "failed to marshal models for environment", "environment", envName)
				return ctrl.Result{}, err
			}

			cm := &corev1.ConfigMap{
				ObjectMeta: metav1.ObjectMeta{
					Name:      configMapName,
					Namespace: req.Namespace,
					Labels: map[string]string{
						"app.kubernetes.io/managed-by":  "forge-operator",
						"forge.secureai-forge.io/kind":  "model-registry",
						"forge.secureai-forge.io/env":   envName,
					},
				},
				Data: map[string]string{
					"models.json": string(configData),
				},
			}

			existing := &corev1.ConfigMap{}
			if err := r.Get(ctx, types.NamespacedName{Name: configMapName, Namespace: req.Namespace}, existing); err != nil {
				if !errors.IsNotFound(err) {
					logger.Error(err, "failed to get existing ConfigMap", "configmap", configMapName)
					return ctrl.Result{}, err
				}
				if err := r.Create(ctx, cm); err != nil {
					logger.Error(err, "failed to create model ConfigMap", "configmap", configMapName)
					return ctrl.Result{}, err
				}
				logger.Info("Created model registry ConfigMap", "configmap", configMapName, "environment", envName)
			} else {
				existing.Data = cm.Data
				existing.Labels = cm.Labels
				if err := r.Update(ctx, existing); err != nil {
					logger.Error(err, "failed to update model ConfigMap", "configmap", configMapName)
					return ctrl.Result{}, err
				}
				logger.Info("Updated model registry ConfigMap", "configmap", configMapName, "environment", envName)
			}
		}
	}

	// Update status
	totalModels := 0
	for _, env := range registry.Spec.Environments {
		for _, model := range env.Models {
			if model.Enabled {
				totalModels++
			}
		}
	}

	registry.Status.Ready = ready
	registry.Status.Models = totalModels
	registry.Status.LastSync = time.Now().UTC().Format(time.RFC3339)
	registry.Status.Conditions = conditions

	if err := r.Status().Update(ctx, registry); err != nil {
		logger.Error(err, "failed to update ModelRegistry status")
		return ctrl.Result{}, err
	}

	return ctrl.Result{RequeueAfter: 10 * time.Minute}, nil
}

// validateModelEntries validates all model entries across environments.
// Returns a list of error messages, empty if all valid.
func validateModelEntries(environments map[string]forgev1.EnvironmentModels) []string {
	var errors []string

	for envName, envModels := range environments {
		for i, model := range envModels.Models {
			prefix := fmt.Sprintf("environment %q, model[%d]", envName, i)

			// Check required fields
			if model.Name == "" {
				errors = append(errors, fmt.Sprintf("%s: name is required", prefix))
			}
			if model.Provider == "" {
				errors = append(errors, fmt.Sprintf("%s: provider is required", prefix))
			}

			// Validate provider is in approved list
			if model.Provider != "" && !isValidProvider(model.Provider) {
				errors = append(errors, fmt.Sprintf("%s: provider %q is not in approved list (openai, anthropic, aws_bedrock, ollama, azure_openai)", prefix, model.Provider))
			}

			// Validate SHA256 hash format for Ollama models
			if model.Provider == "ollama" && model.HashSha256 != "" {
				if !sha256Regex.MatchString(model.HashSha256) {
					errors = append(errors, fmt.Sprintf("%s: hash_sha256 must be a 64-character hex string, got %q", prefix, model.HashSha256))
				}
			}

			// Validate SHA256 for non-Ollama providers if provided
			if model.Provider != "ollama" && model.HashSha256 != "" {
				if !sha256Regex.MatchString(model.HashSha256) {
					errors = append(errors, fmt.Sprintf("%s: hash_sha256 must be a 64-character hex string, got %q", prefix, model.HashSha256))
				}
			}
		}
	}

	return errors
}

// isValidProvider checks if the provider is in the approved list.
func isValidProvider(provider string) bool {
	for _, p := range forgev1.ValidProviders {
		if p == provider {
			return true
		}
	}
	return false
}

// SetupWithManager sets up the controller with the Manager.
func (r *ModelRegistryReconciler) SetupWithManager(mgr ctrl.Manager) error {
	return ctrl.NewControllerManagedBy(mgr).
		For(&forgev1.ModelRegistry{}).
		Owns(&corev1.ConfigMap{}).
		Named("modelregistry").
		Complete(r)
}
