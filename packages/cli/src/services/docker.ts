import { execSync } from "node:child_process";
import { createSpinner } from "./spinner.js";

/**
 * Result of a container image vulnerability scan.
 */
export interface ScanResult {
  /** Number of critical vulnerabilities found. */
  critical: number;
  /** Number of high severity vulnerabilities found. */
  high: number;
  /** Number of medium severity vulnerabilities found. */
  medium: number;
  /** Number of low severity vulnerabilities found. */
  low: number;
  /** Raw scan summary string. */
  summary: string;
}

/**
 * Builds a Docker image and returns its digest.
 *
 * @param context    - Build context directory.
 * @param tag        - Image tag (e.g. "my-app:latest").
 * @param dockerfile - Optional path to Dockerfile (defaults to `${context}/Dockerfile`).
 * @returns The image digest (SHA256).
 */
export async function buildImage(
  context: string,
  tag: string,
  dockerfile?: string,
): Promise<string> {
  const spinner = createSpinner("Building Docker image...");
  spinner.start();

  try {
    const df = dockerfile ?? `${context}/Dockerfile`;
    const cmd = `docker build -t ${tag} -f ${df} ${context}`;
    execSync(cmd, { stdio: "pipe" });

    // Inspect the image to get the digest
    const inspectCmd = `docker inspect --format='{{index .RepoDigests 0}}' ${tag}`;
    const inspectOut = execSync(inspectCmd, { encoding: "utf-8" }).trim();

    // Extract the digest part after the @
    const digest = inspectOut.includes("@")
      ? inspectOut.split("@")[1]!
      : "unknown";

    spinner.succeed(`Image built: ${tag}`);
    return digest;
  } catch (error) {
    spinner.fail("Docker build failed");
    throw new Error(
      `Docker build failed: ${(error as Error).message}`,
    );
  }
}

/**
 * Tags an existing image with a new tag.
 *
 * @param source - Source image reference.
 * @param target - Target image reference.
 */
export async function tagImage(
  source: string,
  target: string,
): Promise<void> {
  const spinner = createSpinner(`Tagging image as ${target}...`);
  spinner.start();

  try {
    execSync(`docker tag ${source} ${target}`, { stdio: "pipe" });
    spinner.succeed(`Image tagged: ${target}`);
  } catch (error) {
    spinner.fail("Tagging failed");
    throw new Error(
      `Failed to tag image: ${(error as Error).message}`,
    );
  }
}

/**
 * Runs Trivy vulnerability scan on a Docker image.
 *
 * @param image - Image reference to scan.
 * @returns The scan result summary.
 */
export async function scanImage(image: string): Promise<ScanResult> {
  const spinner = createSpinner(`Scanning ${image} for vulnerabilities...`);
  spinner.start();

  try {
    const output = execSync(`trivy image --quiet --format json ${image}`, {
      encoding: "utf-8",
    });

    const report = JSON.parse(output);
    const results = report.Results ?? [];

    let critical = 0;
    let high = 0;
    let medium = 0;
    let low = 0;

    for (const result of results) {
      const vulnerabilities = result.Vulnerabilities ?? [];
      for (const vuln of vulnerabilities) {
        switch (vuln.Severity) {
          case "CRITICAL": {
            critical++;
            break;
          }
          case "HIGH": {
            high++;
            break;
          }
          case "MEDIUM": {
            medium++;
            break;
          }
          case "LOW": {
            low++;
            break;
          }
        }
      }
    }

    const summary = `Found ${critical} critical, ${high} high, ${medium} medium, ${low} low`;
    spinner.succeed(`Scan complete: ${summary}`);

    return { critical, high, medium, low, summary };
  } catch (error) {
    spinner.warn("Trivy scan failed or not installed — skipping");
    return { critical: 0, high: 0, medium: 0, low: 0, summary: "Scan skipped" };
  }
}
