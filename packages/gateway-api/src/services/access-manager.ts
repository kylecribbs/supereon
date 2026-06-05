import type { AccessRequest, UserClaims } from "@forge/shared";
import type { Store } from "../store/types.js";
import { NotFoundError, ValidationError } from "./deployment-manager.js";
import { tryCreateK8sClient, type K8sClient } from "./k8s-client.js";

/**
 * Manages Just-In-Time (JIT) access requests.
 *
 * Users request temporary elevated access to a namespace, and
 * security-admins (or automated policies) approve or deny them.
 *
 * When a Kubernetes cluster is available, this manager also creates
 * and patches AccessRequest CRD resources so the operator can
 * reconcile RBAC bindings automatically.
 */
export class AccessManager {
  private readonly k8sClient: K8sClient | null;

  constructor(private readonly store: Store) {
    this.k8sClient = tryCreateK8sClient();
  }

  /**
   * Create a new access request for the given user.
   *
   * @param namespace - Target namespace.
   * @param duration  - Requested duration (e.g. "4h", "1d").
   * @param reason    - Business justification.
   * @param claims    - Authenticated user claims.
   * @returns The created {@link AccessRequest}.
   */
  async requestAccess(
    namespace: string,
    duration: string,
    reason: string,
    claims: UserClaims,
  ): Promise<AccessRequest> {
    if (!namespace?.trim()) {
      throw new ValidationError("Field 'namespace' is required");
    }
    if (!duration?.trim()) {
      throw new ValidationError("Field 'duration' is required");
    }
    if (!reason?.trim()) {
      throw new ValidationError("Field 'reason' is required");
    }

    const request = await this.store.createAccessRequest({
      userId: claims.sub,
      namespace,
      duration,
      reason,
    });

    // Also create an AccessRequest CR in Kubernetes so the operator
    // can reconcile RBAC bindings automatically (if cluster available).
    if (this.k8sClient) {
      try {
        const crName = `access-${request.id}`;
        await this.k8sClient.createAccessRequestCR(namespace, {
          apiVersion: "forge.sh/v1",
          kind: "AccessRequest",
          metadata: {
            name: crName,
            namespace,
            labels: {
              "app.kubernetes.io/managed-by": "forge-gateway-api",
              "forge.secureai-forge.io/request-id": request.id,
            },
          },
          spec: {
            userId: claims.sub,
            namespace,
            duration,
            reason,
          },
        });
      } catch {
        // K8s CR creation is best-effort — the in-memory request still works
      }
    }

    return request;
  }

  /**
   * Retrieve a single access request by ID.
   */
  async getRequest(id: string): Promise<AccessRequest> {
    const req = await this.store.getAccessRequest(id);
    if (!req) {
      throw new NotFoundError(`Access request not found: ${id}`);
    }
    return req;
  }

  /**
   * List all access requests, optionally filtered to pending only.
   */
  async listRequests(pendingOnly?: boolean): Promise<AccessRequest[]> {
    return this.store.listAccessRequests(pendingOnly);
  }

  /**
   * Approve a pending access request.
   *
   * @param id         - Request ID.
   * @param approvedBy - Identity of the approving user (from claims).
   */
  async approveRequest(id: string, approvedBy: string): Promise<AccessRequest> {
    const req = await this.store.getAccessRequest(id);
    if (!req) {
      throw new NotFoundError(`Access request not found: ${id}`);
    }
    if (req.status !== "pending") {
      throw new ValidationError(
        `Cannot approve request in status "${req.status}"; expected "pending"`,
      );
    }

    const now = new Date();
    const durationMs = this.parseDuration(req.duration);
    const update: Partial<AccessRequest> = {
      status: "approved",
      approvedBy,
      approvedAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + durationMs).toISOString(),
    };

    await this.store.updateAccessRequest(id, update);

    // Patch the corresponding AccessRequest CR status in Kubernetes
    // so the operator can create the RBAC RoleBinding (best-effort).
    if (this.k8sClient && req.namespace) {
      try {
        const crName = `access-${id}`;
        await this.k8sClient.patchAccessRequestStatus(req.namespace, crName, {
          status: "approved",
          approvedBy,
          approvedAt: now.toISOString(),
          expiresAt: new Date(now.getTime() + durationMs).toISOString(),
        });
      } catch {
        // K8s status update is best-effort
      }
    }

    return (await this.store.getAccessRequest(id))!;
  }

  /**
   * Deny a pending access request.
   */
  async denyRequest(id: string, deniedBy: string): Promise<AccessRequest> {
    const req = await this.store.getAccessRequest(id);
    if (!req) {
      throw new NotFoundError(`Access request not found: ${id}`);
    }
    if (req.status !== "pending") {
      throw new ValidationError(
        `Cannot deny request in status "${req.status}"; expected "pending"`,
      );
    }

    await this.store.updateAccessRequest(id, {
      status: "denied",
      approvedBy: deniedBy,
      approvedAt: new Date().toISOString(),
    });
    return (await this.store.getAccessRequest(id))!;
  }

  /**
   * Crude duration string → milliseconds parser.
   * Supports suffixes: s, m, h, d.
   */
  private parseDuration(duration: string): number {
    const match = /^(\d+)\s*(s|m|h|d)$/.exec(duration.trim());
    if (!match) return 60 * 60 * 1000; // default 1 hour
    const value = parseInt(match[1]!, 10);
    switch (match[2]) {
      case "s": return value * 1000;
      case "m": return value * 60 * 1000;
      case "h": return value * 60 * 60 * 1000;
      case "d": return value * 24 * 60 * 60 * 1000;
      default:  return 60 * 60 * 1000;
    }
  }
}
