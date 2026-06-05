import { mkdirSync, writeFileSync, existsSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import Handlebars from "handlebars";
import { execSync } from "node:child_process";
import type { Language, Framework, ImpactLevel } from "@forge/shared";
import { createSpinner } from "./spinner.js";

/**
 * Locates the templates directory relative to this source file.
 * Works both at development time (TypeScript) and after compilation.
 */
function getTemplatesDir(): string {
  const currentFile = fileURLToPath(import.meta.url);
  const currentDir = dirname(currentFile);

  // In dev: packages/cli/src/services/template.ts -> packages/cli/src/templates
  // In dist: packages/cli/dist/services/template.js -> packages/cli/dist/templates
  const base = currentDir.includes("dist")
    ? join(currentDir, "..", "templates")
    : join(currentDir, "..", "templates");

  return base;
}

/**
 * Reads a Handlebars template file and compiles it.
 *
 * @param templatePath - Path relative to the templates directory.
 * @returns Compiled template function.
 */
function loadTemplate(templatePath: string): Handlebars.TemplateDelegate {
  const fullPath = join(getTemplatesDir(), templatePath);
  const source = readFileSync(fullPath, "utf-8");
  return Handlebars.compile(source, { strict: true });
}

/**
 * Context object passed to all templates during project generation.
 */
interface TemplateContext {
  name: string;
  language: Language;
  framework: Framework;
  impact: ImpactLevel;
  version: string;
}

/**
 * Generates a new Forge project from templates.
 *
 * @param name      - The project/app name.
 * @param language  - Runtime language (e.g. "nodejs", "python").
 * @param framework - Web framework (e.g. "express", "fastapi").
 * @param impact    - Security impact level.
 */
export async function generateProject(
  name: string,
  language: Language,
  framework: Framework,
  impact: ImpactLevel,
): Promise<void> {
  const spinner = createSpinner(`Generating project: ${name}`);
  spinner.start();

  const ctx: TemplateContext = {
    name,
    language,
    framework,
    impact,
    version: "0.1.0",
  };

  const projectDir = join(process.cwd(), name);

  try {
    // Create directory structure
    const dirs = [
      projectDir,
      join(projectDir, "src"),
      join(projectDir, "manifests"),
    ];

    for (const dir of dirs) {
      if (!existsSync(dir)) {
        mkdirSync(dir, { recursive: true });
      }
    }

    // Generate files from templates
    const files: Array<{ template: string; output: string }> = [];

    if (language === "nodejs") {
      files.push(
        { template: "nodejs/forge.yaml.hbs", output: "forge.yaml" },
        { template: "nodejs/Dockerfile.hbs", output: "Dockerfile" },
        { template: "nodejs/package.json.hbs", output: "package.json" },
        { template: "nodejs/src/main.ts.hbs", output: "src/main.ts" },
      );
    } else if (language === "python") {
      files.push(
        { template: "python/forge.yaml.hbs", output: "forge.yaml" },
        { template: "python/Dockerfile.hbs", output: "Dockerfile" },
        {
          template: "python/requirements.txt.hbs",
          output: "requirements.txt",
        },
        { template: "python/src/main.py.hbs", output: "src/main.py" },
      );
    }

    for (const { template, output } of files) {
      const compiled = loadTemplate(template);
      const content = compiled(ctx);
      writeFileSync(join(projectDir, output), content, "utf-8");
    }

    spinner.setText("Initializing git repository...");

    // Initialize git repo
    try {
      execSync("git init", { cwd: projectDir, stdio: "pipe" });
      execSync("git add -A", { cwd: projectDir, stdio: "pipe" });
      execSync(
        'git commit -m "Initial commit: scaffolded by Forge CLI"',
        {
          cwd: projectDir,
          stdio: "pipe",
        },
      );
    } catch {
      // Git init is optional; warn but don't fail
      spinner.warn("Could not initialize git repository");
    }

    spinner.succeed(`Project "${name}" created successfully!`);

    // Print next steps
    console.log("");
    console.log("  Next steps:");
    console.log(`    cd ${name}`);
    console.log(`    forge build`);
    console.log(`    forge deploy --env dev`);
    console.log("");
  } catch (error) {
    spinner.fail("Project generation failed");
    throw new Error(
      `Failed to generate project: ${(error as Error).message}`,
    );
  }
}
