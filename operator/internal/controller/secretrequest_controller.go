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
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"os"
	"strings"
	"time"

	corev1 "k8s.io/api/core/v1"
	"k8s.io/apimachinery/pkg/api/errors"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/apimachinery/pkg/runtime"
	"k8s.io/apimachinery/pkg/types"
	ctrl "sigs.k8s.io/controller-runtime"
	"sigs.k8s.io/controller-runtime/pkg/client"
	"sigs.k8s.io/controller-runtime/pkg/log"

	vaultapi "github.com/hashicorp/vault/api"
	forgev1 "github.com/secureai-forge/operator/api/v1"
)

// SecretRequestReconciler reconciles a SecretRequest object.
type SecretRequestReconciler struct {
	client.Client
	Scheme *runtime.Scheme
}

// +kubebuilder:rbac:groups=forge.secureai-forge.io,resources=secretrequests,verbs=get;list;watch;create;update;patch;delete
// +kubebuilder:rbac:groups=forge.secureai-forge.io,resources=secretrequests/status,verbs=get;update;patch
// +kubebuilder:rbac:groups=core,resources=secrets,verbs=get;list;create;update;patch;delete

// Reconcile handles SecretRequest resources.
func (r *SecretRequestReconciler) Reconcile(ctx context.Context, req ctrl.Request) (ctrl.Result, error) {
	logger := log.FromContext(ctx)

	secretReq := &forgev1.SecretRequest{}
	if err := r.Get(ctx, req.NamespacedName, secretReq); err != nil {
		if errors.IsNotFound(err) {
			logger.Info("SecretRequest resource not found, ignoring delete event")
			return ctrl.Result{}, nil
		}
		logger.Error(err, "failed to get SecretRequest")
		return ctrl.Result{}, err
	}

	logger.Info("Reconciling SecretRequest",
		"secretrequest", secretReq.Name,
		"secrets", len(secretReq.Spec.Secrets),
	)

	// Handle deletion - clean up secrets
	if secretReq.DeletionTimestamp != nil && !secretReq.DeletionTimestamp.IsZero() {
		return r.handleDelete(ctx, secretReq)
	}

	// Provision secrets
	mounted := make(map[string]string)
	for _, entry := range secretReq.Spec.Secrets {
		secretName := fmt.Sprintf("%s-%s", secretReq.Name, entry.Name)

		switch entry.Type {
		case "opaque":
			// Parse entry.Path as JSON values, create K8s Secret
			if err := r.handleOpaque(ctx, secretReq, entry, secretName, req.Namespace); err != nil {
				logger.Error(err, "failed to provision opaque secret", "secret", entry.Name)
				return ctrl.Result{}, err
			}
			mounted[entry.Name] = fmt.Sprintf("/etc/secrets/%s", secretName)

		case "ref":
			// Read secret from source namespace, copy to target
			if err := r.handleRef(ctx, secretReq, entry, secretName, req.Namespace); err != nil {
				logger.Error(err, "failed to provision ref secret", "secret", entry.Name)
				return ctrl.Result{}, err
			}
			mounted[entry.Name] = fmt.Sprintf("/etc/secrets/%s", secretName)

		case "generated":
			// Generate random value, create K8s Secret (no Vault needed)
			if err := r.handleGenerated(ctx, secretReq, entry, secretName, req.Namespace); err != nil {
				logger.Error(err, "failed to provision generated secret", "secret", entry.Name)
				return ctrl.Result{}, err
			}
			mounted[entry.Name] = fmt.Sprintf("/etc/secrets/%s", secretName)

		case "vault-ref":
			// Only if VAULT_ADDR is set, otherwise log warning and skip
			if vaultAddr := os.Getenv("VAULT_ADDR"); vaultAddr != "" {
				if err := r.handleVaultRef(ctx, secretReq, entry, secretName, req.Namespace); err != nil {
					logger.Error(err, "failed to provision vault-ref secret", "secret", entry.Name)
					return ctrl.Result{}, err
				}
			} else {
				logger.Info("vault-ref type skipped — VAULT_ADDR not set", "secret", entry.Name)
			}
			mounted[entry.Name] = fmt.Sprintf("vault://%s", entry.Path)

		default:
			logger.Info("Unknown secret type, skipping", "type", entry.Type, "secret", entry.Name)
		}
	}

	// Update status
	secretReq.Status.Ready = true
	secretReq.Status.Mounted = mounted

	if err := r.Status().Update(ctx, secretReq); err != nil {
		logger.Error(err, "failed to update SecretRequest status")
		return ctrl.Result{}, err
	}

	return ctrl.Result{RequeueAfter: 30 * time.Minute}, nil
}

// handleOpaque creates a Kubernetes Secret from user-supplied values.
// entry.Path is expected to be a JSON-encoded map of key-value pairs.
// If the path is not valid JSON, it is treated as a single key "value".
func (r *SecretRequestReconciler) handleOpaque(ctx context.Context, secretReq *forgev1.SecretRequest, entry forgev1.SecretEntry, secretName, namespace string) error {
	data := make(map[string][]byte)

	// Try parsing path as JSON
	if entry.Path != "" {
		var values map[string]string
		if err := json.Unmarshal([]byte(entry.Path), &values); err == nil {
			for k, v := range values {
				data[k] = []byte(v)
			}
		} else {
			// Not JSON — treat as a single value
			data["value"] = []byte(entry.Path)
		}
	}

	if len(data) == 0 {
		data["value"] = []byte("provisioned-by-forge-operator")
	}

	secret := &corev1.Secret{
		ObjectMeta: metav1.ObjectMeta{
			Name:      secretName,
			Namespace: namespace,
			Labels: map[string]string{
				"app.kubernetes.io/managed-by": "forge-operator",
				"forge.secureai-forge.io/kind": "opaque",
			},
			Annotations: map[string]string{
				"forge.secureai-forge.io/rotation": entry.Rotation,
			},
		},
		Type: corev1.SecretTypeOpaque,
		Data: data,
	}
	return r.createOrUpdateSecret(ctx, secret)
}

// handleRef copies a Kubernetes Secret from a source namespace into the target namespace.
// entry.Path format: "namespace/secret-name" or "secret-name" (same namespace).
func (r *SecretRequestReconciler) handleRef(ctx context.Context, secretReq *forgev1.SecretRequest, entry forgev1.SecretEntry, secretName, namespace string) error {
	// Parse source: "namespace/secret-name" or "secret-name"
	sourceNamespace := namespace // default to same namespace
	sourceSecretName := entry.Path

	if parts := strings.SplitN(entry.Path, "/", 2); len(parts) == 2 {
		sourceNamespace = parts[0]
		sourceSecretName = parts[1]
	}

	// Read the source secret
	sourceSecret := &corev1.Secret{}
	if err := r.Get(ctx, types.NamespacedName{Name: sourceSecretName, Namespace: sourceNamespace}, sourceSecret); err != nil {
		return fmt.Errorf("failed to read source secret %s/%s: %w", sourceNamespace, sourceSecretName, err)
	}

	// Create a copy in the target namespace
	targetSecret := &corev1.Secret{
		ObjectMeta: metav1.ObjectMeta{
			Name:      secretName,
			Namespace: namespace,
			Labels: map[string]string{
				"app.kubernetes.io/managed-by": "forge-operator",
				"forge.secureai-forge.io/kind": "ref",
			},
			Annotations: map[string]string{
				"forge.secureai-forge.io/source-namespace": sourceNamespace,
				"forge.secureai-forge.io/source-secret":   sourceSecretName,
				"forge.secureai-forge.io/rotation":        entry.Rotation,
			},
		},
		Type: sourceSecret.Type,
		Data: sourceSecret.Data,
	}
	return r.createOrUpdateSecret(ctx, targetSecret)
}

// handleVaultRef reads a secret from Vault KV v2 and creates a Kubernetes Secret.
func (r *SecretRequestReconciler) handleVaultRef(ctx context.Context, secretReq *forgev1.SecretRequest, entry forgev1.SecretEntry, secretName, namespace string) error {
	logger := log.FromContext(ctx)

	vc, err := newVaultClient()
	if err != nil {
		return fmt.Errorf("failed to create Vault client: %w", err)
	}

	// Read from Vault KV v2 at the specified path
	mountPath := "secret"
	secretPath := entry.Path

	secret, err := vc.KVv2(mountPath).Get(ctx, secretPath)
	if err != nil {
		logger.Error(err, "failed to read secret from Vault", "path", secretPath)
		return fmt.Errorf("failed to read secret from Vault at %s: %w", secretPath, err)
	}

	// Build data map from Vault secret
	data := make(map[string][]byte)
	for k, v := range secret.Data {
		switch val := v.(type) {
		case string:
			data[k] = []byte(val)
		case []byte:
			data[k] = val
		case json.Number:
			data[k] = []byte(val.String())
		default:
			data[k] = []byte(fmt.Sprintf("%v", val))
		}
	}

	// If no data was extracted, create a placeholder
	if len(data) == 0 {
		data["value"] = []byte("provisioned-by-forge-operator")
	}

	// Create or update the Kubernetes Secret
	k8sSecret := &corev1.Secret{
		ObjectMeta: metav1.ObjectMeta{
			Name:      secretName,
			Namespace: namespace,
			Labels: map[string]string{
				"app.kubernetes.io/managed-by": "forge-operator",
				"forge.secureai-forge.io/kind": "vault-ref",
			},
			Annotations: map[string]string{
				"vault.hashicorp.com/agent-inject": "true",
				"vault.hashicorp.com/role":        "forge-operator",
				"vault.hashicorp.com/secret-path": entry.Path,
			},
		},
		Type: corev1.SecretTypeOpaque,
		Data: data,
	}

	if err := r.createOrUpdateSecret(ctx, k8sSecret); err != nil {
		return fmt.Errorf("failed to create/update Kubernetes Secret: %w", err)
	}

	logger.Info("Provisioned vault-ref secret from Vault", "secret", secretName, "path", secretPath)
	return nil
}

// handleGenerated generates a cryptographically random value and creates a Kubernetes Secret.
func (r *SecretRequestReconciler) handleGenerated(ctx context.Context, secretReq *forgev1.SecretRequest, entry forgev1.SecretEntry, secretName, namespace string) error {
	logger := log.FromContext(ctx)

	// Generate 32 bytes of cryptographically random data
	randomBytes := make([]byte, 32)
	if _, err := rand.Read(randomBytes); err != nil {
		return fmt.Errorf("failed to generate random bytes: %w", err)
	}
	randomValue := hex.EncodeToString(randomBytes)

	// Compute SHA256 hash for integrity tracking
	hash := sha256.Sum256([]byte(randomValue))
	integrityHash := hex.EncodeToString(hash[:])

	// Create the Kubernetes Secret with the generated value
	secret := &corev1.Secret{
		ObjectMeta: metav1.ObjectMeta{
			Name:      secretName,
			Namespace: namespace,
			Labels: map[string]string{
				"app.kubernetes.io/managed-by": "forge-operator",
				"forge.secureai-forge.io/kind": "generated",
			},
			Annotations: map[string]string{
				"forge.secureai-forge.io/rotation":       entry.Rotation,
				"forge.secureai-forge.io/integrity-hash": integrityHash,
			},
		},
		Type: corev1.SecretTypeOpaque,
		Data: map[string][]byte{
			"value":          []byte(randomValue),
			"integrity_hash": []byte(integrityHash),
		},
	}

	if err := r.createOrUpdateSecret(ctx, secret); err != nil {
		return fmt.Errorf("failed to create/update Kubernetes Secret: %w", err)
	}

	logger.Info("Provisioned generated secret with random value", "secret", secretName)
	return nil
}

// newVaultClient creates a new Vault API client from environment variables.
func newVaultClient() (*vaultapi.Client, error) {
	config := vaultapi.DefaultConfig()

	// Read configuration from environment variables
	addr := os.Getenv("VAULT_ADDR")
	if addr == "" {
		addr = "http://vault.shared-services.svc.cluster.local:8200"
	}
	config.Address = addr

	client, err := vaultapi.NewClient(config)
	if err != nil {
		return nil, fmt.Errorf("failed to create Vault client: %w", err)
	}

	// Set token from environment (dev mode)
	token := os.Getenv("VAULT_TOKEN")
	if token != "" {
		client.SetToken(token)
		return client, nil
	}

	// Attempt Kubernetes auth
	if err := vaultK8sAuth(client); err != nil {
		return nil, fmt.Errorf("Vault Kubernetes auth failed: %w", err)
	}

	return client, nil
}

// vaultK8sAuth performs Kubernetes auth method login to obtain a Vault token.
// This is used when VAULT_TOKEN is not set (production mode).
func vaultK8sAuth(vc *vaultapi.Client) error {
	role := os.Getenv("VAULT_K8S_ROLE")
	if role == "" {
		role = "forge-operator"
	}

	// Read the service account JWT from the pod
	jwtBytes, err := os.ReadFile("/var/run/secrets/kubernetes.io/serviceaccount/token")
	if err != nil {
		return fmt.Errorf("cannot read service account token: %w", err)
	}

	// Login to Vault using Kubernetes auth method
	secret, err := vc.Logical().WriteWithContext(context.Background(), "auth/kubernetes/login", map[string]interface{}{
		"role": role,
		"jwt":  string(jwtBytes),
	})
	if err != nil {
		return fmt.Errorf("Vault Kubernetes auth login failed: %w", err)
	}
	if secret == nil || secret.Auth == nil {
		return fmt.Errorf("Vault Kubernetes auth returned no auth data")
	}

	vc.SetToken(secret.Auth.ClientToken)
	return nil
}

func (r *SecretRequestReconciler) handleDelete(ctx context.Context, secretReq *forgev1.SecretRequest) (ctrl.Result, error) {
	logger := log.FromContext(ctx)
	logger.Info("Cleaning up secrets for SecretRequest", "secretrequest", secretReq.Name)

	for _, entry := range secretReq.Spec.Secrets {
		secretName := fmt.Sprintf("%s-%s", secretReq.Name, entry.Name)
		secret := &corev1.Secret{
			ObjectMeta: metav1.ObjectMeta{
				Name:      secretName,
				Namespace: secretReq.Namespace,
			},
		}
		if err := r.Delete(ctx, secret); err != nil {
			if !errors.IsNotFound(err) {
				logger.Error(err, "failed to delete secret", "secret", secretName)
				return ctrl.Result{}, err
			}
		}
		logger.Info("Deleted secret", "secret", secretName)
	}

	return ctrl.Result{}, nil
}

func (r *SecretRequestReconciler) createOrUpdateSecret(ctx context.Context, secret *corev1.Secret) error {
	existing := &corev1.Secret{}
	if err := r.Get(ctx, types.NamespacedName{Name: secret.Name, Namespace: secret.Namespace}, existing); err != nil {
		if !errors.IsNotFound(err) {
			return err
		}
		return r.Create(ctx, secret)
	}
	existing.Labels = secret.Labels
	existing.Annotations = secret.Annotations
	existing.Data = secret.Data
	return r.Update(ctx, existing)
}

// SetupWithManager sets up the controller with the Manager.
func (r *SecretRequestReconciler) SetupWithManager(mgr ctrl.Manager) error {
	return ctrl.NewControllerManagedBy(mgr).
		For(&forgev1.SecretRequest{}).
		Owns(&corev1.Secret{}).
		Named("secretrequest").
		Complete(r)
}
