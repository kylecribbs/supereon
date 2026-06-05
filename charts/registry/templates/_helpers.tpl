{{/*
Expand the name of the chart.
*/}}
{{- define "registry.name" -}}
{{- default .Chart.Name .Values.nameOverride | trunc 63 | trimSuffix "-" }}
{{- end }}

{{/*
Create a default fully qualified app name.
*/}}
{{- define "registry.fullname" -}}
{{- if .Values.fullnameOverride }}
{{- .Values.fullnameOverride | trunc 63 | trimSuffix "-" }}
{{- else }}
{{- $name := default .Chart.Name .Values.nameOverride }}
{{- if contains $name .Release.Name }}
{{- .Release.Name | trunc 63 | trimSuffix "-" }}
{{- else }}
{{- printf "%s-%s" .Release.Name $name | trunc 63 | trimSuffix "-" }}
{{- end }}
{{- end }}
{{- end }}

{{/*
Common labels
*/}}
{{- define "registry.labels" -}}
helm.sh/chart: {{ include "registry.name" . }}-{{ .Chart.Version | replace "+" "_" }}
{{ include "registry.selectorLabels" . }}
{{- if .Chart.AppVersion }}
app.kubernetes.io/version: {{ .Chart.AppVersion | quote }}
{{- end }}
app.kubernetes.io/managed-by: {{ .Release.Service }}
{{- end }}

{{/*
Selector labels
*/}}
{{- define "registry.selectorLabels" -}}
app.kubernetes.io/name: {{ include "registry.name" . }}
app.kubernetes.io/instance: {{ .Release.Name }}
{{- end }}

{{/*
Create the name of the service account
*/}}
{{- define "registry.serviceAccountName" -}}
{{- if .Values.serviceAccount.create }}
{{- default (include "registry.fullname" .) .Values.serviceAccount.name }}
{{- else }}
{{- default "default" .Values.serviceAccount.name }}
{{- end }}
{{- end }}

{{/*
Return the Registry image reference
*/}}
{{- define "registry.image" -}}
{{- $registry := .Values.harbor.image.registry | default "docker.io" -}}
{{- $repository := .Values.harbor.image.repository | default "goharbor/harbor" -}}
{{- $tag := .Values.harbor.image.tag | default "v2.12.0" -}}
{{- printf "%s/%s:%s" $registry $repository $tag -}}
{{- end }}

{{/*
Return the Trivy image reference
*/}}
{{- define "registry.trivyImage" -}}
{{- printf "%s/%s:%s" (.Values.harbor.image.registry | default "docker.io") (.Values.trivy.image.repository | default "goharbor/trivy-adapter") (.Values.trivy.image.tag | default .Values.harbor.image.tag | default "v2.12.0") -}}
{{- end }}

{{/*
Return the Notary server image reference
*/}}
{{- define "registry.notaryServerImage" -}}
{{- printf "%s/%s:%s" (.Values.harbor.image.registry | default "docker.io") (.Values.notary.server.image.repository | default "goharbor/notary-server-photon") (.Values.notary.server.image.tag | default .Values.harbor.image.tag | default "v2.12.0") -}}
{{- end }}

{{/*
Return the Notary signer image reference
*/}}
{{- define "registry.notarySignerImage" -}}
{{- printf "%s/%s:%s" (.Values.harbor.image.registry | default "docker.io") (.Values.notary.signer.image.repository | default "goharbor/notary-signer-photon") (.Values.notary.signer.image.tag | default .Values.harbor.image.tag | default "v2.12.0") -}}
{{- end }}

{{/*
Return the Redis address
*/}}
{{- define "registry.redisAddress" -}}
{{- if eq .Values.harbor.redis.type "internal" -}}
{{- printf "%s-%s:6379" (include "registry.fullname" .) "redis" -}}
{{- else -}}
{{- .Values.harbor.redis.external.address -}}
{{- end -}}
{{- end }}

{{/*
Return the database URL
*/}}
{{- define "registry.databaseURL" -}}
{{- if eq .Values.harbor.database.type "internal" -}}
{{- printf "postgresql://%s:%s@%s-%s:5432/%s?sslmode=disable" .Values.harbor.database.internal.username .Values.harbor.database.internal.password (include "registry.fullname" .) "database" .Values.harbor.database.internal.database -}}
{{- else -}}
{{- printf "postgresql://%s:%s@%s:%d/%s?sslmode=%s" .Values.harbor.database.external.username .Values.harbor.database.external.password .Values.harbor.database.external.host .Values.harbor.database.external.port .Values.harbor.database.external.database .Values.harbor.database.external.sslmode -}}
{{- end -}}
{{- end }}
