import * as vscode from "vscode";
import { runCommand } from "../services/forge-cli";

const LANG_MAP: Record<string, string> = {
  "Node.js": "nodejs",
  Python: "python",
  Go: "go",
};

const FRAMEWORK_MAP: Record<string, string[]> = {
  nodejs: ["express", "fastify", "generic"],
  python: ["fastapi", "generic"],
  go: ["gin", "generic"],
};

const IMPACT_ITEMS = [
  { label: "Low", description: "No regulated data" },
  {
    label: "Moderate",
    description: "Sensitive but unclassified",
  },
  {
    label: "High",
    description: "Regulated/classified data (CUI, ITAR, EAR)",
  },
];

/**
 * `Forge: Init Project` command.
 *
 * Guides the user through a QuickPick wizard to select language,
 * framework, and impact level, then runs `forge init <name> [options]`.
 * Finally opens the generated `forge.yaml` in the editor.
 */
export async function forgeInit(): Promise<void> {
  // 1. Project name
  const name = await vscode.window.showInputBox({
    prompt: "Project name (DNS-safe, e.g. my-app)",
    placeHolder: "my-app",
    validateInput: (value: string) =>
      /^[a-z][a-z0-9-]*$/.test(value) ? null : "Must start with a letter and contain only lowercase letters, digits, and hyphens",
  });
  if (!name) return;

  // 2. Language
  const language = await vscode.window.showQuickPick(
    Object.keys(LANG_MAP),
    { placeHolder: "Select runtime language" },
  );
  if (!language) return;
  const langArg = LANG_MAP[language]!;

  // 3. Framework
  const frameworks = FRAMEWORK_MAP[langArg]!;
  const framework = await vscode.window.showQuickPick(frameworks, {
    placeHolder: "Select web framework",
  });
  if (!framework) return;

  // 4. Impact level
  const impact = await vscode.window.showQuickPick(IMPACT_ITEMS, {
    placeHolder: "Select security impact level",
  });
  if (!impact) return;

  // 5. Execute forge init
  await vscode.window.withProgress(
    {
      location: vscode.ProgressLocation.Notification,
      title: "Initializing Forge project…",
      cancellable: false,
    },
    async () => {
      try {
        await runCommand([
          "init",
          name,
          "--lang",
          langArg,
          "--framework",
          framework,
          "--impact",
          impact.label.toLowerCase(),
        ]);

        vscode.window.showInformationMessage(
          `Project "${name}" created successfully`,
        );

        // Open forge.yaml if we have a workspace
        const workspaceRoot = vscode.workspace.workspaceFolders?.[0];
        if (workspaceRoot) {
          const forgeYamlPath = vscode.Uri.joinPath(
            workspaceRoot.uri,
            name,
            "forge.yaml",
          );
          try {
            const doc = await vscode.workspace.openTextDocument(forgeYamlPath);
            await vscode.window.showTextDocument(doc);
          } catch {
            // forge.yaml may be at the root level depending on CLI behaviour
            const rootYaml = vscode.Uri.joinPath(
              workspaceRoot.uri,
              "forge.yaml",
            );
            try {
              const doc = await vscode.workspace.openTextDocument(rootYaml);
              await vscode.window.showTextDocument(doc);
            } catch {
              // Not found — that's fine, user can open manually
            }
          }
        }
      } catch (error) {
        vscode.window.showErrorMessage(
          `Init failed: ${(error as Error).message}`,
        );
      }
    },
  );
}
