/**
 * RETRACE Wikipedia Connector
 *
 * The first real external source connector for RETRACE.
 * Implements strict permission verification, MediaWiki API fetching,
 * untrusted payload normalization, and IndexedDB storage.
 */

import { auditLog } from '@/lib/security/auditLog';
import { permissionEngine, PermissionDeniedError } from '@/lib/security/permissionEngine';
import { traceStore } from '@/lib/storage/traceStore';
import { fetchWikipediaRevisionHistory } from './client';
import { normalizePage } from './normalizer';
import { mapWikipediaPageToTrace } from './revisionMapper';
import {
  WikipediaIngestOptions,
  WikipediaIngestResult,
} from './types';
import { validateWikipediaUrl } from './validator';

export * from './types';
export * from './validator';
export * from './normalizer';
export * from './client';
export * from './revisionMapper';
export * from './wikipediaConnector';

/**
 * Ingests a Wikipedia page's historical revisions into RETRACE.
 *
 * Enforces:
 * 1. URL validation & SSRF protection
 * 2. Explicit permission verification
 * 3. Bounded MediaWiki API fetch
 * 4. Untrusted payload normalization
 * 5. RETRACE Evidence & Timeline Event generation
 * 6. Audit logging with sanitized metadata
 */
export async function ingestWikipediaPage(
  url: string,
  options: WikipediaIngestOptions = {}
): Promise<WikipediaIngestResult> {
  // 1. Validate Wikipedia URL
  const validation = validateWikipediaUrl(url);
  if (!validation.valid || !validation.info) {
    return {
      success: false,
      error: validation.reason || 'Invalid Wikipedia URL provided.',
      errorCode: 'INVALID_WIKIPEDIA_URL',
    };
  }

  const urlInfo = validation.info;

  // 2. Explicit Permission Verification (No permission = No access)
  try {
    permissionEngine.verifyAccess('src-wikipedia', 'wiki:read_metadata');
    permissionEngine.verifyAccess('src-wikipedia', 'wiki:read_revisions');
  } catch (err: unknown) {
    const errorMsg =
      err instanceof PermissionDeniedError
        ? err.message
        : 'Access denied: Explicit user permission is required before contacting Wikipedia.';

    auditLog.recordEvent({
      action: 'wikipedia_trace_failed',
      sourceId: 'src-wikipedia',
      sourceName: 'Wikipedia Revisions',
      targetResourceId: urlInfo.canonicalUrl,
      dataClassification: 'PUBLIC',
      description: 'Wikipedia trace attempt blocked due to missing explicit user authorization.',
      status: 'denied',
      metadata: {
        reason: 'PERMISSION_DENIED',
        requestedUrl: urlInfo.canonicalUrl,
      },
    });

    return {
      success: false,
      error: errorMsg,
      errorCode: 'PERMISSION_DENIED',
    };
  }

  // 3. Record trace started audit event
  auditLog.recordEvent({
    action: 'wikipedia_trace_started',
    sourceId: 'src-wikipedia',
    sourceName: 'Wikipedia Revisions',
    targetResourceId: urlInfo.canonicalUrl,
    dataClassification: 'PUBLIC',
    description: `Initiated Wikipedia historical trace fetch for "${urlInfo.title}".`,
    metadata: {
      articleTitle: urlInfo.title,
      language: urlInfo.language,
      canonicalUrl: urlInfo.canonicalUrl,
    },
    status: 'success',
  });

  // 4. Fetch Public Revision History from MediaWiki API
  const fetchResult = await fetchWikipediaRevisionHistory(urlInfo, options);

  if (!fetchResult.success || !fetchResult.rawPage) {
    auditLog.recordEvent({
      action: 'wikipedia_trace_failed',
      sourceId: 'src-wikipedia',
      sourceName: 'Wikipedia Revisions',
      targetResourceId: urlInfo.canonicalUrl,
      dataClassification: 'PUBLIC',
      description: `Wikipedia trace fetch failed for "${urlInfo.title}": ${fetchResult.error}`,
      metadata: {
        errorCode: fetchResult.errorCode || 'FAILED',
        errorDetails: fetchResult.error || 'Unknown error',
      },
      status: 'error',
    });

    return {
      success: false,
      error: fetchResult.error || 'Failed to fetch revision history from Wikipedia.',
      errorCode: fetchResult.errorCode || 'FAILED',
    };
  }

  // 5. Normalize Untrusted API Data
  const observedAt = new Date().toISOString();
  const normalizedPage = normalizePage(
    fetchResult.rawPage,
    urlInfo.language,
    Boolean(fetchResult.hasMore),
    observedAt
  );

  // 6. Map to RETRACE Core Primitives
  const mapped = mapWikipediaPageToTrace(normalizedPage, observedAt);

  // 7. Persist to IndexedDB Trace Store
  await traceStore.saveWikipediaTraceBundle({
    trace: mapped.traceObject,
    evidence: mapped.evidenceItems,
    events: mapped.timelineEvents,
  });

  // 8. Record Audit Events
  auditLog.recordEvent({
    action: 'wikipedia_revision_ingested',
    sourceId: 'src-wikipedia',
    sourceName: 'Wikipedia Revisions',
    targetResourceId: mapped.traceObject.id,
    dataClassification: 'PUBLIC',
    description: `Ingested ${mapped.evidenceItems.length} public revisions for Wikipedia page "${normalizedPage.title}".`,
    metadata: {
      pageId: normalizedPage.pageId,
      revisionsIngested: mapped.evidenceItems.length,
      earliestRevisionDate: normalizedPage.earliestRevisionDate,
      latestRevisionDate: normalizedPage.latestRevisionDate,
    },
    status: 'success',
  });

  auditLog.recordEvent({
    action: 'wikipedia_trace_completed',
    sourceId: 'src-wikipedia',
    sourceName: 'Wikipedia Revisions',
    targetResourceId: mapped.traceObject.id,
    dataClassification: 'PUBLIC',
    description: `Successfully completed Wikipedia trace for "${normalizedPage.title}" with ${mapped.evidenceItems.length} revisions.`,
    metadata: {
      traceId: mapped.traceObject.id,
      revisionCount: mapped.evidenceItems.length,
      isPartialHistory: normalizedPage.hasMoreRevisions,
    },
    status: 'success',
  });

  return {
    success: true,
    trace: mapped.traceObject,
    events: mapped.timelineEvents,
    evidence: mapped.evidenceItems,
    normalizedPage,
    isPartialHistory: normalizedPage.hasMoreRevisions,
  };
}
