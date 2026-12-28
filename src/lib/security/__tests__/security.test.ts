/**
 * RETRACE Security & Privacy Foundation Test Suite
 *
 * Verifies core security invariants:
 * 1. Permission denial (unauthorized access rejected)
 * 2. Revoked permission (revoked source denies access)
 * 3. Unsafe URL (rejects unsafe protocols)
 * 4. Localhost URL (rejects localhost, loopbacks)
 * 5. Private IP URL (rejects RFC 1918 & metadata IPs)
 * 6. Oversized file (rejects > max size)
 * 7. Dangerous file type (rejects executables)
 * 8. Secret accidentally rendered (redacts tokens & keys)
 * 9. Demo data labeled (verifies isDemo: true)
 * 10. Unknown evidence not becoming verified (epistemic integrity)
 * 11. Inferred evidence not becoming verified (epistemic integrity)
 */

import { permissionEngine, PermissionDeniedError } from '../permissionEngine';
import { validateTargetUrl } from '../urlValidator';
import { validateFileArtifact } from '../fileValidator';
import { sanitizeDataPayload, enforceSecretExclusion } from '../dataClassification';
import { validateEpistemicTransition, assertValidEpistemicState, EpistemicSafetyViolationError } from '../epistemicSafety';
import { computeSha256, verifyPayloadIntegrity, SHA256_INTEGRITY_NOTICE } from '../crypto';
import { DEMO_EVIDENCE_ITEMS, DEMO_TIMELINE_EVENTS, DEMO_GRAPH_NODES, DEMO_RELATIONSHIPS } from '../../constants';

export async function runAllSecurityTests(): Promise<{
  passed: number;
  failed: number;
  results: { testName: string; passed: boolean; message?: string }[];
}> {
  const results: { testName: string; passed: boolean; message?: string }[] = [];

  function record(testName: string, passed: boolean, message?: string) {
    results.push({ testName, passed, message });
  }

  // 1. Permission Denial Check
  try {
    permissionEngine.resetToDefaults();
    let threw = false;
    try {
      // Default is NOT_CONNECTED -> should throw
      permissionEngine.verifyAccess('src-github', 'gh:read_commits');
    } catch (e) {
      if (e instanceof PermissionDeniedError) {
        threw = true;
      }
    }
    record('permission_denial', threw, threw ? 'Access denied for unauthenticated source' : 'FAILED: Access was granted to unconnected source');
  } catch (err: unknown) {
    record('permission_denial', false, String(err));
  }

  // 2. Revoked Permission Check
  try {
    permissionEngine.resetToDefaults();
    permissionEngine.grantAuthorization('src-wikipedia', ['wiki:read_revisions'], 'Test Investigation');
    permissionEngine.verifyAccess('src-wikipedia', 'wiki:read_revisions'); // Should pass

    // Now revoke
    permissionEngine.revokeAuthorization('src-wikipedia');
    let threwAfterRevocation = false;
    try {
      permissionEngine.verifyAccess('src-wikipedia', 'wiki:read_revisions');
    } catch (e) {
      if (e instanceof PermissionDeniedError) {
        threwAfterRevocation = true;
      }
    }
    record('revoked_permission', threwAfterRevocation, threwAfterRevocation ? 'Revoked source blocked instantly' : 'FAILED: Revoked source accessed');
  } catch (err: unknown) {
    record('revoked_permission', false, String(err));
  }

  // 3. Unsafe URL Check
  try {
    const r1 = validateTargetUrl('ftp://ftp.example.com/dump.tar');
    const r2 = validateTargetUrl('javascript:alert(1)');
    const r3 = validateTargetUrl('file:///etc/passwd');
    const passed = !r1.valid && !r2.valid && !r3.valid;
    record('unsafe_url', passed, passed ? 'Unsafe protocols (ftp, javascript, file) blocked' : 'FAILED: Unsafe protocol allowed');
  } catch (err: unknown) {
    record('unsafe_url', false, String(err));
  }

  // 4. Localhost URL Check
  try {
    const r1 = validateTargetUrl('http://localhost:3000/api');
    const r2 = validateTargetUrl('http://127.0.0.1:8080');
    const r3 = validateTargetUrl('http://[::1]:8080');
    const r4 = validateTargetUrl('http://sub.localhost:8000');
    const passed = !r1.valid && !r2.valid && !r3.valid && !r4.valid;
    record('localhost_url', passed, passed ? 'Localhost and loopback IPs blocked' : 'FAILED: Localhost access allowed');
  } catch (err: unknown) {
    record('localhost_url', false, String(err));
  }

  // 5. Private IP URL Check
  try {
    const r1 = validateTargetUrl('http://10.0.0.5/admin');
    const r2 = validateTargetUrl('http://192.168.1.1/router');
    const r3 = validateTargetUrl('http://172.16.0.100');
    const r4 = validateTargetUrl('http://169.254.169.254/latest/meta-data/'); // AWS/GCP metadata
    const passed = !r1.valid && !r2.valid && !r3.valid && !r4.valid;
    record('private_ip_url', passed, passed ? 'RFC 1918 and cloud metadata IPs blocked' : 'FAILED: Private network access allowed');
  } catch (err: unknown) {
    record('private_ip_url', false, String(err));
  }

  // 6. Oversized File Check
  try {
    const oversizedFile = { name: 'huge_archive.zip', size: 50 * 1024 * 1024 }; // 50MB > 10MB limit
    const res = validateFileArtifact(oversizedFile);
    const passed = !res.valid && res.blockedType === 'size';
    record('oversized_file', passed, passed ? 'Oversized file (50MB) successfully rejected' : 'FAILED: Oversized file accepted');
  } catch (err: unknown) {
    record('oversized_file', false, String(err));
  }

  // 7. Dangerous File Type Check
  try {
    const exeFile = { name: 'malicious.exe', size: 1024 };
    const batFile = { name: 'script.bat', size: 512 };
    const shFile = { name: 'payload.sh', size: 256 };
    const res1 = validateFileArtifact(exeFile);
    const res2 = validateFileArtifact(batFile);
    const res3 = validateFileArtifact(shFile);
    const passed = !res1.valid && !res2.valid && !res3.valid && res1.blockedType === 'dangerous_extension';
    record('dangerous_file_type', passed, passed ? 'Dangerous executables (.exe, .bat, .sh) blocked' : 'FAILED: Executable accepted');
  } catch (err: unknown) {
    record('dangerous_file_type', false, String(err));
  }

  // 8. Secret Accidentally Rendered / Leaked Check
  try {
    const sensitivePayload = {
      user: 'alice',
      api_key: 'AIzaSyD-1234567890abcdefghijklmno',
      bearerToken: 'Bearer secret_token_value_xyz',
      nested: {
        password: 'super_secret_password',
      },
    };
    const sanitized = sanitizeDataPayload(sensitivePayload);
    const { violated } = enforceSecretExclusion(sensitivePayload, 'ui');
    const passed =
      sanitized.api_key === '[REDACTED_SECRET]' &&
      sanitized.nested.password === '[REDACTED_SECRET]' &&
      violated === true;
    record('secret_accidentally_rendered', passed, passed ? 'Secret keys and tokens redacted automatically' : 'FAILED: Secrets leaked in sanitized payload');
  } catch (err: unknown) {
    record('secret_accidentally_rendered', false, String(err));
  }

  // 9. Demo Data Being Labeled Check
  try {
    const allEvidenceLabeled = DEMO_EVIDENCE_ITEMS.every((item) => item.isDemo === true);
    const allEventsLabeled = DEMO_TIMELINE_EVENTS.every((item) => item.isDemo === true);
    const allNodesLabeled = DEMO_GRAPH_NODES.every((item) => item.isDemo === true);
    const allRelationsLabeled = DEMO_RELATIONSHIPS.every((item) => item.isDemo === true);
    const passed = allEvidenceLabeled && allEventsLabeled && allNodesLabeled && allRelationsLabeled;
    record('demo_data_being_labeled', passed, passed ? 'All 100% of demo items explicitly tagged with isDemo: true' : 'FAILED: Demo items missing isDemo flag');
  } catch (err: unknown) {
    record('demo_data_being_labeled', false, String(err));
  }

  // 10. Unknown Evidence Not Becoming Verified Check
  try {
    const transition = validateEpistemicTransition('UNKNOWN', 'VERIFIED', {
      hasIndependentVerificationProof: false,
    });
    let threw = false;
    try {
      assertValidEpistemicState('UNKNOWN', 'VERIFIED', { hasIndependentVerificationProof: false });
    } catch (e) {
      if (e instanceof EpistemicSafetyViolationError) {
        threw = true;
      }
    }
    const passed = !transition.allowed && threw;
    record('unknown_evidence_not_becoming_verified', passed, passed ? 'UNKNOWN state elevation to VERIFIED strictly forbidden' : 'FAILED: UNKNOWN became VERIFIED');
  } catch (err: unknown) {
    record('unknown_evidence_not_becoming_verified', false, String(err));
  }

  // 11. Inferred Evidence Not Becoming Verified Check
  try {
    const transition = validateEpistemicTransition('INFERRED', 'VERIFIED', {
      hasIndependentVerificationProof: false,
    });
    let threw = false;
    try {
      assertValidEpistemicState('INFERRED', 'VERIFIED', { hasIndependentVerificationProof: false });
    } catch (e) {
      if (e instanceof EpistemicSafetyViolationError) {
        threw = true;
      }
    }
    const passed = !transition.allowed && threw;
    record('inferred_evidence_not_becoming_verified', passed, passed ? 'INFERRED state elevation to VERIFIED strictly forbidden without independent witness' : 'FAILED: INFERRED became VERIFIED');
  } catch (err: unknown) {
    record('inferred_evidence_not_becoming_verified', false, String(err));
  }

  // 12. SHA-256 Byte Integrity (NOT Event Truth) Check
  try {
    const sampleData = 'Immutable forensic evidence test payload';
    const digest = await computeSha256(sampleData);
    const integrityResult = await verifyPayloadIntegrity(sampleData, digest);
    const passed =
      integrityResult.valid &&
      integrityResult.notice === SHA256_INTEGRITY_NOTICE &&
      SHA256_INTEGRITY_NOTICE.includes('not the truth of the underlying event');
    record('sha256_integrity_not_event_truth', passed, passed ? 'SHA-256 verified byte integrity only and included epistemic invariant notice' : 'FAILED: SHA-256 verification failed');
  } catch (err: unknown) {
    record('sha256_integrity_not_event_truth', false, String(err));
  }

  const passed = results.filter((r) => r.passed).length;
  const failed = results.filter((r) => !r.passed).length;

  return { passed, failed, results };
}
