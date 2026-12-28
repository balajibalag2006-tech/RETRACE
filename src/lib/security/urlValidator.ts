/**
 * RETRACE URL Security Validator
 *
 * Designed to prevent Server-Side Request Forgery (SSRF), internal network scanning,
 * and unsafe protocol exploitation.
 *
 * Strict Security Rules:
 * - Allowed initial protocols: http:, https: ONLY.
 * - Disallowed protocols: ftp:, file:, javascript:, data:, blob:, ws:, wss:, etc.
 * - Blocks:
 *   - Localhost hostnames ('localhost', '*.localhost', 'localhost.localdomain')
 *   - Loopback IPs (127.0.0.0/8, ::1, 0.0.0.0)
 *   - Private network IPv4 (RFC 1918: 10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16, 100.64.0.0/10)
 *   - Link-local addresses (169.254.0.0/16, fe80::/10)
 *   - Cloud metadata services (169.254.169.254, metadata.google.internal)
 *   - Internal domains (.local, .internal, .lan, .corp, .home, .arpa)
 *
 * NOTE: This is a safe validation utility. RETRACE does NOT implement autonomous crawling.
 */

export interface UrlSecurityConfig {
  allowedProtocols?: string[];
  allowPrivateNetworks?: boolean;
  maxRedirectHops?: number;
  requestTimeoutMs?: number;
  maxResponseSizeBytes?: number;
  allowedContentTypes?: string[];
}

export const DEFAULT_URL_SECURITY_CONFIG: Required<UrlSecurityConfig> = {
  allowedProtocols: ['http:', 'https:'],
  allowPrivateNetworks: false,
  maxRedirectHops: 3,
  requestTimeoutMs: 5000, // 5 second safeguard timeout
  maxResponseSizeBytes: 2 * 1024 * 1024, // 2MB max header/digest size limit
  allowedContentTypes: [
    'text/html',
    'application/json',
    'text/plain',
    'application/xml',
    'text/xml',
  ],
};

export interface UrlValidationResult {
  valid: boolean;
  sanitizedUrl?: string;
  reason?: string;
  blockedType?: 'protocol' | 'localhost' | 'loopback' | 'private_ip' | 'link_local' | 'metadata' | 'internal_tld' | 'malformed';
}

/**
 * Checks if an IPv4 address belongs to a reserved or private range.
 */
function isPrivateOrReservedIpv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((p) => isNaN(p) || p < 0 || p > 255)) {
    return false;
  }

  const [b0, b1] = parts;

  // 0.0.0.0/8
  if (b0 === 0) return true;

  // 127.0.0.0/8 (Loopback)
  if (b0 === 127) return true;

  // 10.0.0.0/8 (RFC 1918)
  if (b0 === 10) return true;

  // 172.16.0.0/12 (RFC 1918)
  if (b0 === 172 && b1 >= 16 && b1 <= 31) return true;

  // 192.168.0.0/16 (RFC 1918)
  if (b0 === 192 && b1 === 168) return true;

  // 169.254.0.0/16 (Link-local, AWS/GCP metadata 169.254.169.254)
  if (b0 === 169 && b1 === 254) return true;

  // 100.64.0.0/10 (Carrier-grade NAT)
  if (b0 === 100 && b1 >= 64 && b1 <= 127) return true;

  // 192.0.2.0/24, 198.51.100.0/24, 203.0.113.0/24 (Documentation ranges)
  if (b0 === 192 && b1 === 0 && parts[2] === 2) return true;
  if (b0 === 198 && b1 === 51 && parts[2] === 100) return true;
  if (b0 === 203 && b1 === 0 && parts[2] === 113) return true;

  // 224.0.0.0/4 (Multicast) & 240.0.0.0/4 (Reserved)
  if (b0 >= 224) return true;

  return false;
}

/**
 * Checks if an IPv6 address is loopback, unique local, or link local.
 */
function isPrivateOrReservedIpv6(ipv6: string): boolean {
  const normalized = ipv6.toLowerCase().replace(/^\[|\]$/g, '');

  // Loopback (::1) or unspecified (::)
  if (normalized === '::1' || normalized === '::') return true;

  // Unique local addresses fc00::/7 (fc00:: - fdff::)
  if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true;

  // Link-local unicast fe80::/10
  if (normalized.startsWith('fe80')) return true;

  // IPv4-mapped IPv6 (::ffff:127.0.0.1, etc.)
  if (normalized.startsWith('::ffff:')) {
    const ipv4Part = normalized.replace('::ffff:', '');
    return isPrivateOrReservedIpv4(ipv4Part);
  }

  return false;
}

/**
 * Validates a target URL against SSRF and network isolation rules.
 */
export function validateTargetUrl(
  inputUrl: string,
  config: UrlSecurityConfig = {}
): UrlValidationResult {
  const mergedConfig = { ...DEFAULT_URL_SECURITY_CONFIG, ...config };

  if (!inputUrl || typeof inputUrl !== 'string' || inputUrl.trim() === '') {
    return { valid: false, reason: 'URL must not be empty.', blockedType: 'malformed' };
  }

  let parsed: URL;
  try {
    parsed = new URL(inputUrl.trim());
  } catch {
    return {
      valid: false,
      reason: 'Malformed URL: Failed to parse URL structure.',
      blockedType: 'malformed',
    };
  }

  // 1. Protocol Validation
  if (!mergedConfig.allowedProtocols.includes(parsed.protocol)) {
    return {
      valid: false,
      reason: `Unsafe protocol '${parsed.protocol}'. Only ${mergedConfig.allowedProtocols.join(', ')} are permitted.`,
      blockedType: 'protocol',
    };
  }

  const hostname = parsed.hostname.toLowerCase();

  // 2. Localhost Names
  if (
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname === 'localhost.localdomain' ||
    hostname === '127.0.0.1' ||
    hostname === '0.0.0.0'
  ) {
    return {
      valid: false,
      reason: 'Localhost and local loopback access is strictly prohibited.',
      blockedType: 'localhost',
    };
  }

  // 3. Cloud Metadata Endpoints
  if (hostname === '169.254.169.254' || hostname === 'metadata.google.internal') {
    return {
      valid: false,
      reason: 'Cloud infrastructure metadata access is strictly blocked.',
      blockedType: 'metadata',
    };
  }

  // 4. Internal / Private TLDs
  const internalTlds = ['.local', '.internal', '.lan', '.corp', '.home', '.arpa', '.test'];
  if (internalTlds.some((tld) => hostname.endsWith(tld))) {
    return {
      valid: false,
      reason: 'Internal network top-level domains are prohibited.',
      blockedType: 'internal_tld',
    };
  }

  // 5. IPv4 direct address checks
  const ipv4Regex = /^(\d{1,3}\.){3}\d{1,3}$/;
  if (ipv4Regex.test(hostname)) {
    if (isPrivateOrReservedIpv4(hostname)) {
      if (!mergedConfig.allowPrivateNetworks) {
        return {
          valid: false,
          reason: `Private or loopback IP address '${hostname}' is prohibited.`,
          blockedType: 'private_ip',
        };
      }
    }
  }

  // 6. IPv6 direct address checks
  if (hostname.includes(':')) {
    if (isPrivateOrReservedIpv6(hostname)) {
      if (!mergedConfig.allowPrivateNetworks) {
        return {
          valid: false,
          reason: `Private or loopback IPv6 address '${hostname}' is prohibited.`,
          blockedType: 'loopback',
        };
      }
    }
  }

  // 7. Reject embedded credentials in URLs (e.g. https://user:pass@host)
  if (parsed.username || parsed.password) {
    return {
      valid: false,
      reason: 'Embedding credentials in target URLs is prohibited for security.',
      blockedType: 'malformed',
    };
  }

  return {
    valid: true,
    sanitizedUrl: parsed.toString(),
  };
}

/**
 * Placeholder and architecture for Safe HTTP Request Dispatcher.
 *
 * Guarantees:
 * - Redirect hopping validation (max hops, no redirect to private IPs)
 * - Strict timeout enforcement
 * - Response size capping
 * - MIME content type checks
 *
 * Real crawling is NOT implemented.
 */
export interface SafeFetchOptions {
  timeoutMs?: number;
  maxSizeBytes?: number;
  maxRedirects?: number;
}

export interface SafeFetchPlaceholderResult {
  allowed: boolean;
  validatedUrl: string;
  options: SafeFetchOptions;
  status: 'SAFEGUARDED_PLACEHOLDER_ONLY';
  notice: string;
}

export function prepareSafeFetchBoundary(
  targetUrl: string,
  options?: SafeFetchOptions
): SafeFetchPlaceholderResult {
  const validation = validateTargetUrl(targetUrl);
  if (!validation.valid) {
    throw new Error(`[URL_SECURITY_REJECTION] ${validation.reason}`);
  }

  return {
    allowed: true,
    validatedUrl: validation.sanitizedUrl || targetUrl,
    options: {
      timeoutMs: options?.timeoutMs || DEFAULT_URL_SECURITY_CONFIG.requestTimeoutMs,
      maxSizeBytes: options?.maxSizeBytes || DEFAULT_URL_SECURITY_CONFIG.maxResponseSizeBytes,
      maxRedirects: options?.maxRedirects || DEFAULT_URL_SECURITY_CONFIG.maxRedirectHops,
    },
    status: 'SAFEGUARDED_PLACEHOLDER_ONLY',
    notice:
      'RETRACE security architecture: Autonomous network fetching is dormant until Step 1. Validation boundary active.',
  };
}
