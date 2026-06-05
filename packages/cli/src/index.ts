#!/usr/bin/env node

/**
 * @forge/cli — SecureAI Forge CLI
 *
 * The primary developer interface to the SecureAI Forge platform.
 * Handles project initialization, building, deployment, secrets management,
 * database operations, compliance checks, and more.
 *
 * @packageDocumentation
 */

import { createProgram } from "./cli.js";

const program = createProgram();
program.parse(process.argv);
