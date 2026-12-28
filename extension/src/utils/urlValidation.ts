/**
 * RETRACE Extension URL Safety Validator
 * Strictly prevents execution on unsafe protocols and browser internal pages.
 */

export interface ExtensionUrlValidation {
  valid: boolean;
  reason?: string;
  scheme?: string;
  domain?: string;
}

const DISALLOWED_SCHEMES = [
  'chrome:',
  'chrome-extension:',
  'edge:',
  'about:',
  'file:',
  'javascript:',
  'data:',
  'blob:',
  'view-source:',
  'devtools:',
  'brave:',
  'opera:',
  'moz-extension:',
];

export function isSafeExtensionUrl(rawUrl: string): ExtensionUrlValidation {
  if (!rawUrl || typeof rawUrl !== 'string' || rawUrl.trim() === '') {
    return { valid: false, reason: 'URL cannot be empty' };
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { valid: false, reason: 'Malformed URL structure' };
  }

  const scheme = parsed.protocol.toLowerCase();

  if (DISALLOWED_SCHEMES.includes(scheme)) {
    return {
      valid: false,
      scheme,
      reason: `Capture unsupported on browser internal or unsafe protocol '${scheme}'`,
    };
  }

  if (scheme !== 'http:' && scheme !== 'https:') {
    return {
      valid: false,
      scheme,
      reason: `Protocol '${scheme}' not supported. Only http: and https: are allowed.`,
    };
  }

  // Reject embedded credentials in URLs (e.g. https://user:pass@example.com)
  if (parsed.username || parsed.password) {
    return {
      valid: false,
      scheme,
      reason: 'URLs with embedded credentials are prohibited.',
    };
  }

  return {
    valid: true,
    scheme,
    domain: parsed.hostname,
  };
}
