/**
 * @forge/shared — Shared types, constants, and utilities for SecureAI Forge.
 *
 * This package is the foundation for all other Forge packages.
 * It provides:
 * - Type definitions for configuration, models, deployments, policies, etc.
 * - Environment-specific constants and classification tiers
 * - Validation functions for forge.yaml, model registries, and ABAC policies
 * - Utility functions for naming, version comparison, and hashing
 *
 * @packageDocumentation
 */

export * from "./types/index.js";
export * from "./constants/index.js";
export * from "./validation/index.js";
export * from "./utils/index.js";
