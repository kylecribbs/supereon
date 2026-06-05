---
sessionID: ses_199fc57a7ffe9SR1VRLOJxukcw
baseMessageCount: 0
updatedAt: 2026-05-26T21:33:57.469Z
---

# I need to have a setting added for k8 clusters. This is where they would define the k8 cluster, their tags, environment, who can access them or use them (group or people or specific workspace). They can add as many k8 clusters as they want and define their expertise

## Current spec

K8s Cluster Registry under Infrastructure section of Admin UI. Two PostgreSQL tables: cluster_registries (admin-managed: name, endpoint, credentials, tags, region, capabilities/descriptors) and workspace_deploy_targets (workspace-level dev/test/prod cluster bindings with namespace mapping). Gateway-api extended with full CRUD /gateway/clusters and deploy-targets routes, plus remote cluster deployment and namespace stats endpoints. Background health polling with green/yellow/red UI status. Same cluster supports multiple environments via different namespaces (forge-<slug>-dev/test/prod). Workspace Settings tab has dropdown selectors for dev/test/prod clusters. Credentials AES-256 encrypted via pgcrypto, supporting all K8s auth formats (kubeconfig, SA token, username/password, individual fields). Tags free-form key-value pairs. Capabilities describe workload types, security boundaries, egress options. Users see full namespace dashboard (pods, services, deployments, PVCs, logs, events, resource usage). Full flow implementation in first iteration. Infrastructure section extensible to docker/swarm/aws types in future. Access control at application level - admins configure who can use each cluster.

## Q&A history

Q: What type of application/system is this for?
A: This is for our platform we haev been creating. I need you to do proper research on our design document and how this works and not assume what so ever. Once you understand that it will make perfefct sense why i am saying i need a capability to define k8 clusters (for deployment). No difference than defining ai models, and databases

Q: What is the main purpose of defining K8 clusters?
A: Again i need you to read the project that we have been building to get more context and it will make sense

Q: How should cluster authentication/credentials be stored?
A: All of the above - flexible credential options

Q: How should environments map to clusters? (Like ModelRegistry has environments map)
A: Maybe we can leverage tags or something?

Q: How should cluster access control work? (You mentioned groups, people, or specific workspaces)
A: A microservice for deployment / pipeline would be best. The user should never have access to the cluster besides what they can see in their workspace. They should be able to see stats for their namespace, poids, etc etc to know what is healthy or not. They can choose what their dev cluster is, their test cluster and their production cluster. They define their namespace (usually should be unique based on their workspace name). Additionally, permission on what they can choose should be defined in the settings by admins

Q: What does 'expertise level' mean for clusters and how is it used?
A: I am not sure what you are asking. you need to provide more context for the question

Q: How should admin configure which workspaces/users can select each cluster?
A: Again this should all be defined within the application we are building. None of this is within the cluster permissiomns or k8 permissions. This is all abstracted

Q: Should the ClusterRegistry controller validate cluster connectivity when registered?
A: Yes it should, but i am not sure this needs to be a crd for clusterregister?? Can this not just be a microservice we own and manage

Q: Should cluster registry be a CRD or PostgreSQL-based service?
A: PostgreSQL in forge-ui - simple, all access/config in one place, no CRD overhead

Q: What fields are needed to define a cluster?
A: Name, endpoint, credentials, tags, region/compliance metadata, cost tier - enhanced

Q: How should cluster credentials be stored in PostgreSQL? (Critical for regulated environments)
A: Encrypted in PostgreSQL using pgcrypto (AES-256) with a platform encryption key

Q: When/how does a workspace get assigned to specific clusters?
A: Both - pick during creation, changeable in settings later

Q: Should the deployment/pipeline microservice be a new service or extend existing gateway-api?
A: Extend gateway-api - add cluster registry routes and deployment logic to existing service

Q: When a workspace is assigned to a cluster, how is the namespace created?
A: Auto-created by the platform when workspace is saved (operator pattern)

Q: What shape should tags have?
A: Free-form key-value pairs (e.g., env=prod, region=us-east, compliance=fisma)

Q: What should the compliance level field represent?
A: I am not sure what you are asking here as it is not clear

Q: When a user deploys to a workspace, how does gateway-api connect to the remote cluster?
A: What is the purpose of the gateway-api? I am confused on how this plays a part

Q: What is the namespace naming convention when a workspace is assigned to a cluster?
A: Auto-generated: forge-<workspace-slug> (same as current design)

Q: Which service should handle connecting to K8s clusters and executing deployments?
A: Gateway-api (existing) - it already has deploy endpoints, just add multi-cluster support

Q: Should the cluster registry be its own table or part of an existing workspace settings table?
A: Two tables: cluster_registries (admin) + workspace_deploy_targets (workspace-level)

Q: What API routes should gateway-api expose for cluster registry?
A: Full CRUD: GET/POST/PUT/DELETE /gateway/clusters + GET/PUT /gateway/workspaces/:id/deploy-targets

Q: Where should cluster management appear in the Forge UI?
A: Lets do a dedicated Infrastructure section as in the future we may expand to deploy on other platforms besides just K8

Q: Should the code/DB/API use generic names now (infrastructure_targets, deploy_targets) or K8s-specific names (k8s_clusters) that get refactored later?
A: For this specific use case it should be k8 and be under infrastructure, but we plan to have other "types" in the future. Like a docker type, or swarm, or aws, etc to deploy

Q: How should users see and select clusters in their workspace?
A: Workspace Settings tab with dropdown selectors for dev/test/prod clusters

Q: How should the platform monitor cluster health and show it to users?
A: Background job polls each cluster every N minutes, stores status in DB, UI shows green/yellow/red

Q: When a workspace selects dev/test/prod clusters, can the same cluster serve multiple environments?
A: Yes - same cluster with different namespaces (e.g., forge-myapp-dev, forge-myapp-test on same cluster)

Q: What cluster/namespace stats should regular users see in their workspace?
A: Full dashboard: pods, services, deployments, PVCs, logs, events, resource usage

Q: What is the cost tier field for? (You mentioned cost tier as a cluster field)
A: I never mentioned that, i am not sure what that is

Q: You originally mentioned users can 'define their expertise' for clusters. Can you clarify what you meant by that?
A: This is just another way to tag or describe an instance. For example, different workload types, different security boundaries, different egress to connect to stuff, etc etc

Q: What should be built in the first iteration?
A: Full flow - admin CRUD, workspace binding, deployment to remote clusters, namespace stats

Q: What specific credential formats should gateway-api support for connecting to clusters?
A: Any and all options. It should support everything that a kubernetes cluster will support

Q: Is there anything else about the K8s cluster settings that we haven't covered?
A: No, I think we've covered everything - ready to build
