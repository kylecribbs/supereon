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

// ForgeDeploymentSpec defines the desired state of ForgeDeployment.
type ForgeDeploymentSpec struct {
	// AppName is the name of the app to deploy.
	AppName string `json:"appName"`
	// Image is the container image name.
	Image string `json:"image"`
	// Tag is the container image tag.
	Tag string `json:"tag"`
	// Environment is the deployment environment.
	Environment string `json:"environment"`
	// Namespace is the target namespace.
	Namespace string `json:"namespace"`
	// Replicas is the number of pod replicas.
	Replicas int32 `json:"replicas"`
	// Resources defines resource requirements.
	Resources ResourceRequirements `json:"resources,omitempty"`
	// Claims are the user claims for attribution.
	Claims *UserClaims `json:"claims,omitempty"`
}

// UserClaims defines user claims for deployment attribution.
type UserClaims struct {
	// Sub is the subject identifier.
	Sub string `json:"sub"`
	// Email is the user's email.
	Email string `json:"email"`
	// Groups are the user's group memberships.
	Groups []string `json:"groups"`
	// Clearance is the user's clearance level.
	Clearance string `json:"clearance"`
	// Department is the user's department.
	Department string `json:"department"`
	// Project is the user's project.
	Project string `json:"project,omitempty"`
	// MFAVerified indicates whether MFA was verified.
	MFAVerified bool `json:"mfaVerified"`
}

// ForgeDeploymentStatus defines the observed state of ForgeDeployment.
type ForgeDeploymentStatus struct {
	// DeploymentID is the unique deployment identifier.
	DeploymentID string `json:"deploymentId"`
	// Phase is the current deployment phase: pending, building, scanning, deploying, running, failed.
	Phase string `json:"phase"`
	// URL is the external URL of the deployment.
	URL string `json:"url,omitempty"`
	// Healthy indicates whether the deployment is healthy.
	Healthy bool `json:"healthy"`
	// Error provides details if the deployment failed.
	Error string `json:"error,omitempty"`
}

// +kubebuilder:object:root=true
// +kubebuilder:subresource:status
// +kubebuilder:resource:path=forgedeployments,scope=Namespaced
// +kubebuilder:printcolumn:name="App",type=string,JSONPath=`.spec.appName`
// +kubebuilder:printcolumn:name="Phase",type=string,JSONPath=`.status.phase`
// +kubebuilder:printcolumn:name="Healthy",type=boolean,JSONPath=`.status.healthy`

// ForgeDeployment is the Schema for the forgedeployments API.
type ForgeDeployment struct {
	metav1.TypeMeta   `json:",inline"`
	metav1.ObjectMeta `json:"metadata,omitempty"`

	Spec   ForgeDeploymentSpec   `json:"spec,omitempty"`
	Status ForgeDeploymentStatus `json:"status,omitempty"`
}

// +kubebuilder:object:root=true

// ForgeDeploymentList contains a list of ForgeDeployment.
type ForgeDeploymentList struct {
	metav1.TypeMeta `json:",inline"`
	metav1.ListMeta `json:"metadata,omitempty"`
	Items           []ForgeDeployment `json:"items"`
}

func (in *ForgeDeployment) DeepCopyInto(out *ForgeDeployment) {
	*out = *in
	out.TypeMeta = in.TypeMeta
	in.ObjectMeta.DeepCopyInto(&out.ObjectMeta)
	in.Spec.DeepCopyInto(&out.Spec)
	out.Status = in.Status
}

func (in *ForgeDeployment) DeepCopy() *ForgeDeployment {
	if in == nil {
		return nil
	}
	out := new(ForgeDeployment)
	in.DeepCopyInto(out)
	return out
}

func (in *ForgeDeployment) DeepCopyObject() runtime.Object {
	return in.DeepCopy()
}

func (in *ForgeDeploymentList) DeepCopyInto(out *ForgeDeploymentList) {
	*out = *in
	out.TypeMeta = in.TypeMeta
	in.ListMeta.DeepCopyInto(&out.ListMeta)
	if in.Items != nil {
		in, out := &in.Items, &out.Items
		*out = make([]ForgeDeployment, len(*in))
		for i := range *in {
			(*in)[i].DeepCopyInto(&(*out)[i])
		}
	}
}

func (in *ForgeDeploymentList) DeepCopy() *ForgeDeploymentList {
	if in == nil {
		return nil
	}
	out := new(ForgeDeploymentList)
	in.DeepCopyInto(out)
	return out
}

func (in *ForgeDeploymentList) DeepCopyObject() runtime.Object {
	return in.DeepCopy()
}

func (in *ForgeDeploymentSpec) DeepCopyInto(out *ForgeDeploymentSpec) {
	*out = *in
	out.Resources = in.Resources
	if in.Claims != nil {
		in, out := &in.Claims, &out.Claims
		*out = new(UserClaims)
		(*in).DeepCopyInto(*out)
	}
}

func (in *ForgeDeploymentSpec) DeepCopy() *ForgeDeploymentSpec {
	if in == nil {
		return nil
	}
	out := new(ForgeDeploymentSpec)
	in.DeepCopyInto(out)
	return out
}

func (in *UserClaims) DeepCopyInto(out *UserClaims) {
	*out = *in
	if in.Groups != nil {
		in, out := &in.Groups, &out.Groups
		*out = make([]string, len(*in))
		copy(*out, *in)
	}
}

func (in *UserClaims) DeepCopy() *UserClaims {
	if in == nil {
		return nil
	}
	out := new(UserClaims)
	in.DeepCopyInto(out)
	return out
}

func init() {
	SchemeBuilder.Register(&ForgeDeployment{}, &ForgeDeploymentList{})
}
