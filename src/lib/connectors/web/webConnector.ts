/**
 * RETRACE Public Web Metadata Connector
 *
 * Implements Section 14, 15, 16:
 * - Limited Public Web URL Metadata Connector (NOT a general crawler)
 * - Strict HTTPS enforcement and SSRF filtering
 * - Open Graph & HTTP Header extraction
 * - TraceConnector contract implementation
 * - Auto-registration in connectorRegistry
 */

import {
  TraceConnector,
  ValidationResult,
  PermissionRequest,
  ConnectorResult,
  ConnectorTraceOptions,
} from '../core/connectorTypes';
import { connectorRegistry } from '../core/connectorRegistry';
import { assertConnectorPermissions } from '../core/connectorPermissions';
import { CONNECTOR_SCOPES } from '@/lib/security/permissionEngine';
import { auditLog } from '@/lib/security/auditLog';
import { traceStore } from '@/lib/storage/traceStore';
import { validatePublicWebUrl } from './validator';
import { fetchPublicWebMetadata } from './client';
import { normalizeWebMetadata } from './normalizer';
import { mapWebMetadataToTrace } from './mapper';
import { WebIngestResult } from './types';
import { detectSocialPlatform } from '../social/platformDetector';

export class PublicWebConnector implements TraceConnector<string> {
  public readonly id = 'public_web';
  public readonly name = 'Public Web Metadata';
  public readonly description =
    'Extracts title, Open Graph metadata, HTTP headers, and canonical URLs from user-provided public HTTPS web pages.';
  public readonly sourceType = 'PUBLIC_WEB' as const;
  public readonly accessModel = 'PUBLIC' as const;
  public readonly capabilities = [
    'READ_METADATA',
    'READ_PUBLIC_CONTENT',
    'READ_LINKS',
  ] as const;

  public readonly requiredScopes = CONNECTOR_SCOPES['src-public-web'] || [];

  public readonly limitations = [
    'Extracts metadata strictly from the URL you explicitly provide; does NOT crawl or spider websites.',
    'Response payload bounded to a maximum of 512 KB.',
    'Requires strict HTTPS; plain HTTP, localhost, and private intranet addresses are refused.',
    'Does not execute client-side JavaScript or render third-party tracking scripts.',
    'Does not claim original publication date or authenticity without supporting evidence.',
  ];

  public canHandle(input: unknown): boolean {
    if (typeof input !== 'string') return false;
    const clean = input.trim().toLowerCase();
    // Exclude Wikipedia, GitHub, and recognized social media platforms
    if (clean.includes('wikipedia.org') || clean.includes('github.com')) {
      return false;
    }
    const social = detectSocialPlatform(input);
    if (social.detected || social.isImpersonationAttempt) {
      return false;
    }
    return clean.startsWith('http://') || clean.startsWith('https://');
  }

  public validate(input: unknown): ValidationResult<string> {
    if (typeof input !== 'string') {
      return { valid: false, reason: 'Input must be an HTTPS URL string.' };
    }
    const social = detectSocialPlatform(input);
    if (social.isImpersonationAttempt) {
      return {
        valid: false,
        reason: social.errorReason || 'Impersonating social media domain rejected.',
        blockedType: 'host',
      };
    }
    if (social.detected) {
      return {
        valid: false,
        reason: `${social.platformLabel} URLs cannot be fetched via the generic Public Web connector due to browser CORS/CSP and platform restrictions. Switch to the dedicated Social / Instagram tab.`,
        blockedType: 'unsupported',
      };
    }
    const val = validatePublicWebUrl(input);
    if (!val.valid || !val.info) {
      return {
        valid: false,
        reason: val.reason || 'Invalid public web URL.',
        blockedType: val.blockedType,
      };
    }
    return {
      valid: true,
      normalizedInput: val.info.canonicalUrl,
    };
  }

  public requestPermission(): PermissionRequest {
    return {
      sourceId: 'src-public-web',
      sourceName: 'Public Web Observer',
      accessModel: 'PUBLIC',
      requiredScopes: this.requiredScopes.filter((s) => s.required),
      optionalScopes: this.requiredScopes.filter((s) => !s.required),
      userConsentPrompt:
        'RETRACE will access public metadata and HTTP headers from the single URL you explicitly provide. No cookies, sessions, or private intranet sites will be accessed.',
      whatWillBeAccessed: [
        'Page HTML <title>, <meta name="description">, and Open Graph tags',
        'HTTP response status, Content-Type, and ETag/Last-Modified headers',
        'Canonical link header and hostname',
      ],
      whatWillNotBeAccessed: [
        'Localhost, 127.0.0.1, or private RFC1918 intranet addresses',
        'Authenticated user cookies or browser history',
        'Arbitrary external links (no background crawling)',
      ],
    };
  }

  public async trace(
    url: string,
    options?: ConnectorTraceOptions
  ): Promise<ConnectorResult> {
    const start = new Date().toISOString();

    // 1. Validate Input
    const val = validatePublicWebUrl(url);
    if (!val.valid || !val.info) {
      return {
        success: false,
        state: 'INVALID_INPUT',
        error: val.reason || 'Invalid public web URL.',
        errorCode: val.blockedType === 'protocol' ? 'INVALID_INPUT' : 'SECURITY_BLOCKED',
        timestamp: start,
      };
    }

    const info = val.info;

    // 2. Explicit Permission Verification
    try {
      assertConnectorPermissions('src-public-web', this.requiredScopes.filter((s) => s.required));
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : 'Explicit permission required for Public Web connector.';

      auditLog.recordEvent({
        action: 'connector_permission_denied',
        sourceId: 'src-public-web',
        sourceName: 'Public Web Observer',
        targetResourceId: info.canonicalUrl,
        dataClassification: 'PUBLIC',
        description: 'Public Web trace attempt blocked due to missing explicit user authorization.',
        status: 'denied',
        metadata: {
          reason: 'PERMISSION_DENIED',
          targetUrl: info.canonicalUrl,
        },
      });

      return {
        success: false,
        state: 'ACCESS_DENIED',
        error: errorMsg,
        errorCode: 'PERMISSION_DENIED',
        timestamp: start,
      };
    }

    // 3. Audit Trace Started
    auditLog.recordEvent({
      action: 'connector_trace_started',
      sourceId: 'src-public-web',
      sourceName: 'Public Web Observer',
      targetResourceId: info.canonicalUrl,
      dataClassification: 'PUBLIC',
      description: `Initiated public web metadata trace for '${info.canonicalUrl}'.`,
      metadata: {
        hostname: info.hostname,
        canonicalUrl: info.canonicalUrl,
      },
      status: 'success',
    });

    // 4. Fetch Web Metadata
    const fetchRes = await fetchPublicWebMetadata(info, {
      signal: options?.signal,
    });

    if (!fetchRes.success || !fetchRes.rawMetadata) {
      auditLog.recordEvent({
        action: 'connector_trace_failed',
        sourceId: 'src-public-web',
        sourceName: 'Public Web Observer',
        targetResourceId: info.canonicalUrl,
        dataClassification: 'PUBLIC',
        description: `Public web trace failed for '${info.canonicalUrl}': ${fetchRes.error}`,
        metadata: {
          errorCode: fetchRes.errorCode || 'FAILED',
          errorDetails: fetchRes.error || '',
        },
        status: 'error',
      });

      return {
        success: false,
        state: 'FAILED',
        error: fetchRes.error || 'Failed to fetch public web page metadata.',
        errorCode: fetchRes.errorCode || 'NETWORK_ERROR',
        timestamp: start,
      };
    }

    // 5. Normalize Metadata
    const observedAt = new Date().toISOString();
    const normalized = normalizeWebMetadata(fetchRes.rawMetadata, observedAt);

    // 6. Map to RETRACE Core Primitives
    const mapped = mapWebMetadataToTrace(normalized, observedAt);

    // 7. Persist to Vault
    await traceStore.saveWikipediaTraceBundle({
      trace: mapped.traceObject,
      evidence: mapped.evidenceItems,
      events: mapped.timelineEvents,
    });

    // 8. Audit Completed
    auditLog.recordEvent({
      action: 'connector_evidence_ingested',
      sourceId: 'src-public-web',
      sourceName: 'Public Web Observer',
      targetResourceId: mapped.traceObject.id,
      dataClassification: 'PUBLIC',
      description: `Ingested public web metadata for '${normalized.title}' (${info.canonicalUrl}).`,
      metadata: {
        title: normalized.title,
        httpStatus: normalized.httpStatus,
        canonicalUrl: normalized.canonicalUrl,
      },
      status: 'success',
    });

    auditLog.recordEvent({
      action: 'connector_trace_completed',
      sourceId: 'src-public-web',
      sourceName: 'Public Web Observer',
      targetResourceId: mapped.traceObject.id,
      dataClassification: 'PUBLIC',
      description: `Successfully completed public web metadata trace for '${info.canonicalUrl}'.`,
      metadata: {
        traceId: mapped.traceObject.id,
        hostname: normalized.hostname,
      },
      status: 'success',
    });

    return {
      success: true,
      state: 'READY',
      data: {
        traceObject: mapped.traceObject,
        evidenceItems: mapped.evidenceItems,
        timelineEvents: mapped.timelineEvents,
        sourceMetadata: mapped.traceObject.metadata,
      },
      timestamp: start,
    };
  }
}

export const publicWebConnector = new PublicWebConnector();

// Self-register in Connector Registry
try {
  if (!connectorRegistry.getConnector(publicWebConnector.id)) {
    connectorRegistry.registerConnector(publicWebConnector);
  }
} catch {
  // Defensive guard in testing/HMR environments
}

/**
 * Convenience entry point for direct programmatic ingestion.
 */
export async function ingestPublicWebUrl(
  url: string,
  options?: ConnectorTraceOptions
): Promise<WebIngestResult> {
  const res = await publicWebConnector.trace(url, options);
  if (!res.success || !res.data) {
    return {
      success: false,
      error: res.error,
      errorCode: res.errorCode,
    };
  }
  return {
    success: true,
    trace: res.data.traceObject,
    evidence: res.data.evidenceItems,
    events: res.data.timelineEvents,
  };
}
