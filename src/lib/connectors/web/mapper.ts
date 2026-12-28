/**
 * RETRACE Public Web Metadata Mapper
 *
 * Implements Section 22:
 * - Maps normalized web metadata to TraceObject
 * - Creates EvidenceItem for HTTP snapshot metadata & headers
 * - Creates TraceEvent for observation
 */

import { TraceObject, EvidenceItem, TraceEvent } from '@/types';
import { WebNormalizedMetadata } from './types';

export interface MappedWebTrace {
  traceObject: TraceObject;
  evidenceItems: EvidenceItem[];
  timelineEvents: TraceEvent[];
}

export function mapWebMetadataToTrace(
  meta: WebNormalizedMetadata,
  observedAt: string
): MappedWebTrace {
  const safeHost = meta.hostname.replace(/[^a-zA-Z0-9.-]/g, '_');
  const traceId = `trace-web-${safeHost}-${Date.now().toString(36)}`;

  // 1. TraceObject
  const traceObject: TraceObject = {
    id: traceId,
    name: meta.title !== 'UNKNOWN' ? meta.title : meta.hostname,
    objectType: 'url',
    sourceId: 'PUBLIC_WEB',
    originSourceId: 'PUBLIC_WEB',
    canonicalUrl: meta.canonicalUrl,
    firstObservedAt: observedAt,
    lastObservedAt: observedAt,
    capturedAt: observedAt,
    verificationStatus: 'observed',
    epistemicState: 'OBSERVED',
    integrityHash: `sha256-web-${meta.canonicalUrl}`,
    metadata: {
      hostname: meta.hostname,
      canonicalUrl: meta.canonicalUrl,
      title: meta.title,
      description: meta.description,
      httpStatus: meta.httpStatus,
      contentType: meta.contentType,
      etag: meta.etag || 'UNKNOWN',
      lastModified: meta.lastModified || 'UNKNOWN',
      ogSiteName: meta.openGraph.siteName || 'UNKNOWN',
      ogType: meta.openGraph.type || 'UNKNOWN',
    },
    eventCount: 1,
    evidenceCount: 1,
    isDemo: false,
  };

  // 2. EvidenceItem
  const evId = `ev-web-${Date.now().toString(36)}`;
  const evidenceItem: EvidenceItem = {
    id: evId,
    traceObjectId: traceId,
    sourceId: 'PUBLIC_WEB',
    sourceName: 'Public Web Observer',
    capturedAt: observedAt,
    eventTime: meta.lastModified || null,
    evidenceType: 'http_snapshot',
    verificationStatus: 'observed',
    epistemicState: 'OBSERVED',
    hash: `sha256-meta-${meta.canonicalUrl}`,
    hashAlgorithm: 'SHA-256',
    rawPayloadSummary: `HTTP ${meta.httpStatus} snapshot for '${meta.canonicalUrl}' (Content-Type: ${meta.contentType}).`,
    provenanceChain: [
      `Public Web Origin (${meta.canonicalUrl})`,
      'RETRACE Local Security Perimeter',
    ],
    uri: meta.canonicalUrl,
    isDemo: false,
  };

  // 3. TraceEvent
  const evtId = `evt-web-${Date.now().toString(36)}`;
  const timelineEvent: TraceEvent = {
    id: evtId,
    objectId: traceId,
    lifecycle: 'captured',
    title: 'PUBLIC_WEB_OBSERVED',
    description: `Observed public web page '${meta.title}' (${meta.canonicalUrl}).`,
    timestamp: observedAt,
    observedAt,
    sourceId: 'PUBLIC_WEB',
    sourceName: 'Public Web Observer',
    verificationStatus: 'observed',
    epistemicState: 'OBSERVED',
    evidenceIds: [evId],
    isDemo: false,
  };

  return {
    traceObject,
    evidenceItems: [evidenceItem],
    timelineEvents: [timelineEvent],
  };
}
