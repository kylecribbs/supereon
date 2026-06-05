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

// ValidProviders is the list of approved model providers.
var ValidProviders = []string{
	"openai",
	"anthropic",
	"aws_bedrock",
	"ollama",
	"azure_openai",
}

// ModelRegistrySpec defines the desired state of ModelRegistry.
type ModelRegistrySpec struct {
	// Environments maps environment names to their model configurations.
	Environments map[string]EnvironmentModels `json:"environments"`
}

// EnvironmentModels defines the models available in a specific environment.
type EnvironmentModels struct {
	// Models is the list of model entries.
	Models []ModelEntry `json:"models"`
}

// ModelEntry defines an individual model entry.
type ModelEntry struct {
	// Name is the friendly name of the model.
	Name string `json:"name"`
	// Provider is the model provider (e.g., openai, anthropic, local).
	Provider string `json:"provider"`
	// ModelID is the provider-specific model identifier.
	ModelID string `json:"modelId,omitempty"`
	// Endpoint is the API endpoint for the model.
	Endpoint string `json:"endpoint,omitempty"`
	// Enabled indicates whether the model is currently enabled.
	Enabled bool `json:"enabled"`
	// RateLimit is the maximum requests per second.
	RateLimit int32 `json:"rateLimit,omitempty"`
	// ApprovedBy is the user who approved this model.
	ApprovedBy string `json:"approvedBy,omitempty"`
	// ApprovedAt is the timestamp of approval.
	ApprovedAt string `json:"approvedAt,omitempty"`
	// HashSha256 is the SHA-256 hash of the model for verification.
	HashSha256 string `json:"hashSha256,omitempty"`
	// BaseModel is the base model this was derived from.
	BaseModel string `json:"baseModel,omitempty"`
	// BlockCuiInOutput blocks CUI content in model output.
	BlockCuiInOutput bool `json:"blockCuiInOutput,omitempty"`
	// CostPerTokenInput is the cost per input token.
	CostPerTokenInput *float64 `json:"costPerTokenInput,omitempty"`
	// CostPerTokenOutput is the cost per output token.
	CostPerTokenOutput *float64 `json:"costPerTokenOutput,omitempty"`
}

// ModelRegistryStatus defines the observed state of ModelRegistry.
type ModelRegistryStatus struct {
	// Ready indicates whether the registry is fully synced.
	Ready bool `json:"ready"`
	// Models is the total count of registered models.
	Models int `json:"models"`
	// LastSync is the timestamp of the last successful sync.
	LastSync string `json:"lastSync,omitempty"`
	// Conditions represents the latest available observations of the registry state.
	Conditions []metav1.Condition `json:"conditions,omitempty"`
}

// +kubebuilder:object:root=true
// +kubebuilder:subresource:status
// +kubebuilder:resource:path=modelregistries,scope=Namespaced
// +kubebuilder:printcolumn:name="Ready",type=boolean,JSONPath=`.status.ready`
// +kubebuilder:printcolumn:name="Models",type=integer,JSONPath=`.status.models`

// ModelRegistry is the Schema for the modelregistries API.
type ModelRegistry struct {
	metav1.TypeMeta   `json:",inline"`
	metav1.ObjectMeta `json:"metadata,omitempty"`

	Spec   ModelRegistrySpec   `json:"spec,omitempty"`
	Status ModelRegistryStatus `json:"status,omitempty"`
}

// +kubebuilder:object:root=true

// ModelRegistryList contains a list of ModelRegistry.
type ModelRegistryList struct {
	metav1.TypeMeta `json:",inline"`
	metav1.ListMeta `json:"metadata,omitempty"`
	Items           []ModelRegistry `json:"items"`
}

func (in *ModelRegistry) DeepCopyInto(out *ModelRegistry) {
	*out = *in
	out.TypeMeta = in.TypeMeta
	in.ObjectMeta.DeepCopyInto(&out.ObjectMeta)
	in.Spec.DeepCopyInto(&out.Spec)
	in.Status.DeepCopyInto(&out.Status)
}

func (in *ModelRegistryStatus) DeepCopyInto(out *ModelRegistryStatus) {
	*out = *in
	if in.Conditions != nil {
		in, out := &in.Conditions, &out.Conditions
		*out = make([]metav1.Condition, len(*in))
		for i := range *in {
			(*in)[i].DeepCopyInto(&(*out)[i])
		}
	}
}

func (in *ModelRegistryStatus) DeepCopy() *ModelRegistryStatus {
	if in == nil {
		return nil
	}
	out := new(ModelRegistryStatus)
	in.DeepCopyInto(out)
	return out
}

func (in *ModelRegistry) DeepCopy() *ModelRegistry {
	if in == nil {
		return nil
	}
	out := new(ModelRegistry)
	in.DeepCopyInto(out)
	return out
}

func (in *ModelRegistry) DeepCopyObject() runtime.Object {
	return in.DeepCopy()
}

func (in *ModelRegistryList) DeepCopyInto(out *ModelRegistryList) {
	*out = *in
	out.TypeMeta = in.TypeMeta
	in.ListMeta.DeepCopyInto(&out.ListMeta)
	if in.Items != nil {
		in, out := &in.Items, &out.Items
		*out = make([]ModelRegistry, len(*in))
		for i := range *in {
			(*in)[i].DeepCopyInto(&(*out)[i])
		}
	}
}

func (in *ModelRegistryList) DeepCopy() *ModelRegistryList {
	if in == nil {
		return nil
	}
	out := new(ModelRegistryList)
	in.DeepCopyInto(out)
	return out
}

func (in *ModelRegistryList) DeepCopyObject() runtime.Object {
	return in.DeepCopy()
}

func (in *ModelRegistrySpec) DeepCopyInto(out *ModelRegistrySpec) {
	*out = *in
	if in.Environments != nil {
		in, out := &in.Environments, &out.Environments
		*out = make(map[string]EnvironmentModels, len(*in))
		for key, val := range *in {
			(*out)[key] = *val.DeepCopy()
		}
	}
}

func (in *ModelRegistrySpec) DeepCopy() *ModelRegistrySpec {
	if in == nil {
		return nil
	}
	out := new(ModelRegistrySpec)
	in.DeepCopyInto(out)
	return out
}

func (in *EnvironmentModels) DeepCopyInto(out *EnvironmentModels) {
	*out = *in
	if in.Models != nil {
		in, out := &in.Models, &out.Models
		*out = make([]ModelEntry, len(*in))
		for i := range *in {
			(*in)[i].DeepCopyInto(&(*out)[i])
		}
	}
}

func (in *EnvironmentModels) DeepCopy() *EnvironmentModels {
	if in == nil {
		return nil
	}
	out := new(EnvironmentModels)
	in.DeepCopyInto(out)
	return out
}

func (in *ModelEntry) DeepCopyInto(out *ModelEntry) {
	*out = *in
	if in.CostPerTokenInput != nil {
		in, out := &in.CostPerTokenInput, &out.CostPerTokenInput
		*out = new(float64)
		**out = **in
	}
	if in.CostPerTokenOutput != nil {
		in, out := &in.CostPerTokenOutput, &out.CostPerTokenOutput
		*out = new(float64)
		**out = **in
	}
}

func (in *ModelEntry) DeepCopy() *ModelEntry {
	if in == nil {
		return nil
	}
	out := new(ModelEntry)
	in.DeepCopyInto(out)
	return out
}

func init() {
	SchemeBuilder.Register(&ModelRegistry{}, &ModelRegistryList{})
}
