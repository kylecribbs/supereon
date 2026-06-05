import * as fs from "node:fs/promises";
import * as path from "node:path";
import { SSPDocument, ControlMapping, POAMItem } from "./types.js";
import { generateControlMapping } from "./services/control-mapper.js";
import { EvidenceCollector } from "./services/evidence.js";
import { DocumentGenerator } from "./services/document.js";

export interface SSPOptions {
  systemName: string;
  impactLevel: "low" | "moderate" | "high";
  outputPath?: string;
  preparedBy?: string;
  preparedFor?: string;
}

const DEFAULT_PREPARED_BY = "SecureAI Forge Platform Team";
const DEFAULT_PREPARED_FOR = "Authorizing Official";
const SSP_VERSION = "1.0.0";

/**
 * Generates complete System Security Plan (SSP) documents for the
 * SecureAI Forge platform based on NIST SP 800-53 control mappings.
 */
export class SSPGenerator {
  private evidenceCollector: EvidenceCollector;
  private documentGenerator: DocumentGenerator;

  constructor() {
    this.evidenceCollector = new EvidenceCollector();
    this.documentGenerator = new DocumentGenerator();
  }

  /**
   * Generate a complete SSP document for the given options.
   *
   * This method:
   * 1. Generates control mappings based on the impact level
   * 2. Collects evidence artifacts for each control
   * 3. Builds the full SSP document structure
   * 4. Optionally writes output files
   */
  async generate(options: SSPOptions): Promise<SSPDocument> {
    const now = new Date().toISOString();
    const dateStr = now.split("T")[0]!;

    // 1. Generate control mappings
    const controls = generateControlMapping(options.impactLevel);

    // 2. Collect evidence (mock data for now)
    const evidenceSources = controls.flatMap(
      (ctrl) => ctrl.evidenceSources
    );
    // Deduplicate
    const uniqueSources = [...new Set(evidenceSources)];
    const _evidence = await this.evidenceCollector.collectEvidence(
      uniqueSources.map((ref) => ({
        type: ref.startsWith("policies/")
          ? ("opa-policy" as const)
          : ref.startsWith("charts/")
            ? ("helm-config" as const)
            : ref.startsWith("pipeline/")
              ? ("pipeline-scan" as const)
              : ref.startsWith("operator/") || ref.startsWith("packages/")
                ? ("operator-crd" as const)
                : ("manual" as const),
        name: ref.split("/").pop() ?? ref,
        description: `Evidence source: ${ref}`,
        reference: ref,
      }))
    );
    // Attach evidence references to control mappings (placeholder)
    void _evidence;

    // 3. Build POA&M items based on partial/planned controls
    const poamItems = this.buildPOAMItems(controls, dateStr);

    // 4. Assemble SSP document
    const ssp: SSPDocument = {
      systemName: options.systemName,
      systemId: `FORGE-${options.systemName.replace(/[^a-zA-Z0-9]/g, "-").toUpperCase()}`,
      impactLevel: options.impactLevel,
      preparedBy: options.preparedBy ?? DEFAULT_PREPARED_BY,
      preparedFor: options.preparedFor ?? DEFAULT_PREPARED_FOR,
      date: dateStr,
      version: SSP_VERSION,
      controls,
      poamItems,
    };

    return ssp;
  }

  /**
   * Write the SSP document to files in the specified output directory.
   * Generates:
   * - README.md: Full SSP document
   * - poam.md: Standalone POA&M table
   * - ato-summary.md: ATO package summary
   */
  async writeToFile(
    ssp: SSPDocument,
    outputDir: string
  ): Promise<string[]> {
    await fs.mkdir(outputDir, { recursive: true });

    const files: string[] = [];

    // Full SSP
    const sspPath = path.join(outputDir, "README.md");
    const sspContent = this.documentGenerator.generateSSP(ssp);
    await fs.writeFile(sspPath, sspContent, "utf-8");
    files.push(sspPath);

    // Standalone POA&M
    if (ssp.poamItems.length > 0) {
      const poamPath = path.join(outputDir, "poam.md");
      const poamContent = this.documentGenerator.generatePOAM(
        ssp.poamItems
      );
      await fs.writeFile(poamPath, poamContent, "utf-8");
      files.push(poamPath);
    }

    // ATO Summary
    const atoPath = path.join(outputDir, "ato-summary.md");
    const atoContent = this.documentGenerator.generateATOSummary(ssp);
    await fs.writeFile(atoPath, atoContent, "utf-8");
    files.push(atoPath);

    return files;
  }

  /**
   * Build POA&M items from control mappings where status is not "implemented".
   */
  private buildPOAMItems(
    controls: ControlMapping[],
    _dateStr: string
  ): POAMItem[] {
    const items: POAMItem[] = [];
    const nonImplemented = controls.filter(
      (c) => c.status !== "implemented"
    );

    for (let i = 0; i < nonImplemented.length; i++) {
      const ctrl = nonImplemented[i]!;
      const futureDate = new Date();
      futureDate.setDate(futureDate.getDate() + 90 * (i + 1));
      const completionDate = futureDate.toISOString().split("T")[0]!;

      items.push({
        id: `POAM-${String(i + 1).padStart(3, "0")}`,
        controlId: ctrl.controlId,
        weakness: `Control ${ctrl.controlId} (${ctrl.controlName}) is currently ${ctrl.status}. Implementation requires completing evidence collection and validation.`,
        severity:
          ctrl.controlId.startsWith("AC") ||
          ctrl.controlId.startsWith("IA")
            ? "high"
            : ctrl.controlId.startsWith("SC") ||
                ctrl.controlId.startsWith("AU")
              ? "moderate"
              : "low",
        remediationPlan: `Implement full coverage for ${ctrl.controlId}: ${ctrl.implementation.substring(0, 120)}...`,
        scheduledCompletion: completionDate,
        status: "open",
      });
    }

    return items;
  }
}
