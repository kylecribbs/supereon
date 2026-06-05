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

// AppSpec defines the desired state of App.
type AppSpec struct {
	// Language is the primary programming language.
	Language string `json:"language"`
	// Framework is the application framework.
	Framework string `json:"framework,omitempty"`
	// Impact is the FIPS 199 impact level (low, moderate, high).
	Impact string `json:"impact"`
	// Environment is the target environment.
	Environment string `json:"environment"`
	// Dependencies is the list of approved dependencies.
	Dependencies []Dependency `json:"dependencies,omitempty"`
	// Data declarations for classification.
	Data []DataDeclaration `json:"data,omitempty"`
	// Secrets configuration.
	Secrets []SecretDecl `json:"secrets,omitempty"`
	// Resource requirements.
	Resources ResourceRequirements `json:"resources,omitempty"`
	// Networking configuration.
	Networking NetworkingConfig `json:"networking,omitempty"`
	// Models used by this app.
	Models []ModelUsage `json:"models,omitempty"`
}

// Dependency defines a software dependency.
type Dependency struct {
	Name     string `json:"name"`
	Version  string `json:"version,omitempty"`
	Approved bool   `json:"approved,omitempty"`
}

// DataDeclaration defines a data classification declaration.
type DataDeclaration struct {
	Table          string      `json:"table"`
	Classification string      `json:"classification"`
	Fields         []DataField `json:"fields,omitempty"`
	Retention      string      `json:"retention,omitempty"`
	Deletion       string      `json:"deletion,omitempty"`
}

// DataField defines a field within a data declaration.
type DataField struct {
	Name           string `json:"name"`
	Type           string `json:"type"`
	Classification string `json:"classification"`
	Encrypted      bool   `json:"encrypted,omitempty"`
}

// SecretDecl defines a secret declaration.
type SecretDecl struct {
	Name     string `json:"name"`
	Type     string `json:"type"`
	Path     string `json:"path,omitempty"`
	Rotation string `json:"rotation,omitempty"`
}

// ResourceRequirements defines resource requirements.
type ResourceRequirements struct {
	CPU     string `json:"cpu,omitempty"`
	Memory  string `json:"memory,omitempty"`
	Storage string `json:"storage,omitempty"`
}

// NetworkingConfig defines networking configuration.
type NetworkingConfig struct {
	Ingress bool         `json:"ingress"`
	CORS    *CORSConfig  `json:"cors,omitempty"`
	Egress  []EgressRule `json:"egress,omitempty"`
}

// CORSConfig defines CORS configuration.
type CORSConfig struct {
	AllowedOrigins []string `json:"allowedOrigins"`
	AllowedMethods []string `json:"allowedMethods"`
}

// EgressRule defines an egress network rule.
type EgressRule struct {
	Host     string `json:"host"`
	Port     int32  `json:"port"`
	Protocol string `json:"protocol"`
}

// ModelUsage defines a model used by an app.
type ModelUsage struct {
	Name string `json:"name"`
}

// AppStatus defines the observed state of App.
type AppStatus struct {
	// Phase is the current lifecycle phase.
	Phase string `json:"phase,omitempty"`
	// Namespace is the namespace where the app is deployed.
	Namespace string `json:"namespace,omitempty"`
	// DeploymentName is the name of the underlying deployment.
	DeploymentName string `json:"deploymentName,omitempty"`
	// URL is the external URL of the app.
	URL string `json:"url,omitempty"`
	// Conditions represent the latest available observations.
	Conditions []AppCondition `json:"conditions,omitempty"`
	// LastDeployedAt is the timestamp of the last deployment.
	LastDeployedAt string `json:"lastDeployedAt,omitempty"`
	// ComplianceStatus is the current compliance posture.
	ComplianceStatus string `json:"complianceStatus,omitempty"`
}

// AppCondition describes a condition of an App.
type AppCondition struct {
	Type               string `json:"type"`
	Status             string `json:"status"`
	LastTransitionTime string `json:"lastTransitionTime,omitempty"`
	Reason             string `json:"reason,omitempty"`
	Message            string `json:"message,omitempty"`
}

// +kubebuilder:object:root=true
// +kubebuilder:subresource:status
// +kubebuilder:resource:path=apps,scope=Namespaced
// +kubebuilder:printcolumn:name="Language",type=string,JSONPath=`.spec.language`
// +kubebuilder:printcolumn:name="Environment",type=string,JSONPath=`.spec.environment`
// +kubebuilder:printcolumn:name="Phase",type=string,JSONPath=`.status.phase`
// +kubebuilder:printcolumn:name="Compliance",type=string,JSONPath=`.status.complianceStatus`

// App is the Schema for the apps API.
type App struct {
	metav1.TypeMeta   `json:",inline"`
	metav1.ObjectMeta `json:"metadata,omitempty"`

	Spec   AppSpec   `json:"spec,omitempty"`
	Status AppStatus `json:"status,omitempty"`
}

// +kubebuilder:object:root=true

// AppList contains a list of App.
type AppList struct {
	metav1.TypeMeta `json:",inline"`
	metav1.ListMeta `json:"metadata,omitempty"`
	Items           []App `json:"items"`
}

func (in *App) DeepCopyInto(out *App) {
	*out = *in
	out.TypeMeta = in.TypeMeta
	in.ObjectMeta.DeepCopyInto(&out.ObjectMeta)
	in.Spec.DeepCopyInto(&out.Spec)
	in.Status.DeepCopyInto(&out.Status)
}

func (in *App) DeepCopy() *App {
	if in == nil {
		return nil
	}
	out := new(App)
	in.DeepCopyInto(out)
	return out
}

func (in *App) DeepCopyObject() runtime.Object {
	return in.DeepCopy()
}

func (in *AppList) DeepCopyInto(out *AppList) {
	*out = *in
	out.TypeMeta = in.TypeMeta
	in.ListMeta.DeepCopyInto(&out.ListMeta)
	if in.Items != nil {
		in, out := &in.Items, &out.Items
		*out = make([]App, len(*in))
		for i := range *in {
			(*in)[i].DeepCopyInto(&(*out)[i])
		}
	}
}

func (in *AppList) DeepCopy() *AppList {
	if in == nil {
		return nil
	}
	out := new(AppList)
	in.DeepCopyInto(out)
	return out
}

func (in *AppList) DeepCopyObject() runtime.Object {
	return in.DeepCopy()
}

func (in *AppSpec) DeepCopyInto(out *AppSpec) {
	*out = *in
	if in.Dependencies != nil {
		in, out := &in.Dependencies, &out.Dependencies
		*out = make([]Dependency, len(*in))
		copy(*out, *in)
	}
	if in.Data != nil {
		in, out := &in.Data, &out.Data
		*out = make([]DataDeclaration, len(*in))
		for i := range *in {
			(*in)[i].DeepCopyInto(&(*out)[i])
		}
	}
	if in.Secrets != nil {
		in, out := &in.Secrets, &out.Secrets
		*out = make([]SecretDecl, len(*in))
		copy(*out, *in)
	}
	out.Resources = in.Resources
	in.Networking.DeepCopyInto(&out.Networking)
	if in.Models != nil {
		in, out := &in.Models, &out.Models
		*out = make([]ModelUsage, len(*in))
		copy(*out, *in)
	}
}

func (in *AppSpec) DeepCopy() *AppSpec {
	if in == nil {
		return nil
	}
	out := new(AppSpec)
	in.DeepCopyInto(out)
	return out
}

func (in *DataDeclaration) DeepCopyInto(out *DataDeclaration) {
	*out = *in
	if in.Fields != nil {
		in, out := &in.Fields, &out.Fields
		*out = make([]DataField, len(*in))
		copy(*out, *in)
	}
}

func (in *DataDeclaration) DeepCopy() *DataDeclaration {
	if in == nil {
		return nil
	}
	out := new(DataDeclaration)
	in.DeepCopyInto(out)
	return out
}

func (in *NetworkingConfig) DeepCopyInto(out *NetworkingConfig) {
	*out = *in
	if in.CORS != nil {
		in, out := &in.CORS, &out.CORS
		*out = new(CORSConfig)
		(*in).DeepCopyInto(*out)
	}
	if in.Egress != nil {
		in, out := &in.Egress, &out.Egress
		*out = make([]EgressRule, len(*in))
		copy(*out, *in)
	}
}

func (in *NetworkingConfig) DeepCopy() *NetworkingConfig {
	if in == nil {
		return nil
	}
	out := new(NetworkingConfig)
	in.DeepCopyInto(out)
	return out
}

func (in *CORSConfig) DeepCopyInto(out *CORSConfig) {
	*out = *in
	if in.AllowedOrigins != nil {
		in, out := &in.AllowedOrigins, &out.AllowedOrigins
		*out = make([]string, len(*in))
		copy(*out, *in)
	}
	if in.AllowedMethods != nil {
		in, out := &in.AllowedMethods, &out.AllowedMethods
		*out = make([]string, len(*in))
		copy(*out, *in)
	}
}

func (in *CORSConfig) DeepCopy() *CORSConfig {
	if in == nil {
		return nil
	}
	out := new(CORSConfig)
	in.DeepCopyInto(out)
	return out
}

func (in *AppStatus) DeepCopyInto(out *AppStatus) {
	*out = *in
	if in.Conditions != nil {
		in, out := &in.Conditions, &out.Conditions
		*out = make([]AppCondition, len(*in))
		copy(*out, *in)
	}
}

func (in *AppStatus) DeepCopy() *AppStatus {
	if in == nil {
		return nil
	}
	out := new(AppStatus)
	in.DeepCopyInto(out)
	return out
}

func init() {
	SchemeBuilder.Register(&App{}, &AppList{})
}
