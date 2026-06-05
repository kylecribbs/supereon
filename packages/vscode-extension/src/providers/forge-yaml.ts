import * as vscode from "vscode";

/**
 * Descriptions for known forge.yaml fields.
 * These appear on hover over YAML keys.
 */
const FIELD_HOVER: Record<string, string> = {
  "apiVersion": "Forge API version (e.g. forge.sh/v1)",
  "kind": "Resource kind — must be \"App\"",
  "metadata.name": "Application name (DNS-safe, lowercase with hyphens)",
  "metadata.version": "Application version (semver)",
  "metadata.description": "Optional description of the application",
  "spec.language": "Runtime language: nodejs, python, or go",
  "spec.framework": "Web framework: express, fastify, fastapi, gin, or generic",
  "spec.impact": "Security impact level: low, moderate, or high",
  "spec.environment": "Target environment: dev, staging, or production",
  "spec.dependencies": "List of external dependencies with approval status",
  "spec.data": "Declared data tables with classification and retention",
  "spec.secrets": "Declared secrets with type and rotation policy",
  "spec.resources": "Container resource limits (cpu, memory)",
  "spec.networking": "Network ingress/egress configuration",
  "spec.models": "AI model usage declarations",
};

/**
 * Hover provider for `forge.yaml` files.
 *
 * Shows field descriptions on hover and provides basic structural
 * validation diagnostics (checks that required fields exist).
 */
export class ForgeYamlHoverProvider implements vscode.HoverProvider {
  /**
   * Provide hover information for a given position in a forge.yaml document.
   */
  provideHover(
    document: vscode.TextDocument,
    position: vscode.Position,
    _token: vscode.CancellationToken,
  ): vscode.Hover | null {
    const line = document.lineAt(position.line).text;

    // Extract the YAML key from the current line
    const keyMatch = line.match(/^\s*(\S+):/);
    if (!keyMatch) return null;

    const key = keyMatch[1]!;

    // Check if this key is a known forge.yaml field
    const hoverText = FIELD_HOVER[key] ?? FIELD_HOVER[`spec.${key}`];
    if (!hoverText) return null;

    return new vscode.Hover(
      new vscode.MarkdownString(
        `**${key}**  \n${hoverText}`,
      ),
    );
  }

  /**
   * Validate a forge.yaml document and return diagnostics.
   *
   * @param document - The text document to validate.
   * @returns Array of diagnostics (warnings/errors).
   */
  validateDocument(
    document: vscode.TextDocument,
  ): vscode.Diagnostic[] {
    const diagnostics: vscode.Diagnostic[] = [];
    const text = document.getText();

    // Simple structural checks without a YAML parser
    const checks: { field: string; message: string; severity: vscode.DiagnosticSeverity }[] = [
      {
        field: "apiVersion",
        message: 'Missing required field "apiVersion" (should be forge.sh/v1)',
        severity: vscode.DiagnosticSeverity.Error,
      },
      {
        field: "kind",
        message: 'Missing required field "kind" (should be App)',
        severity: vscode.DiagnosticSeverity.Error,
      },
      {
        field: "metadata.name",
        message: 'Missing required field "metadata.name"',
        severity: vscode.DiagnosticSeverity.Error,
      },
      {
        field: "metadata.version",
        message: 'Missing required field "metadata.version"',
        severity: vscode.DiagnosticSeverity.Error,
      },
      {
        field: "spec.language",
        message: 'Missing required field "spec.language" (nodejs, python, go)',
        severity: vscode.DiagnosticSeverity.Error,
      },
      {
        field: "spec.framework",
        message: 'Missing required field "spec.framework"',
        severity: vscode.DiagnosticSeverity.Warning,
      },
      {
        field: "spec.impact",
        message: 'Missing required field "spec.impact" (low, moderate, high)',
        severity: vscode.DiagnosticSeverity.Error,
      },
    ];

    for (const check of checks) {
      // Simple existence check — does the field pattern appear in the text?
      const pattern = new RegExp(`^${check.field.replace(/\./g, "\\.")}:`, "m");
      if (!pattern.test(text)) {
        // Report at line 1, column 1 as a general document diagnostic
        diagnostics.push(
          new vscode.Diagnostic(
            new vscode.Range(0, 0, 0, 0),
            check.message,
            check.severity,
          ),
        );
      }
    }

    return diagnostics;
  }
}
