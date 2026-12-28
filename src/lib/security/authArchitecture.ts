/**
 * RETRACE Authentication Architecture Preparation
 *
 * NOTE: Authentication is NOT implemented at this stage.
 * This module defines the architectural contracts, interfaces, and security guidelines
 * for future authentication integration.
 *
 * CRITICAL SECURITY INVARIANTS:
 * 1. DO NOT implement custom password storage or custom password hashing.
 *    Always delegate credential handling to a battle-tested provider
 *    (e.g., Auth.js / NextAuth, OAuth 2.0 with PKCE, WebAuthn / Passkeys, or Argon2id via provider).
 * 2. Never store plaintext tokens or session secrets.
 * 3. Enforce strict cookie security attributes.
 * 4. Support instant session revocation and rotation.
 * 5. Mandatory MFA readiness for administrative/elevated forensic actions.
 */

export interface FutureAuthSession {
  sessionId: string;
  userId: string;
  role: 'investigator' | 'auditor' | 'admin';
  createdAt: string;
  expiresAt: string;
  lastActiveAt: string;
  isMfaVerified: boolean;
  ipMasked?: string;
  userAgentHash?: string;
}

export interface FutureMfaConfig {
  enabled: boolean;
  type: 'totp' | 'webauthn_passkey' | 'hardware_key';
  backupCodesCount: number;
}

/**
 * Standard Secure Cookie Settings Specification.
 * To be enforced on all future authentication cookies.
 */
export const SECURE_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'strict' as const,
  path: '/',
  maxAge: 7 * 24 * 60 * 60, // 7 days maximum session age
  priority: 'high' as const,
};

/**
 * Architectural specification for trusted authentication provider handoff.
 */
export interface AuthProviderSpecification {
  providerName: string;
  supportedMethods: ('oauth_pkce' | 'webauthn' | 'oidc')[];
  passwordStorageRule: 'DELEGATE_TO_TRUSTED_PROVIDER_ONLY_NEVER_CUSTOM';
  mfaSupported: boolean;
  sessionRevocationEndpointReady: boolean;
}

/**
 * Anti-pattern advisory and architecture guardrails.
 */
export const AUTH_SECURITY_GUARDRAILS = {
  customPasswordStorage: 'FORBIDDEN: Do not create local database password tables.',
  tokenStorage: 'FORBIDDEN: Never write raw JWT/OAuth tokens into localStorage.',
  sessionTransport: 'REQUIRED: Authentication session identifiers must be transported via HttpOnly, Secure, SameSite=Strict cookies.',
  rotation: 'REQUIRED: Session ID must rotate on privilege elevation and MFA verification.',
} as const;
