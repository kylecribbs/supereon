import ora, { type Ora } from "ora";
import chalk from "chalk";

/**
 * Thin wrapper around `ora` providing consistent progress indication
 * across the CLI tooling.
 *
 * @example
 * const spinner = createSpinner("Building image...");
 * spinner.start();
 * // ... do work ...
 * spinner.succeed("Image built successfully");
 */
export class Spinner {
  private readonly ora: Ora;

  /**
   * @param text - The initial spinner message.
   */
  constructor(text: string) {
    this.ora = ora({ text, color: "cyan" });
  }

  /** Start the spinner with the current text. */
  start(): void {
    this.ora.start();
  }

  /**
   * Update the spinner message.
   * @param text - New message text.
   */
  setText(text: string): void {
    this.ora.text = text;
  }

  /**
   * Mark the operation as succeeded.
   * @param text - Optional success message.
   */
  succeed(text?: string): void {
    this.ora.succeed(chalk.green(text ?? this.ora.text));
  }

  /**
   * Mark the operation as failed.
   * @param text - Optional failure message.
   */
  fail(text?: string): void {
    this.ora.fail(chalk.red(text ?? this.ora.text));
  }

  /**
   * Mark the operation with a warning symbol.
   * @param text - Optional warning message.
   */
  warn(text?: string): void {
    this.ora.warn(chalk.yellow(text ?? this.ora.text));
  }

  /** Stop the spinner. */
  stop(): void {
    this.ora.stop();
  }
}

/**
 * Create a new {@link Spinner} instance.
 *
 * @param text - The initial spinner message.
 * @returns A new Spinner instance.
 */
export function createSpinner(text: string): Spinner {
  return new Spinner(text);
}
