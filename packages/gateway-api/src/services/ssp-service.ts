import { randomUUID } from "node:crypto";
import { writeFileSync, mkdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { listControlIds, getControl } from "@forge/shared/constants";
import type { SSPDocument, NISTControl, ImpactLevel } from "@forge/shared";
import { NotFoundError } from "./deployment-manager.js";

/**
 * Generates System Security Plan (SSP) document drafts.
 *
 * An SSP maps every known NIST 800-53 control to its current implementation
 * status and produces a JSON document that can be exported to compliance
 * tooling or printed for FedRAMP packages.
 */
export class SSPService {
  private readonly outputDir: string;

  /** Default output path for generated SSPs. */
  static readonly DEFAULT_OUTPUT = "/tmp/forge/ssp";

  constructor(outputDir?: string) {
    this.outputDir = outputDir ?? process.env.SSP_OUTPUT_DIR ?? SSPService.DEFAULT_OUTPUT;
  }

  /**
   * Generate an SSP document for the given application and impact level.
   *
   * @param app    - Application name.
   * @param impact - Security impact level ("low" | "moderate" | "high").
   * @returns An object containing the output file path.
   */
  generate(app: string, impact: ImpactLevel): { path: string } {
    if (!app?.trim()) {
      throw new NotFoundError("Application name is required");
    }
    if (!impact) {
      throw new NotFoundError("Impact level is required");
    }

    const controls: NISTControl[] = listControlIds().map((id) => {
      const info = getControl(id);
      return {
        id,
        family: info?.family ?? "UNKNOWN",
        title: info?.title ?? id,
        description: info?.implementation ?? "",
        implementation: info?.implementation ?? "",
        status: "planned" as const,
        evidence: [],
        lastAssessed: new Date().toISOString(),
      };
    });

    const document: SSPDocument = {
      systemName: app,
      impactLevel: impact,
      controls,
      generatedAt: new Date().toISOString(),
      version: "1.0.0",
    };

    // Ensure output directory exists
    if (!existsSync(this.outputDir)) {
      mkdirSync(this.outputDir, { recursive: true });
    }

    const fileName = `ssp-${app}-${impact}-${randomUUID().slice(0, 8)}.json`;
    const filePath = join(this.outputDir, fileName);

    writeFileSync(filePath, JSON.stringify(document, null, 2), "utf-8");

    return { path: filePath };
  }
}
