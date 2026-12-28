/**
 * RETRACE Data Classification & Secret Redaction
 *
 * Classification Tiers:
 * - PUBLIC: Publicly available source information.
 * - USER_PROVIDED: Data explicitly uploaded or submitted by the user.
 * - USER_AUTHORIZED: Data retrieved from a source after explicit user authorization.
 * - SENSITIVE: Potentially sensitive user information.
 * - SECRET: Credentials, access tokens, refresh tokens, private keys, session secrets.
 *
 * MANDATORY ENFORCEMENT RULES:
 * 1. SECRET values must never be rendered in UI.
 * 2. SECRET values must never be written into normal logs.
 * 3. SECRET values must never be sent to AI.
 * 4. SECRET values must never appear in error messages.
 */

import { DataClassification } from '@/types/security';

export const REDACTED_SECRET_MASK = '[REDACTED_SECRET]' as const;

/**
 * Common field names that are inherently SECRET and must never be exposed.
 */
const SECRET_FIELD_PATTERNS = [
  /token/i,
  /secret/i,
  /password/i,
  /passwd/i,
  /private[_-]?key/i,
  /api[_-]?key/i,
  /auth[_-]?header/i,
  /authorization/i,
  /bearer/i,
  /credential/i,
  /session[_-]?id/i,
  /cookie/i,
  /refresh[_-]?token/i,
  /access[_-]?token/i,
  /cert[_-]?key/i,
  /signing[_-]?key/i,
];

/**
 * Pattern matching tokens like JWTs, private key blocks, bearer tokens.
 */
const SECRET_VALUE_PATTERNS = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
  /ey[A-Za-z0-9-_]{10,}\.[A-Za-z0-9-_]{10,}\.[A-Za-z0-9-_]{10,}/g, // JWT
  /(?:bearer|token|apikey|api_key|key|secret|password|passwd)\s*[:=\s]\s*['"]?([A-Za-z0-9_\-.~+/=]{16,})['"]?/gi,
  /(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9_]{20,}/g, // GitHub tokens
  /AIza[0-9A-Za-z-_]{35}/g, // Google API keys
  /(?:sk-|sk-proj-|sk-ant-)[A-Za-z0-9_-]{20,}/g, // OpenAI/Anthropic AI keys
];

/**
 * Masks a secret string value entirely.
 */
export function maskSecret(): string {
  return REDACTED_SECRET_MASK;
}

/**
 * Checks if a key name suggests secret/credential storage.
 */
export function isSecretKey(keyName: string): boolean {
  return SECRET_FIELD_PATTERNS.some((pattern) => pattern.test(keyName));
}

/**
 * Checks if a string value contains potential credentials, private keys, or API tokens.
 */
export function containsSecretPattern(value: string): boolean {
  if (!value || typeof value !== 'string') return false;
  return SECRET_VALUE_PATTERNS.some((pattern) => {
    pattern.lastIndex = 0;
    return pattern.test(value);
  });
}

/**
 * Redacts secret patterns within a free-form string.
 */
export function redactSecretString(text: string): string {
  if (!text || typeof text !== 'string') return text;
  let sanitized = text;
  for (const pattern of SECRET_VALUE_PATTERNS) {
    pattern.lastIndex = 0;
    sanitized = sanitized.replace(pattern, REDACTED_SECRET_MASK);
  }
  return sanitized;
}

/**
 * Deeply sanitizes any object, array, or primitive for safe logging, UI display,
 * error messages, or AI context inclusion.
 *
 * Replaces any keys or values identified as SECRET with '[REDACTED_SECRET]'.
 */
export function sanitizeDataPayload<T>(payload: T, classification?: DataClassification): T {
  if (classification === 'SECRET') {
    return REDACTED_SECRET_MASK as unknown as T;
  }

  if (payload === null || payload === undefined) {
    return payload;
  }

  if (typeof payload === 'string') {
    return redactSecretString(payload) as unknown as T;
  }

  if (typeof payload === 'number' || typeof payload === 'boolean') {
    return payload;
  }

  if (Array.isArray(payload)) {
    return payload.map((item) => sanitizeDataPayload(item)) as unknown as T;
  }

  if (typeof payload === 'object') {
    const result: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(payload as Record<string, unknown>)) {
      if (isSecretKey(key)) {
        result[key] = REDACTED_SECRET_MASK;
      } else if (typeof value === 'string') {
        result[key] = redactSecretString(value);
      } else {
        result[key] = sanitizeDataPayload(value);
      }
    }
    return result as T;
  }

  return payload;
}

/**
 * Enforces secret exclusion in sensitive outbound paths:
 * - UI rendering
 * - Normal logger
 * - AI prompt context
 * - Error messages
 *
 * Throws or returns sanitized data if a secret is discovered.
 */
export function enforceSecretExclusion(
  payload: unknown,
  context: 'ui' | 'logs' | 'ai' | 'error'
): { sanitized: unknown; violated: boolean } {
  let violated = false;

  const inspect = (val: unknown, keyName = ''): unknown => {
    if (val === null || val === undefined) return val;

    if (isSecretKey(keyName)) {
      violated = true;
      return REDACTED_SECRET_MASK;
    }

    if (typeof val === 'string') {
      if (containsSecretPattern(val)) {
        violated = true;
        return redactSecretString(val);
      }
      return val;
    }

    if (Array.isArray(val)) {
      return val.map((item) => inspect(item));
    }

    if (typeof val === 'object') {
      const sanitizedObj: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
        sanitizedObj[k] = inspect(v, k);
      }
      return sanitizedObj;
    }

    return val;
  };

  const sanitized = inspect(payload);

  if (violated && context === 'ai') {
    // When sending to AI, violating least privilege credentials is a critical boundary breach.
    // Return sanitized data with violation flagged.
  }

  return { sanitized, violated };
}

/**
 * Validates that an error message does NOT contain secret keys or tokens.
 */
export function createSafeErrorMessage(error: unknown, fallbackMessage = 'An unexpected error occurred.'): string {
  if (error instanceof Error) {
    return redactSecretString(error.message);
  }
  if (typeof error === 'string') {
    return redactSecretString(error);
  }
  return fallbackMessage;
}
