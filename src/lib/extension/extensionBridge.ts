/**
 * RETRACE Extension Ingestion Bridge
 * Connects validated extension payloads to the Trace Engine, IndexedDB store,
 * and forensic provenance ledger.
 */

import { TraceObject, EvidenceItem, TraceEvent, Observation } from '@/types';
import { computeSha256, generateSecureRandomId } from '@/lib/security/crypto';
import { traceStore } from '@/lib/storage/traceStore';
import { validateExtensionPayload } from './extensionValidator';
import { ExtensionIncomingPayload, ExtensionIngestResult } from './extensionTypes';

export async function ingestExtensionCapture(
  rawPayload: unknown
): Promise<ExtensionIngestResult> {
  // Step 1: Validate payload schema, URL safety, and user consent
  const validation = validateExtensionPayload(rawPayload);
  if (!validation.valid || !validation.sanitizedPayload) {
    return {
      success: false,
      epistemicState: 'UNKNOWN',
      error: validation.error || 'Payload rejected by extension security boundary.',
    };
  }

  const p = validation.sanitizedPayload;

  // Step 2: Compute authoritative payload SHA-256 in RETRACE
  const canonicalBytes = new TextEncoder().encode(
    JSON.stringify({
      url: p.url,
      canonicalUrl: p.canonicalUrl,
      title: p.title,
      description: p.description,
      capturedAt: p.capturedAt,
    })
  );
  const authoritativeDigest = await computeSha256(canonicalBytes);

  // Step 3: Duplicate detection against existing traces
  const existingTraces = await traceStore.getAllTraces();
  const existingTrace = existingTraces.find(
    (t) =>
      t.canonicalUrl === p.url ||
      t.canonicalUrl === p.canonicalUrl ||
      t.sha256 === authoritativeDigest ||
      t.metadata?.['Capture ID'] === p.captureId
  );

  if (existingTrace) {
    return {
      success: false,
      isDuplicate: true,
      traceId: existingTrace.id,
      epistemicState: 'OBSERVED',
      error: `Duplicate observation detected: Page has already been ingested as trace '${existingTrace.name}'.`,
    };
  }

  // Step 4: Create authoritative TraceObject
  const traceId = `trace-ext-${generateSecureRandomId(8)}`;
  const observationTimestamp = p.capturedAt || new Date().toISOString();
  const primaryUrl = p.canonicalUrl || p.url;

  const traceObject: TraceObject = {
    id: traceId,
    name: p.title,
    displayName: p.title,
    objectType: 'WEB_PAGE',
    type: 'web_page',
    canonicalIdentity: `web:${primaryUrl}`,
    canonicalUrl: primaryUrl,
    size: canonicalBytes.length,
    capturedAt: observationTimestamp,
    firstObservedAt: observationTimestamp,
    lastObservedAt: observationTimestamp,
    createdAt: p.publishedTime || 'UNKNOWN',
    sha256: authoritativeDigest,
    integrityHash: authoritativeDigest,
    epistemicState: 'OBSERVED',
    verificationStatus: 'observed',
    sourceId: 'src-extension',
    originSourceId: 'src-extension',
    isDemo: false,
    eventCount: 1,
    evidenceCount: 1,
    observationCount: 1,
    metadata: {
      'Source Classification': 'USER_AUTHORIZED',
      'Capture Origin': 'Browser Extension (Local Handoff)',
      'Target URL': p.url,
      'Canonical URL': p.canonicalUrl || 'Not declared by page',
      'Meta Description': p.description || 'None',
      'Page Author': p.author || 'UNKNOWN',
      'Published Timestamp': p.publishedTime || 'UNKNOWN',
      'Language': p.language || 'UNKNOWN',
      'Extension Version': p.provenance.extensionVersion,
      'Capture ID': p.captureId,
      'Epistemic Certainty': 'OBSERVED (User-triggered observation; does NOT prove underlying page truth)',
      'Byte Size': `${canonicalBytes.length} bytes`,
    },
  };

  // Step 5: Seal Evidence Record
  const evidenceId = `EV-EXT-${generateSecureRandomId(4).toUpperCase()}${generateSecureRandomId(4).toUpperCase()}`;
  const evidenceItem: EvidenceItem = {
    id: evidenceId,
    traceObjectId: traceId,
    sourceId: 'src-extension',
    sourceName: 'Browser Extension (Local Capture)',
    capturedAt: observationTimestamp,
    eventTime: p.publishedTime || null,
    evidenceType: 'web_page_metadata',
    verificationStatus: 'observed',
    epistemicState: 'OBSERVED',
    hash: authoritativeDigest,
    sha256: authoritativeDigest,
    hashAlgorithm: 'SHA-256',
    byteSize: canonicalBytes.length,
    size: canonicalBytes.length,
    uri: primaryUrl,
    mimeType: 'application/json',
    rawPayloadSummary: `Page metadata observed for '${p.title}' (${primaryUrl}). Client digest: ${p.metadataDigest}. Sealed in RETRACE.`,
    provenanceChain: [
      'Active Tab DOM Metadata Inspection',
      'User Explicit Capture Confirmation in Popup',
      `RETRACE Extension v${p.provenance.extensionVersion}`,
      'In-App Secure Handoff Validation Boundary',
      'IndexedDB Isolated Evidence Vault',
    ],
    integrityStatus: 'SHA-256 sealed at handoff',
    integrityNotice:
      'The page metadata was observed and fingerprinted at capture time. It records what the page reported, not historical fact.',
    isDemo: false,
  };

  // Step 6: Initial Timeline Event (CAPTURED)
  const eventId = `evt-ext-${generateSecureRandomId(6)}`;
  const initialEvent: TraceEvent = {
    id: eventId,
    objectId: traceId,
    lifecycle: 'captured',
    title: 'OBSERVED VIA EXTENSION',
    description: `Public web page metadata for '${p.title}' was captured on user trigger and sealed with SHA-256 integrity fingerprint.`,
    timestamp: observationTimestamp,
    observedAt: observationTimestamp,
    sourceId: 'src-extension',
    sourceName: 'Browser Extension',
    verificationStatus: 'observed',
    epistemicState: 'OBSERVED',
    actorOrOrigin: p.provenance.clientEnvironment || 'Local Browser Extension',
    evidenceIds: [evidenceId],
    isDemo: false,
  };

  // Step 7: Normalized Observation Record
  const observationId = `obs-ext-${generateSecureRandomId(6)}`;
  const observationRecord: Observation = {
    id: observationId,
    traceObjectId: traceId,
    sourceId: 'src-extension',
    sourceName: 'RETRACE Browser Extension',
    capturedAt: observationTimestamp,
    sourceEventTime: p.publishedTime || null,
    evidenceIds: [evidenceId],
    epistemicState: 'OBSERVED',
    status: 'ACTIVE',
    isDemo: false,
    metadata: {
      url: primaryUrl,
      title: p.title,
      captureId: p.captureId,
    },
  };

  // Step 8: Store in persistent local IndexedDB vault
  await traceStore.saveTraceBundle({
    trace: traceObject,
    evidence: evidenceItem,
    event: initialEvent,
  });

  return {
    success: true,
    traceId,
    evidenceId,
    eventId,
    epistemicState: 'OBSERVED',
  };
}
