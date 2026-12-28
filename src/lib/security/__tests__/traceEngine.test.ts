/**
 * RETRACE Step 1 Trace Engine Test Suite
 *
 * Verifies all 14 required Step 1 scenarios:
 * 1. Valid image upload
 * 2. Valid PDF upload
 * 3. Unsupported file rejection
 * 4. Oversized file rejection
 * 5. Executable rejection
 * 6. SHA-256 generation
 * 7. TraceObject creation
 * 8. Evidence creation
 * 9. Timeline event creation
 * 10. Duplicate SHA-256 detection
 * 11. Trace deletion
 * 12. Audit event creation
 * 13. UNKNOWN fields are not fabricated
 * 14. OBSERVED cannot automatically become VERIFIED
 */

import { processLocalFileArtifact } from '../../traceEngine';
import { traceStore } from '../../storage/traceStore';
import { auditLog } from '../auditLog';
import { computeSha256 } from '../crypto';
import { assertValidEpistemicState, EpistemicSafetyViolationError } from '../epistemicSafety';

// Helper to create mock file artifacts with custom bytes
function createMockFile(
  name: string,
  type: string,
  content: Uint8Array | string,
  overrideSize?: number
) {
  const bytes = typeof content === 'string' ? new TextEncoder().encode(content) : content;
  const size = overrideSize !== undefined ? overrideSize : bytes.byteLength;

  return {
    name,
    type,
    size,
    arrayBuffer: async (): Promise<ArrayBuffer> => {
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      return copy.buffer;
    },
  };
}

export async function runAllTraceEngineTests(): Promise<{
  passed: number;
  failed: number;
  results: { testName: string; passed: boolean; message?: string }[];
}> {
  const results: { testName: string; passed: boolean; message?: string }[] = [];

  function record(testName: string, passed: boolean, message?: string) {
    results.push({ testName, passed, message });
  }

  // Clear in-memory store before test run
  await traceStore.clearAll();

  // 1. Valid image upload (PNG with magic bytes)
  try {
    const pngHeader = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x01, 0x02, 0x03]);
    const pngFile = createMockFile('test-image.png', 'image/png', pngHeader);

    const res = await processLocalFileArtifact(pngFile);
    const passed = Boolean(res.success === true && res.trace?.objectType === 'image' && res.trace?.name === 'test-image.png');
    record('1_valid_image_upload', passed, passed ? 'Valid PNG accepted and registered as image' : `FAILED: ${res.error}`);
  } catch (err) {
    record('1_valid_image_upload', false, String(err));
  }

  // 2. Valid PDF upload (PDF with %PDF- header)
  try {
    const pdfBytes = new TextEncoder().encode('%PDF-1.5 test document stream');
    const pdfFile = createMockFile('document.pdf', 'application/pdf', pdfBytes);

    const res = await processLocalFileArtifact(pdfFile);
    const passed = Boolean(res.success === true && res.trace?.objectType === 'document' && res.trace?.name === 'document.pdf');
    record('2_valid_pdf_upload', passed, passed ? 'Valid PDF accepted and registered as document' : `FAILED: ${res.error}`);
  } catch (err) {
    record('2_valid_pdf_upload', false, String(err));
  }

  // 3. Unsupported file rejection (e.g. .bin, .iso, .dmg)
  try {
    const binFile = createMockFile('archive.bin', 'application/octet-stream', 'raw binary data');
    const res = await processLocalFileArtifact(binFile);
    const passed = Boolean(res.success === false && (res.error?.includes('extension') || res.error?.includes('not permitted')));
    record('3_unsupported_file_rejection', passed, passed ? 'Unsupported .bin file rejected by validator' : 'FAILED: Unsupported file accepted');
  } catch (err) {
    record('3_unsupported_file_rejection', false, String(err));
  }

  // 4. Oversized file rejection (> 10MB)
  try {
    const largeSize = 11 * 1024 * 1024; // 11MB
    const oversizedFile = createMockFile('huge.png', 'image/png', new Uint8Array(16), largeSize);
    const res = await processLocalFileArtifact(oversizedFile);
    const passed = Boolean(res.success === false && (res.error?.includes('exceeds') || res.error?.includes('limit')));
    record('4_oversized_file_rejection', passed, passed ? '11MB file rejected by size boundary' : 'FAILED: Oversized file accepted');
  } catch (err) {
    record('4_oversized_file_rejection', false, String(err));
  }

  // 5. Executable rejection (e.g. .exe or MZ magic bytes)
  try {
    const exeFile = createMockFile('malware.exe', 'application/x-msdownload', 'MZ test payload');
    const res = await processLocalFileArtifact(exeFile);
    const passed = Boolean(res.success === false && (res.error?.includes('executable') || res.error?.includes('security risk')));
    record('5_executable_rejection', passed, passed ? 'Executable .exe successfully rejected' : 'FAILED: Executable accepted');
  } catch (err) {
    record('5_executable_rejection', false, String(err));
  }

  // 6. SHA-256 generation (Deterministic Web Crypto integrity digest)
  try {
    const testData = 'retrace-integrity-test-string-2026';
    const digest = await computeSha256(testData);
    const passed = typeof digest === 'string' && digest.length === 64 && /^[0-9a-f]{64}$/.test(digest);
    record('6_sha256_generation', passed, passed ? `SHA-256 computed: ${digest.slice(0, 16)}...` : 'FAILED: Malformed SHA-256 digest');
  } catch (err) {
    record('6_sha256_generation', false, String(err));
  }

  // 7. TraceObject creation
  let createdTraceId = '';
  try {
    const textData = new TextEncoder().encode('Sample audit log data in CSV format\n1,2,3');
    const csvFile = createMockFile('audit.csv', 'text/csv', textData);

    const res = await processLocalFileArtifact(csvFile);
    if (res.trace) {
      createdTraceId = res.trace.id;
    }

    const t = res.trace;
    const passed =
      res.success === true &&
      t !== undefined &&
      typeof t.id === 'string' &&
      t.name === 'audit.csv' &&
      t.mimeType === 'text/csv' &&
      t.size === textData.byteLength &&
      t.createdAt === 'UNKNOWN' &&
      typeof t.capturedAt === 'string' &&
      typeof t.sha256 === 'string' &&
      t.epistemicState === 'OBSERVED' &&
      t.sourceId === 'USER_PROVIDED' &&
      t.isDemo === false;

    record('7_trace_object_creation', passed, passed ? 'TraceObject created with all required fields' : `FAILED: Invalid TraceObject fields`);
  } catch (err) {
    record('7_trace_object_creation', false, String(err));
  }

  // 8. Evidence creation
  try {
    const evidenceList = await traceStore.getAllEvidence();
    const ev = evidenceList.find((e) => e.traceObjectId === createdTraceId);

    const passed =
      ev !== undefined &&
      ev.id.startsWith('EV-') &&
      ev.traceObjectId === createdTraceId &&
      ev.sourceId === 'USER_PROVIDED' &&
      typeof ev.capturedAt === 'string' &&
      typeof ev.sha256 === 'string' &&
      ev.mimeType === 'text/csv' &&
      ev.epistemicState === 'OBSERVED' &&
      ev.integrityStatus === 'SHA-256 computed' &&
      typeof ev.integrityNotice === 'string' &&
      ev.isDemo === false;

    record('8_evidence_creation', passed, passed ? `Evidence created with ID ${ev?.id}` : 'FAILED: Evidence record invalid');
  } catch (err) {
    record('8_evidence_creation', false, String(err));
  }

  // 9. Timeline event creation
  try {
    const eventList = await traceStore.getAllEvents();
    const evt = eventList.find((e) => e.objectId === createdTraceId);

    const passed =
      evt !== undefined &&
      evt.lifecycle === 'captured' &&
      evt.title === 'CAPTURED' &&
      evt.sourceId === 'USER_PROVIDED' &&
      evt.epistemicState === 'OBSERVED' &&
      Array.isArray(evt.evidenceIds) &&
      evt.evidenceIds.length > 0 &&
      evt.isDemo === false;

    record('9_timeline_event_creation', passed, passed ? `Timeline CAPTURED event created with ID ${evt?.id}` : 'FAILED: Timeline event invalid');
  } catch (err) {
    record('9_timeline_event_creation', false, String(err));
  }

  // 10. Duplicate SHA-256 detection
  try {
    const textData = new TextEncoder().encode('Sample audit log data in CSV format\n1,2,3');
    // Upload exact same file payload again under another name
    const duplicateFile = createMockFile('audit-copy.csv', 'text/csv', textData);

    const res = await processLocalFileArtifact(duplicateFile);
    const passed =
      res.success === false &&
      res.isDuplicate === true &&
      res.existingTrace !== undefined &&
      res.existingTrace.name === 'audit.csv';

    record('10_duplicate_sha256_detection', passed, passed ? 'Duplicate SHA-256 detected, trace rejected without duplicating' : 'FAILED: Duplicate allowed');
  } catch (err) {
    record('10_duplicate_sha256_detection', false, String(err));
  }

  // 11. Trace deletion (Cascade purge of trace, evidence, events)
  try {
    const preTraces = await traceStore.getAllTraces();
    const traceToDelete = preTraces[0];

    if (!traceToDelete) {
      record('11_trace_deletion', false, 'FAILED: No trace available to delete');
    } else {
      await traceStore.deleteTrace(traceToDelete.id);

      const postTrace = await traceStore.getTraceById(traceToDelete.id);
      const postEvents = await traceStore.getEventsForTrace(traceToDelete.id);
      const postEvidence = await traceStore.getEvidenceForTrace(traceToDelete.id);

      const passed = postTrace === null && postEvents.length === 0 && postEvidence.length === 0;
      record('11_trace_deletion', passed, passed ? `Trace ${traceToDelete.id} and all cascade relationships purged` : 'FAILED: Orphan records remained');
    }
  } catch (err) {
    record('11_trace_deletion', false, String(err));
  }

  // 12. Audit event creation
  try {
    const recentAudit = auditLog.getRecentEvents(20);
    const hasTraceCreated = recentAudit.some((e) => e.action === 'trace_created');
    const hasFileObserved = recentAudit.some((e) => e.action === 'file_observed');
    const hasEvidenceCreated = recentAudit.some((e) => e.action === 'evidence_created');
    const hasTraceDeleted = recentAudit.some((e) => e.action === 'trace_deleted');

    const passed = hasTraceCreated && hasFileObserved && hasEvidenceCreated && hasTraceDeleted;
    record(
      '12_audit_event_creation',
      passed,
      passed
        ? 'Audit log captured trace_created, file_observed, evidence_created, and trace_deleted'
        : `FAILED: Missing audit events (trace_created=${hasTraceCreated}, file_observed=${hasFileObserved}, evidence_created=${hasEvidenceCreated}, trace_deleted=${hasTraceDeleted})`
    );
  } catch (err) {
    record('12_audit_event_creation', false, String(err));
  }

  // 13. UNKNOWN fields are not fabricated
  try {
    const sampleData = new TextEncoder().encode('{"test": true}');
    const jsonFile = createMockFile('test.json', 'application/json', sampleData);
    const res = await processLocalFileArtifact(jsonFile);

    const t = res.trace;
    const passed =
      res.success === true &&
      t?.createdAt === 'UNKNOWN' &&
      t?.metadata?.['Filesystem Creation Date'] === 'UNKNOWN (Not established)';

    record('13_unknown_fields_not_fabricated', passed, passed ? 'Creation date strictly set to UNKNOWN' : 'FAILED: Fabricated timestamps detected');
  } catch (err) {
    record('13_unknown_fields_not_fabricated', false, String(err));
  }

  // 14. OBSERVED cannot automatically become VERIFIED
  try {
    let threw = false;
    try {
      // Invariant: An OBSERVED user file cannot jump to VERIFIED without a valid cryptographic witness proof
      assertValidEpistemicState('OBSERVED', 'VERIFIED', { hasIndependentVerificationProof: false });
    } catch (e) {
      if (e instanceof EpistemicSafetyViolationError) {
        threw = true;
      }
    }

    record('14_observed_cannot_become_verified', threw, threw ? 'Epistemic safety prevented OBSERVED -> VERIFIED promotion' : 'FAILED: Insecure epistemic elevation permitted');
  } catch (err) {
    record('14_observed_cannot_become_verified', false, String(err));
  }

  const passedCount = results.filter((r) => r.passed).length;
  const failedCount = results.filter((r) => !r.passed).length;

  return {
    passed: passedCount,
    failed: failedCount,
    results,
  };
}
