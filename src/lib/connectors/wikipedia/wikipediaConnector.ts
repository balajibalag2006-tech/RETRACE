/**
 * RETRACE Wikipedia Connector Implementation (Step 4 Adapter)
 *
 * Implements the standard TraceConnector contract for Wikipedia.
 * Preserves all Step 2 & Step 3 behaviors, invariants, and guarantees.
 */

import {
  TraceConnector,
  ValidationResult,
  PermissionRequest,
  ConnectorResult,
  ConnectorTraceOptions,
  ConnectorErrorCode,
} from '../core/connectorTypes';
import { connectorRegistry } from '../core/connectorRegistry';
import { CONNECTOR_SCOPES } from '@/lib/security/permissionEngine';
import { validateWikipediaUrl } from './validator';
import { ingestWikipediaPage } from './index';

export class WikipediaConnector implements TraceConnector<string> {
  public readonly id = 'wikipedia_public';
  public readonly name = 'Wikipedia Public Encyclopedia';
  public readonly description =
    'Fetches public article revisions, cryptographic hash digests, and historical editor timestamps via MediaWiki API.';
  public readonly sourceType = 'WIKIPEDIA_PUBLIC' as const;
  public readonly accessModel = 'PUBLIC' as const;
  public readonly capabilities = [
    'READ_METADATA',
    'READ_REVISIONS',
    'READ_HISTORY',
    'READ_PUBLIC_CONTENT',
  ] as const;

  public readonly requiredScopes = CONNECTOR_SCOPES['src-wikipedia'] || [];

  public readonly limitations = [
    'Accesses only public Wikipedia articles; no login or private watchlist access.',
    'Supports full accessible revision continuation in batches of up to 500 via MediaWiki rvcontinue (deleted/suppressed revisions are unavailable).',
    'Subject to public MediaWiki rate limits and bot-policy guidelines.',
    'Missing authors are tagged UNKNOWN; editor identity is never inferred beyond public pseudonym.',
  ];

  public canHandle(input: unknown): boolean {
    if (typeof input !== 'string') return false;
    const clean = input.trim().toLowerCase();
    return clean.includes('wikipedia.org');
  }

  public validate(input: unknown): ValidationResult<string> {
    if (typeof input !== 'string') {
      return { valid: false, reason: 'Input must be a Wikipedia URL string.' };
    }
    const val = validateWikipediaUrl(input);
    if (!val.valid || !val.info) {
      return {
        valid: false,
        reason: val.reason || 'Invalid Wikipedia URL.',
        blockedType: (val.blockedType as 'ssrf' | 'protocol' | 'host' | 'malformed' | 'unsupported') || 'malformed',
      };
    }
    return {
      valid: true,
      normalizedInput: val.info.canonicalUrl,
    };
  }

  public requestPermission(): PermissionRequest {
    return {
      sourceId: 'src-wikipedia',
      sourceName: 'Wikipedia Revisions',
      accessModel: 'PUBLIC',
      requiredScopes: this.requiredScopes.filter((s) => s.required),
      optionalScopes: this.requiredScopes.filter((s) => !s.required),
      userConsentPrompt:
        'RETRACE will access public revision metadata and cryptographic edit history from the Wikipedia URL you provide. No private or account data is accessed.',
      whatWillBeAccessed: [
        'Public page title, page ID, and canonical URL',
        'Public revision timestamps, byte sizes, and editor usernames/IPs',
        'Public revision edit summaries',
      ],
      whatWillNotBeAccessed: [
        'User login credentials or browser session cookies',
        'Private watchlists or account settings',
        'Unsaved drafts or non-public Wikimedia data',
      ],
    };
  }

  public async trace(
    url: string,
    options?: ConnectorTraceOptions
  ): Promise<ConnectorResult> {
    const start = new Date().toISOString();
    try {
      const ingestRes = await ingestWikipediaPage(url, {
        maxRevisions: options?.maxItems ?? 500,
        signal: options?.signal,
      });

      if (!ingestRes.success || !ingestRes.trace) {
        return {
          success: false,
          state: ingestRes.errorCode === 'PERMISSION_DENIED' ? 'ACCESS_DENIED' : 'FAILED',
          error: ingestRes.error || 'Failed to ingest Wikipedia page.',
          errorCode: (ingestRes.errorCode as ConnectorErrorCode) || 'FAILED',
          timestamp: start,
        };
      }

      return {
        success: true,
        state: 'READY',
        data: {
          traceObject: ingestRes.trace,
          evidenceItems: ingestRes.evidence || [],
          timelineEvents: ingestRes.events || [],
          isPartialHistory: ingestRes.isPartialHistory,
        },
        isPartialHistory: ingestRes.isPartialHistory,
        timestamp: start,
      };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      return {
        success: false,
        state: 'FAILED',
        error: msg,
        errorCode: 'UNKNOWN_ERROR',
        timestamp: start,
      };
    }
  }
}

export const wikipediaConnector = new WikipediaConnector();

// Self-register in Connector Registry
try {
  if (!connectorRegistry.getConnector(wikipediaConnector.id)) {
    connectorRegistry.registerConnector(wikipediaConnector);
  }
} catch {
  // Defensive guard in testing/HMR environments
}
