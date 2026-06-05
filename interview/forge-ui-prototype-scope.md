---
sessionID: ses_19f997541ffe7cpmQGw7Ed0Sgl
baseMessageCount: 450
updatedAt: 2026-05-26T00:34:59.768Z
---

# Read DESIGN_FORGE_UI.md and ask me questions one at a time until you have enough detail to start building this for several hours. I want a fully working UI, and to be able to start prompting it to make an application of my choosing. Natively using postgres and other functions i have built. This needs to be a full fledged UI similiar to Kilo code ; however, the goal is for it to be fully self-hosted and for regulated environments. That way they can actually see what its doing, have it deployed in their own pre-accreddited environment, etc. I also want this to be setup for promoting from dev -> test - > prod and a pipeline associated. Lastly the result of this interview should have enough work to keep working for several hours with a working prototype

## Current spec

All decisions finalized for Forge UI prototype build. Stack: Next.js 15 + shadcn/ui + Tailwind. Auth: Basic Auth always (default admin) + OIDC optional. Architecture: Forge UI web app (orchestrator/visual brain) + forked OpenCode in dev containers (code engine). Both built in parallel. AI backend: model-proxy. Workspace: pre-configured dev containers with K8s Deployment + PVC, 1 namespace per workspace. Pipeline: configurable cluster targets per environment (dev→test→prod), deployer maps cluster+namespace. Database: PostgreSQL only for service catalog. Forge UI has its own PostgreSQL (separate from platform). Collaboration: co-editing, session visibility. Scope: full dashboard, AI chat with tool use, workspace containers, terminal, pipeline promotion UI, compliance dashboard. Ready to generate the build plan.

## Q&A history

Q: For the working prototype, how should auth work? The platform uses OIDC in production, but setting up a real IdP (Keycloak, Auth0, etc.) takes time. What do you want for the first several hours of building?
A: I am not sure what you are asking for... Are you asking for the application that is being built with oidc, or the web ui that is developing apps? If it is the latter, oidc should be an add-on that can be configured. Basic Auth should ALWAYS exists and that is how you can backdoor in with the default admin account. So user accounts are 1 in the same. OIDC is just another way to login

Q: For a several-hour prototype session, which of these do you want working by the end? Pick the minimum set that lets you actually prompt it to build an app.
A: Full dashboard + AI chat + workspace + pipeline + compliance — everything in the design doc

Q: The AI engine calls model-proxy at http://model-proxy.shared-services:8080/v1/chat/completions. During development of forge-ui itself, model-proxy is running in the cluster. How should the UI connect to it while you're developing locally?
A: The AI Model proxy IS ONLY used for development. Its the backbone of the entire deving of an application. It is not meant to be used as a service for the code, although that can come later. Our first goal is to just have a service that the internal opencode, agent ui, etc all use

Q: For the UI components (buttons, modals, tables, forms, tabs, etc.) — which approach? This affects how fast we can build and how polished it looks.
A: shadcn/ui — copy-paste components built on Radix, fully customizable, Tailwind-native

Q: For workspace files (code, manifests, configs) — where do they live? The design doc says K8s containers with PVCs. That's the production target, but for a several-hour build session, do we go straight to real K8s containers per workspace, or start simpler?
A: We have a development container that will container all the allowed stuff, So we can have pre-configured container that will have npm or whatever configured, and all teh things to run a webserver from that dev container. It will all be committed to GIT, the forked opencode will run on that dev container and it will also be able to be viewed on the custom UI ai agent context with all of its sessions and all the things it buiilt. Think opencode serve, except its forked and communicates back to the centralized brain ui. The workspaces, users, groups, roles, etc should all run on its own postgres (separate from where the applications are created).

Q: For the dev→test→prod pipeline: what does 'promotion' actually do? The operator already creates per-app namespaces. Does promotion mean deploying the same image to different namespaces, or something else?
A: This will promote to different clusters. Test is to test the new code that is deployed to make sure it still operates as it should. This would be a clone of prod every so often... This would allow it to simulate the code promotion to production to ensure nothing breaks. Same thing to production. Its a different name space

Q: When you say 'forked opencode that communicates back to the centralized brain UI' — what does that mean practically? This determines whether we're maintaining a fork or building an agent engine.
A: I like the idea of building from opencode as that is what kilo code did... This gives us a pretty good working foundation so we dont have to create everything from scratch... But the web ui that we create new projects, create mock uis, connect different databases or easy to choose selection of items (think we have 2-3 databases available we can only choose 1 of those), etc and the actual thing that we communicate with to write code would be opencode; however, it would be tailored specicially for our use case

Q: Pipeline promotes across different clusters. For the prototype session, do we need actual multi-cluster setup, or is the pipeline UI sufficient with a single cluster?
A: I may have mispoke a little. I think it can all be in 1 cluster or it could be multiple clusters. It would be up the people who deploy this service. 1 cluster or 2, or 3. They would choose, for test i want it to deploy to this cluster and this name space, and same thing for prod. The UI that runs and orchestrates everything would have prebuilt clusters to choose from, either 1, or 10, or 100. they would select their promotion of which clusters and namespace

Q: For the prototype session — what do we build first? The forked OpenCode in containers is a dependency for the AI chat. Do we start there, or build the Forge UI first and stub the agent?
A: Both in parallel — scaffold both simultaneously, wire them together as we go

Q: You mentioned users pick from available services (2-3 databases, etc.). What's the initial catalog of services that the UI offers when creating a workspace?
A: PostgreSQL only (platform default) — keep it simple, add more services later
