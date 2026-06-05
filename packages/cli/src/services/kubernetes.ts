import { execSync } from "node:child_process";

/**
 * Executes a command inside a container in the specified pod.
 *
 * @param namespace - Kubernetes namespace.
 * @param pod       - Pod name.
 * @param command   - Command and arguments to execute.
 */
export async function execInPod(
  namespace: string,
  pod: string,
  command: string[],
): Promise<void> {
  const cmd = [
    "kubectl",
    "exec",
    "-n",
    namespace,
    pod,
    "--",
    ...command,
  ];

  try {
    execSync(cmd.join(" "), { stdio: "inherit" });
  } catch (error) {
    throw new Error(
      `Failed to exec in pod ${pod} (ns: ${namespace}): ${(error as Error).message}`,
    );
  }
}

/**
 * Lists pods matching an optional label selector.
 *
 * @param namespace     - Kubernetes namespace.
 * @param labelSelector - Optional label selector (e.g. "app=my-service").
 * @returns Array of pod names.
 */
export async function getPods(
  namespace: string,
  labelSelector?: string,
): Promise<string[]> {
  const selector = labelSelector ? `-l ${labelSelector}` : "";
  const cmd = `kubectl get pods -n ${namespace} ${selector} -o jsonpath='{.items[*].metadata.name}'`;

  try {
    const output = execSync(cmd, { encoding: "utf-8" });
    const names = output.trim().split(/\s+/);
    return names.filter(Boolean);
  } catch (error) {
    throw new Error(
      `Failed to list pods in namespace ${namespace}: ${(error as Error).message}`,
    );
  }
}

/**
 * Streams logs from pods matching the given label selector.
 *
 * @param namespace     - Kubernetes namespace.
 * @param labelSelector - Label selector to identify pods.
 * @param follow        - Whether to follow (tail -f) the logs.
 * @param tail          - Number of recent lines to show.
 */
export async function streamLogs(
  namespace: string,
  labelSelector: string,
  follow?: boolean,
  tail?: number,
): Promise<void> {
  const pods = await getPods(namespace, labelSelector);

  if (pods.length === 0) {
    throw new Error(
      `No pods found in namespace ${namespace} with selector "${labelSelector}"`,
    );
  }

  // Stream logs from the first matching pod
  const pod = pods[0]!;
  const followFlag = follow ? "-f" : "";
  const tailFlag = tail ? `--tail=${tail}` : "";

  const cmd = [
    "kubectl",
    "logs",
    "-n",
    namespace,
    pod,
    followFlag,
    tailFlag,
  ]
    .filter(Boolean)
    .join(" ");

  try {
    execSync(cmd, { stdio: "inherit" });
  } catch (error) {
    throw new Error(
      `Failed to stream logs from pod ${pod}: ${(error as Error).message}`,
    );
  }
}
