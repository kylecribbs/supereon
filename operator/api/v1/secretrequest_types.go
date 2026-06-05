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

package v1

import (
	"k8s.io/apimachinery/pkg/runtime"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
)

// SecretRequestSpec defines the desired state of SecretRequest.
type SecretRequestSpec struct {
	// Secrets is the list of secrets to provision.
	Secrets []SecretEntry `json:"secrets"`
	// Access defines which services have access to the secrets.
	Access []SecretAccess `json:"access"`
}

// SecretEntry defines a secret entry.
type SecretEntry struct {
	// Name is the name of the secret.
	Name string `json:"name"`
	// Type is the secret type: opaque, ref, generated, or vault-ref (requires Vault).
	Type string `json:"type"`
	// Path is the path to the secret in the external store.
	Path string `json:"path,omitempty"`
	// Rotation is the rotation policy.
	Rotation string `json:"rotation,omitempty"`
}

// SecretAccess defines access permissions for a service.
type SecretAccess struct {
	// Service is the name of the service or namespace.
	Service string `json:"service"`
	// Permissions are the access permissions: read or write.
	Permissions string `json:"permissions"`
}

// SecretRequestStatus defines the observed state of SecretRequest.
type SecretRequestStatus struct {
	// Ready indicates whether all secrets have been provisioned.
	Ready bool `json:"ready"`
	// Mounted is a map of secret names to their mount paths.
	Mounted map[string]string `json:"mounted,omitempty"`
}

// +kubebuilder:object:root=true
// +kubebuilder:subresource:status
// +kubebuilder:resource:path=secretrequests,scope=Namespaced
// +kubebuilder:printcolumn:name="Ready",type=boolean,JSONPath=`.status.ready`

// SecretRequest is the Schema for the secretrequests API.
type SecretRequest struct {
	metav1.TypeMeta   `json:",inline"`
	metav1.ObjectMeta `json:"metadata,omitempty"`

	Spec   SecretRequestSpec   `json:"spec,omitempty"`
	Status SecretRequestStatus `json:"status,omitempty"`
}

// +kubebuilder:object:root=true

// SecretRequestList contains a list of SecretRequest.
type SecretRequestList struct {
	metav1.TypeMeta `json:",inline"`
	metav1.ListMeta `json:"metadata,omitempty"`
	Items           []SecretRequest `json:"items"`
}

func (in *SecretRequest) DeepCopyInto(out *SecretRequest) {
	*out = *in
	out.TypeMeta = in.TypeMeta
	in.ObjectMeta.DeepCopyInto(&out.ObjectMeta)
	in.Spec.DeepCopyInto(&out.Spec)
	in.Status.DeepCopyInto(&out.Status)
}

func (in *SecretRequest) DeepCopy() *SecretRequest {
	if in == nil {
		return nil
	}
	out := new(SecretRequest)
	in.DeepCopyInto(out)
	return out
}

func (in *SecretRequest) DeepCopyObject() runtime.Object {
	return in.DeepCopy()
}

func (in *SecretRequestList) DeepCopyInto(out *SecretRequestList) {
	*out = *in
	out.TypeMeta = in.TypeMeta
	in.ListMeta.DeepCopyInto(&out.ListMeta)
	if in.Items != nil {
		in, out := &in.Items, &out.Items
		*out = make([]SecretRequest, len(*in))
		for i := range *in {
			(*in)[i].DeepCopyInto(&(*out)[i])
		}
	}
}

func (in *SecretRequestList) DeepCopy() *SecretRequestList {
	if in == nil {
		return nil
	}
	out := new(SecretRequestList)
	in.DeepCopyInto(out)
	return out
}

func (in *SecretRequestList) DeepCopyObject() runtime.Object {
	return in.DeepCopy()
}

func (in *SecretRequestSpec) DeepCopyInto(out *SecretRequestSpec) {
	*out = *in
	if in.Secrets != nil {
		in, out := &in.Secrets, &out.Secrets
		*out = make([]SecretEntry, len(*in))
		copy(*out, *in)
	}
	if in.Access != nil {
		in, out := &in.Access, &out.Access
		*out = make([]SecretAccess, len(*in))
		copy(*out, *in)
	}
}

func (in *SecretRequestSpec) DeepCopy() *SecretRequestSpec {
	if in == nil {
		return nil
	}
	out := new(SecretRequestSpec)
	in.DeepCopyInto(out)
	return out
}

func (in *SecretRequestStatus) DeepCopyInto(out *SecretRequestStatus) {
	*out = *in
	if in.Mounted != nil {
		in, out := &in.Mounted, &out.Mounted
		*out = make(map[string]string, len(*in))
		for key, val := range *in {
			(*out)[key] = val
		}
	}
}

func (in *SecretRequestStatus) DeepCopy() *SecretRequestStatus {
	if in == nil {
		return nil
	}
	out := new(SecretRequestStatus)
	in.DeepCopyInto(out)
	return out
}

func init() {
	SchemeBuilder.Register(&SecretRequest{}, &SecretRequestList{})
}
