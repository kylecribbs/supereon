/**
 * The type of secret declaration.
 */
export type SecretType = "vault-ref" | "generated" | "opaque";

/**
 * A secret declared in the Forge application configuration.
 */
export interface SecretDeclaration {
  name: string;
  type: SecretType;
  path?: string;
  rotation?: string;
}

/**
 * A secret that has been mounted into a running container.
 */
export interface SecretMount {
  name: string;
  value: string;
  type: SecretType;
  mountedAt: string;
  expiresAt?: string;
}
