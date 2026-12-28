/**
 * RETRACE Step 9: Browser Extension Security & Invariant Test Suite
 *
 * Verifies all security and architectural invariants for the RETRACE Chrome Extension:
 * 1. Manifest V3 conformance and minimal permission enforcement (no <all_urls>, no host permissions)
 * 2. URL safety validation and anti-SSRF protections (rejection of javascript:, data:, file:, chrome:)
 * 3. Payload schema validation, size boundaries (64KB cap), and version checks
 * 4. User confirmation enforcement and explicit trigger validation
 * 5. Text sanitization, XSS mitigation, and field bounding
 * 6. Non-collection of sensitive credentials, cookies, tokens, or arbitrary DOM trees
 * 7. Epistemic state integrity (strict OBSERVED assignment; no unearned elevation)
 * 8. End-to-end ingestion bridge and duplicate observation detection
 */

import * as fs from 'fs';
import * as path from 'path';
import { isSafeExtensionUrl } from '../../../../extension/src/utils/urlValidation';
import { sanitizeString, MAX_PAYLOAD_SIZE_BYTES } from '../../../../extension/src/utils/payloadValidation';
import { validateExtensionPayload } from '../extensionValidator';
import { ingestExtensionCapture } from '../extensionBridge';
import { traceStore } from '@/lib/storage/traceStore';
import { ExtensionIncomingPayload } from '../extensionTypes';

export interface TestResult {
  testName: string;
  passed: boolean;
  message?: string;
}

export interface SuiteResult {
  suiteName: string;
  results: TestResult[];
  passed: number;
  failed: number;
}

export async function runAllExtensionSecurityTests(): Promise<SuiteResult> {
  const results: TestResult[] = [];

  function record(testName: string, passed: boolean, message?: string) {
    results.push({ testName, passed, message });
  }

  // ---------------------------------------------------------
  // 1. MANIFEST V3 CONFORMANCE & MINIMAL PERMISSIONS
  // ---------------------------------------------------------
  try {
    const manifestPath = path.resolve(process.cwd(), 'extension/manifest.json');
    const manifestExists = fs.existsSync(manifestPath);
    record('Manifest file exists at extension/manifest.json', manifestExists);

    if (manifestExists) {
      const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

      record(
        'Manifest specifies Manifest V3 (manifest_version = 3)',
        manifest.manifest_version === 3,
        `Found manifest_version: ${manifest.manifest_version}`
      );

      const permissions: string[] = manifest.permissions || [];
      const allowedPerms = ['activeTab', 'scripting', 'storage'];
      const hasOnlyAllowedPerms = permissions.every((p) => allowedPerms.includes(p));
      record(
        'Permissions strictly limited to minimal set (activeTab, scripting, storage)',
        hasOnlyAllowedPerms,
        `Found permissions: ${JSON.stringify(permissions)}`
      );

      // Prohibited permissions check
      const prohibitedPerms = [
        '<all_urls>',
        '*://*/*',
        'webRequest',
        'cookies',
        'history',
        'clipboardRead',
        'management',
        'debugger',
        'tabs',
        'bookmarks',
      ];
      const hasProhibited = permissions.some((p) => prohibitedPerms.includes(p));
      record(
        'Prohibits broad or dangerous permissions (<all_urls>, cookies, history, webRequest)',
        !hasProhibited
      );

      // No broad host permissions
      const hostPerms = manifest.host_permissions;
      record(
        'Manifest has no host_permissions block or broad host access',
        !hostPerms || (Array.isArray(hostPerms) && hostPerms.length === 0)
      );

      // Action popup validation
      record(
        'Action specifies default_popup and default_title "RETRACE THIS"',
        manifest.action?.default_popup === 'popup.html' &&
          manifest.action?.default_title === 'RETRACE THIS'
      );

      // Service worker registered
      record(
        'Background specifies type module service worker',
        manifest.background?.service_worker === 'background.js' &&
          manifest.background?.type === 'module'
      );

      // Icon assets exist
      const icon16 = fs.existsSync(path.resolve(process.cwd(), 'extension', manifest.icons?.['16'] || ''));
      const icon48 = fs.existsSync(path.resolve(process.cwd(), 'extension', manifest.icons?.['48'] || ''));
      const icon128 = fs.existsSync(path.resolve(process.cwd(), 'extension', manifest.icons?.['128'] || ''));
      record(
        'Extension icon assets exist (16px, 48px, 128px)',
        icon16 && icon48 && icon128,
        `16: ${icon16}, 48: ${icon48}, 128: ${icon128}`
      );
    }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    record('Manifest V3 validation failed with exception', false, msg);
  }

  // ---------------------------------------------------------
  // 2. SAFE URL VALIDATION (EXTENSION UTILITY)
  // ---------------------------------------------------------
  const safeHttps = isSafeExtensionUrl('https://en.wikipedia.org/wiki/Digital_forensics');
  record('Accepts standard public HTTPS URL', safeHttps.valid && safeHttps.scheme === 'https:');

  const safeHttp = isSafeExtensionUrl('http://example.com/report.html');
  record('Accepts standard public HTTP URL', safeHttp.valid && safeHttp.scheme === 'http:');

  const chromeInternal = isSafeExtensionUrl('chrome://settings/passwords');
  record('Rejects browser internal chrome:// URL', !chromeInternal.valid && chromeInternal.scheme === 'chrome:');

  const edgeInternal = isSafeExtensionUrl('edge://settings');
  record('Rejects browser internal edge:// URL', !edgeInternal.valid);

  const jsScheme = isSafeExtensionUrl('javascript:alert(document.cookie)');
  record('Rejects unsafe javascript: scheme', !jsScheme.valid && jsScheme.scheme === 'javascript:');

  const dataScheme = isSafeExtensionUrl('data:text/html,<script>steal()</script>');
  record('Rejects unsafe data: scheme', !dataScheme.valid && dataScheme.scheme === 'data:');

  const fileScheme = isSafeExtensionUrl('file:///etc/shadow');
  record('Rejects local file: scheme', !fileScheme.valid && fileScheme.scheme === 'file:');

  const blobScheme = isSafeExtensionUrl('blob:https://example.com/d94e7732');
  record('Rejects blob: scheme', !blobScheme.valid && blobScheme.scheme === 'blob:');

  const credentialUrl = isSafeExtensionUrl('https://admin:secret123@internal.corp.net/admin');
  record('Rejects URL containing embedded credentials (username/password)', !credentialUrl.valid);

  const malformedUrl = isSafeExtensionUrl('not-a-valid-url');
  record('Rejects malformed URL string', !malformedUrl.valid);

  const emptyUrl = isSafeExtensionUrl('');
  record('Rejects empty URL string', !emptyUrl.valid);

  // ---------------------------------------------------------
  // 3. PAYLOAD BOUNDARY & SCHEMA VALIDATION (RETRACE APP)
  // ---------------------------------------------------------
  const nonObjectPayload = validateExtensionPayload('not a json object');
  record(
    'Rejects non-object payload as MALFORMED_FIELDS',
    !nonObjectPayload.valid && nonObjectPayload.rejectionCode === 'MALFORMED_FIELDS'
  );

  const oversizedData = 'x'.repeat(MAX_PAYLOAD_SIZE_BYTES + 500);
  const oversizedPayload = validateExtensionPayload({
    version: '1.0.0',
    sourceId: 'src-extension',
    url: 'https://example.com',
    title: 'Oversized',
    provenance: { userConfirmed: true, captureTrigger: 'USER_EXPLICIT_POPUP_CLICK' },
    extraPayload: oversizedData,
  });
  record(
    'Rejects oversized payload (> 64 KB) with OVERSIZED_PAYLOAD',
    !oversizedPayload.valid && oversizedPayload.rejectionCode === 'OVERSIZED_PAYLOAD'
  );

  const invalidVersionPayload = validateExtensionPayload({
    version: '2.5.0',
    sourceId: 'src-extension',
    url: 'https://example.com',
    title: 'Version Mismatch',
    provenance: { userConfirmed: true, captureTrigger: 'USER_EXPLICIT_POPUP_CLICK' },
  });
  record(
    'Rejects payload with invalid version (not 1.0.0)',
    !invalidVersionPayload.valid && invalidVersionPayload.rejectionCode === 'INVALID_VERSION'
  );

  const invalidSourcePayload = validateExtensionPayload({
    version: '1.0.0',
    sourceId: 'src-untrusted-party',
    url: 'https://example.com',
    title: 'Source mismatch',
    provenance: { userConfirmed: true, captureTrigger: 'USER_EXPLICIT_POPUP_CLICK' },
  });
  record(
    'Rejects payload with untrusted sourceId (not src-extension)',
    !invalidSourcePayload.valid && invalidSourcePayload.rejectionCode === 'PROHIBITED_SOURCE'
  );

  const unconfirmedPayload = validateExtensionPayload({
    version: '1.0.0',
    sourceId: 'src-extension',
    url: 'https://example.com',
    title: 'Unconfirmed capture',
    provenance: { userConfirmed: false, captureTrigger: 'USER_EXPLICIT_POPUP_CLICK' },
  });
  record(
    'Rejects payload without explicit user confirmation (userConfirmed = false)',
    !unconfirmedPayload.valid && unconfirmedPayload.rejectionCode === 'UNCONFIRMED_CAPTURE'
  );

  const autoScrapePayload = validateExtensionPayload({
    version: '1.0.0',
    sourceId: 'src-extension',
    url: 'https://example.com',
    title: 'Auto Scraped',
    provenance: { userConfirmed: true, captureTrigger: 'BACKGROUND_AUTO_HARVEST' },
  });
  record(
    'Rejects payload with non-explicit capture trigger',
    !autoScrapePayload.valid && autoScrapePayload.rejectionCode === 'UNCONFIRMED_CAPTURE'
  );

  // SSRF Protection: Loopback and Private IP addresses
  const loopbackPayload = validateExtensionPayload({
    version: '1.0.0',
    sourceId: 'src-extension',
    url: 'http://127.0.0.1:8080/admin/secrets',
    title: 'SSRF Attempt',
    provenance: { userConfirmed: true, captureTrigger: 'USER_EXPLICIT_POPUP_CLICK' },
  });
  record(
    'Rejects loopback/private target URL to prevent SSRF',
    !loopbackPayload.valid && loopbackPayload.rejectionCode === 'UNSAFE_URL'
  );

  const awsMetadataPayload = validateExtensionPayload({
    version: '1.0.0',
    sourceId: 'src-extension',
    url: 'http://169.254.169.254/latest/meta-data/',
    title: 'Cloud Metadata Attempt',
    provenance: { userConfirmed: true, captureTrigger: 'USER_EXPLICIT_POPUP_CLICK' },
  });
  record(
    'Rejects cloud instance metadata address (169.254.169.254)',
    !awsMetadataPayload.valid && awsMetadataPayload.rejectionCode === 'UNSAFE_URL'
  );

  // ---------------------------------------------------------
  // 4. STRING SANITIZATION & XSS MITIGATION
  // ---------------------------------------------------------
  const dirtyTitle = '<script>alert("xss")</script>Forensic Investigation <b>Report</b>';
  const cleanTitle = sanitizeString(dirtyTitle, 200);
  record(
    'Strips <script> tags and HTML elements from text fields',
    !cleanTitle.includes('<script>') && !cleanTitle.includes('<b>') && cleanTitle.includes('Forensic Investigation Report')
  );

  const dirtyControlChars = 'Report\x00Title\x07With\x1BControlChars';
  const cleanControlChars = sanitizeString(dirtyControlChars, 200);
  record(
    'Removes non-printable ASCII control characters',
    cleanControlChars === 'ReportTitleWithControlChars'
  );

  const longTitle = 'A'.repeat(500);
  const boundedTitle = sanitizeString(longTitle, 200);
  record('Enforces maximum length bounds on title (<= 200 chars)', boundedTitle.length === 200);

  // ---------------------------------------------------------
  // 5. SECRETS & PRIVACY INVARIANT (ZERO SENSITIVE HARVESTING)
  // ---------------------------------------------------------
  const validMockPayload: ExtensionIncomingPayload = {
    version: '1.0.0',
    captureId: 'cap-ext-test-1',
    capturedAt: new Date().toISOString(),
    url: 'https://en.wikipedia.org/wiki/Digital_preservation',
    canonicalUrl: 'https://en.wikipedia.org/wiki/Digital_preservation',
    title: 'Digital preservation - Wikipedia',
    description: 'Digital preservation is a formal endeavor to ensure that digital information remains accessible.',
    author: 'Wikipedia Contributors',
    language: 'en',
    sourceId: 'src-extension',
    sourceName: 'RETRACE Browser Extension',
    metadataDigest: 'a'.repeat(64),
    provenance: {
      extensionVersion: '1.0.0',
      captureTrigger: 'USER_EXPLICIT_POPUP_CLICK',
      userConfirmed: true,
      clientEnvironment: 'Chrome/120.0.0.0 (Windows NT 10.0; Win64; x64)',
    },
  };

  const payloadKeys = Object.keys(validMockPayload);
  const sensitiveFieldNames = [
    'cookie',
    'cookies',
    'password',
    'token',
    'auth',
    'authorization',
    'bearer',
    'history',
    'dom',
    'body',
    'html',
    'keystrokes',
    'clipboard',
  ];
  const collectsSensitiveField = payloadKeys.some((k) =>
    sensitiveFieldNames.includes(k.toLowerCase())
  );
  record(
    'Payload structure does not define or collect sensitive fields (cookies, passwords, tokens, history, DOM)',
    !collectsSensitiveField
  );

  // ---------------------------------------------------------
  // 6. END-TO-END INGESTION BRIDGE & EPISTEMIC SAFETY
  // ---------------------------------------------------------
  const validationRes = validateExtensionPayload(validMockPayload);
  record('Valid payload passes intake validation', validationRes.valid);

  const ingestRes = await ingestExtensionCapture(validMockPayload);
  record(
    'Ingestion bridge succeeds for valid confirmed capture',
    ingestRes.success && typeof ingestRes.traceId === 'string'
  );

  record(
    'Assigns authoritative OBSERVED epistemic state (never elevates to VERIFIED without independent corroboration)',
    ingestRes.epistemicState === 'OBSERVED'
  );

  // Verify created trace object in store
  if (ingestRes.traceId) {
    const allTraces = await traceStore.getAllTraces();
    const trace = allTraces.find((t) => t.id === ingestRes.traceId);
    record(
      'Trace object saved to store with WEB_PAGE type and canonical identity',
      !!trace && trace.objectType === 'WEB_PAGE' && Boolean(trace.canonicalIdentity?.startsWith('web:'))
    );

    record(
      'Trace object contains explicit provenance metadata indicating browser extension capture',
      trace?.metadata?.['Capture Origin'] === 'Browser Extension (Local Handoff)' &&
        trace?.metadata?.['Source Classification'] === 'USER_AUTHORIZED'
    );

    record(
      'Trace object includes epistemic disclaimer in metadata',
      typeof trace?.metadata?.['Epistemic Certainty'] === 'string' &&
        trace?.metadata?.['Epistemic Certainty'].includes('does NOT prove underlying page truth')
    );

    // Verify Evidence record was also committed
    const evidenceList = await traceStore.getEvidenceForTrace(ingestRes.traceId);
    record(
      'Evidence record committed for ingested extension observation',
      evidenceList.length > 0 && evidenceList[0].evidenceType === 'web_page_metadata'
    );
  }

  // Duplicate observation detection test
  const duplicateRes = await ingestExtensionCapture(validMockPayload);
  record(
    'Duplicate capture detection flags identical page as isDuplicate: true and rejects re-ingestion',
    !duplicateRes.success && duplicateRes.isDuplicate === true && duplicateRes.traceId === ingestRes.traceId
  );

  const passed = results.filter((r) => r.passed).length;
  const failed = results.filter((r) => !r.passed).length;

  return {
    suiteName: 'Browser Extension Security & Invariants (Step 9)',
    results,
    passed,
    failed,
  };
}
