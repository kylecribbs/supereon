import type { Command } from "commander";
import chalk from "chalk";
import inquirer from "inquirer";
import type { Language, Framework, ImpactLevel } from "@forge/shared";
import { generateProject } from "../services/template.js";
import { getDnsNameError } from "../utils/validate-name.js";

/**
 * Registers the `forge init <name>` command.
 *
 * Creates a new Forge project with the specified name, language,
 * framework, and security impact level.
 *
 * @param program - The parent Commander program.
 */
export function registerInitCommand(program: Command): void {
  program
    .command("init")
    .description("Create a new Forge project")
    .argument("<name>", "Project name (DNS-safe, e.g. my-app)")
    .option(
      "--lang <lang>",
      "Runtime language (nodejs, python, go)",
    )
    .option(
      "--framework <framework>",
      "Web framework (express, fastify, fastapi, gin, generic)",
    )
    .option(
      "--impact <level>",
      "Security impact level (low, moderate, high)",
    )
    .action(async (name: string, options: { lang?: string; framework?: string; impact?: string }) => {
      try {
        // Validate name
        const nameError = getDnsNameError(name);
        if (nameError) {
          console.error(chalk.red(`\n  ✗ Invalid project name: ${nameError}\n`));
          process.exit(1);
        }

        // Prompt for missing options
        const answers = await inquirer.prompt<{
          language: Language;
          framework: Framework;
          impact: ImpactLevel;
        }>(
          [
            {
              type: "list",
              name: "language",
              message: "Select runtime language:",
              when: () => !options.lang,
              choices: [
                { name: "Node.js", value: "nodejs" },
                { name: "Python", value: "python" },
                { name: "Go", value: "go" },
              ],
            },
            {
              type: "list",
              name: "framework",
              message: "Select web framework:",
              when: () => !options.framework,
              choices: (answersSoFar) => {
                const lang = (options.lang ?? answersSoFar.language ?? "nodejs") as Language;
                switch (lang) {
                  case "nodejs": {
                    return [
                      { name: "Express", value: "express" },
                      { name: "Fastify", value: "fastify" },
                      { name: "Generic", value: "generic" },
                    ];
                  }
                  case "python": {
                    return [
                      { name: "FastAPI", value: "fastapi" },
                      { name: "Generic", value: "generic" },
                    ];
                  }
                  case "go": {
                    return [
                      { name: "Gin", value: "gin" },
                      { name: "Generic", value: "generic" },
                    ];
                  }
                  default: {
                    return [{ name: "Generic", value: "generic" }];
                  }
                }
              },
            },
            {
              type: "list",
              name: "impact",
              message: "Select security impact level:",
              when: () => !options.impact,
              choices: [
                {
                  name: "Low — No regulated data",
                  value: "low",
                },
                {
                  name: "Moderate — Sensitive but unclassified",
                  value: "moderate",
                },
                {
                  name: "High — Regulated/classified data (CUI, ITAR, EAR)",
                  value: "high",
                },
              ],
            },
          ],
        );

        const language = (options.lang ?? answers.language ?? "nodejs") as Language;
        const framework = (options.framework ?? answers.framework ?? "generic") as Framework;
        const impact = (options.impact ?? answers.impact ?? "low") as ImpactLevel;

        console.log(chalk.cyan("\n  Creating project with:"));
        console.log(`    Name:      ${chalk.bold(name)}`);
        console.log(`    Language:  ${chalk.bold(language)}`);
        console.log(`    Framework: ${chalk.bold(framework)}`);
        console.log(`    Impact:    ${chalk.bold(impact)}\n`);

        await generateProject(name, language, framework, impact);
      } catch (error) {
        console.error(
          chalk.red(`\n  ✗ ${(error as Error).message}\n`),
        );
        process.exit(1);
      }
    });
}
