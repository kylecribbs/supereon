# SecureAI Forge Operator Makefile

# Image URL to use for building/pushing
IMG ?= secureai-forge/operator:latest
CRD_OPTIONS ?= "crd:crdVersions=v1,allowDangerousTypes=true"

# Get the currently used golang install path (in GOPATH/bin, else GOBIN)
ifeq (,$(shell go env GOBIN))
GOBIN=$(shell go env GOPATH)/bin
else
GOBIN=$(shell go env GOBIN)
endif

# Setting SHELL to bash allows bash commands to be executed by recipes.
SHELL = /usr/bin/env bash -o pipefail
.SHELLFLAGS = -ec

# Tool binaries
CONTROLLER_GEN ?= $(GOBIN)/controller-gen
ENVTEST ?= $(GOBIN)/setup-envtest

.PHONY: all
all: build

##@ Development

.PHONY: manifests
manifests: controller-gen ## Generate CRD manifests and RBAC
	$(CONTROLLER_GEN) rbac:roleName=manager-role crd webhook paths="./..." output:crd:artifacts:config=config/crd/bases

.PHONY: generate
generate: controller-gen ## Generate code (e.g., deepcopy)
	$(CONTROLLER_GEN) object:headerFile="hack/boilerplate.go.txt" paths="./..."

.PHONY: controller-gen
controller-gen: ## Install controller-gen locally if needed
	$(call go-install-tool,$(CONTROLLER_GEN),sigs.k8s.io/controller-tools/cmd/controller-gen@v0.17.0)

# go-install-tool will 'go install' any package and copy to GOBIN.
define go-install-tool
@[ -f $(1) ] || { \
set -e; \
package=$(2); \
echo "Downloading $${package}"; \
GOBIN=$(GOBIN) go install $${package}; \
}
endef

.PHONY: fmt
fmt: ## Run go fmt against code
	go fmt ./...

.PHONY: vet
vet: ## Run go vet against code
	go vet ./...

.PHONY: test
test: fmt vet ## Run tests
	go test ./... -coverprofile coverage.out

.PHONY: lint
lint: ## Run golangci-lint
	golangci-lint run ./...

##@ Build

.PHONY: build
build: generate fmt vet ## Build operator binary
	go build -o bin/manager cmd/main.go

.PHONY: run
run: generate fmt vet ## Run locally
	go run ./cmd/main.go

.PHONY: docker-build
docker-build: ## Build Docker image
	docker build -t ${IMG} .

.PHONY: docker-push
docker-push: ## Push Docker image
	docker push ${IMG}

##@ Deployment

.PHONY: install
install: ## Install CRDs into a cluster
	kubectl apply -f config/crd/

.PHONY: uninstall
uninstall: ## Uninstall CRDs from a cluster
	kubectl delete -f config/crd/

.PHONY: deploy
deploy: ## Deploy controller to a cluster
	kubectl apply -k config/default/

.PHONY: undeploy
undeploy: ## Remove controller from a cluster
	kubectl delete -k config/default/

##@ Helpers

.PHONY: help
help: ## Display this help
	@awk 'BEGIN {FS = ":.*##"; printf "\nUsage:\n  make \033[36m<target>\033[0m\n\n"} /^[a-zA-Z_0-9-]+:.*?##/ { printf "  \033[36m%-15s\033[0m %s\n", $$1, $$2 } /^##@/ { printf "\n\033[1m%s\033[0m\n", substr($$0, 5) }' $(MAKEFILE_LIST)
