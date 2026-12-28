/**
 * RETRACE Step 10: Production Hardening, Security, Data Integrity & Accessibility Test Suite
 *
 * Verifies all hardening invariants for:
 * 1. Advanced SSRF defense: credential rejection, dangerous port blocks, IPv6 and cloud metadata
 * 2. Complete secret scrubbing across investigation reports & exports
 * 3. Local data vault export/import integrity, schema validation, and checksum verification
 * 4. Storage health diagnostics and getTrace alias integrity
 * 5. Accessibility standards: modal keyboard focus, ARIA labels, and prefers-reduced-motion
 * 6. CSP security header alignment with authorized connector hosts
 */

import * as fs from 'fs';
import * as path from 'path';
import { validateUrlForSsrf } from '@/app/api/investigator/route';
import { scrubSensitiveSecrets } from '@/lib/investigation/reportEngine';
import {
  exportVaultArchive,
  validateVaultArchive,
  importVaultArchive,
  VAULT_EXPORT_SCHEMA_VERSION,
} from '@/lib/storage/vaultBackup';
import { traceStore } from '@/lib/storage/traceStore';
import nextConfig from '../../../../next.config';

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

export async function runAllProductionHardeningTests(): Promise<SuiteResult> {
  const results: TestResult[] = [];

  function record(testName: string, passed: boolean, message?: string) {
    results.push({ testName, passed, message });
  }

  // ---------------------------------------------------------
  // 1. ADVANCED SSRF & PORT DEFENSE
  // ---------------------------------------------------------
  const credentialUrl = validateUrlForSsrf('https://admin:secret123@api.openai.com/v1/chat', false);
  record('SSRF blocks target URL with embedded username/password credentials', !credentialUrl.allowed);

  const sshPortUrl = validateUrlForSsrf('https://api.openai.com:22/v1/chat', false);
  record('SSRF blocks non-standard dangerous port 22 (SSH)', !sshPortUrl.allowed);

  const redisPortUrl = validateUrlForSsrf('http://192.168.1.50:6379/v1/chat', false);
  record('SSRF blocks non-standard database port 6379 (Redis)', !redisPortUrl.allowed);

  const alibabaMeta = validateUrlForSsrf('http://100.100.100.200/latest/meta-data/', false);
  record('SSRF blocks Alibaba cloud metadata IP (100.100.100.200)', !alibabaMeta.allowed);

  const internalLocal = validateUrlForSsrf('http://service.corp.internal/v1/chat', false);
  record('SSRF blocks internal domain ending in .internal', !internalLocal.allowed);

  const ipv6Loopback = validateUrlForSsrf('http://[::1]:8080/v1/chat', false);
  record('SSRF blocks IPv6 loopback [::1]', !ipv6Loopback.allowed);

  const ipv6LinkLocal = validateUrlForSsrf('http://[fe80::1ff:fe23:4567]:8080/v1/chat', false);
  record('SSRF blocks IPv6 link-local address', !ipv6LinkLocal.allowed);

  const ipv6Mapped = validateUrlForSsrf('http://[::ffff:127.0.0.1]:8080/v1/chat', false);
  record('SSRF blocks IPv4-mapped loopback address [::ffff:127.0.0.1]', !ipv6Mapped.allowed);

  const validPublicHttps = validateUrlForSsrf('https://api.openai.com/v1/chat/completions', false);
  record('SSRF permits legitimate public HTTPS API endpoint on standard port 443', validPublicHttps.allowed);

  // ---------------------------------------------------------
  // 2. COMPLETE SECRET SCRUBBING & REDACTION
  // ---------------------------------------------------------
  const textWithOpenAiKey = 'Analysis generated using key sk-proj-1234567890abcdef1234567890 securely.';
  const scrubbedOpenAi = scrubSensitiveSecrets(textWithOpenAiKey);
  record(
    'Scrubs OpenAI API keys from investigation reports',
    !scrubbedOpenAi.includes('sk-proj-') && scrubbedOpenAi.includes('[REDACTED_SECRET]')
  );

  const textWithJwt = 'User session header eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.signature1234567890 was recorded.';
  const scrubbedJwt = scrubSensitiveSecrets(textWithJwt);
  record(
    'Scrubs JWT tokens from investigation reports',
    !scrubbedJwt.includes('eyJhbGciOiJI') && scrubbedJwt.includes('[REDACTED_SECRET]')
  );

  const textWithGhp = 'Committed by ghp_abcdef1234567890abcdef1234567890 on GitHub.';
  const scrubbedGhp = scrubSensitiveSecrets(textWithGhp);
  record(
    'Scrubs GitHub Personal Access Tokens (ghp_)',
    !scrubbedGhp.includes('ghp_abcdef') &&
      (scrubbedGhp.includes('[REDACTED_GITHUB_TOKEN]') || scrubbedGhp.includes('[REDACTED_SECRET]'))
  );

  const textWithPrivateKey = 'Cert: -----BEGIN RSA PRIVATE KEY-----\nMIIEowIBAAKCAQEA...\n-----END RSA PRIVATE KEY-----';
  const scrubbedKey = scrubSensitiveSecrets(textWithPrivateKey);
  record('Scrubs private RSA / SSH key blocks', !scrubbedKey.includes('BEGIN RSA PRIVATE KEY'));

  // ---------------------------------------------------------
  // 3. DATA VAULT EXPORT & IMPORT INTEGRITY
  // ---------------------------------------------------------
  const exportArchive = await exportVaultArchive();
  record('Vault export archive produces valid JSON string', typeof exportArchive.json === 'string');

  const validArchiveVal = await validateVaultArchive(exportArchive.json);
  record(
    'Vault archive validation passes with schemaVersion retrace-vault-export-v1',
    validArchiveVal.valid && validArchiveVal.payload?.schemaVersion === VAULT_EXPORT_SCHEMA_VERSION
  );

  record(
    'Vault archive includes valid cryptographic SHA-256 seal',
    Boolean(validArchiveVal.payload?.integrityHash && validArchiveVal.payload.integrityHash.length === 64)
  );

  // Tampered archive verification
  if (validArchiveVal.payload) {
    const tamperedPayload = JSON.parse(exportArchive.json);
    // Tamper with data without updating hash
    tamperedPayload.data.traces.push({ id: 'tampered-trace', name: 'Injected Fake Trace' });
    const tamperedVal = await validateVaultArchive(JSON.stringify(tamperedPayload));
    record(
      'Rejects tampered vault archive as CHECKSUM_MISMATCH',
      !tamperedVal.valid && tamperedVal.rejectionCode === 'CHECKSUM_MISMATCH'
    );
  }

  const badSchemaVal = await validateVaultArchive(JSON.stringify({ schemaVersion: 'unknown-v9', data: {} }));
  record(
    'Rejects unknown schema version as INVALID_SCHEMA',
    !badSchemaVal.valid && badSchemaVal.rejectionCode === 'INVALID_SCHEMA'
  );

  const nonJsonVal = await validateVaultArchive('not valid json {');
  record(
    'Rejects malformed JSON as MALFORMED_JSON',
    !nonJsonVal.valid && nonJsonVal.rejectionCode === 'MALFORMED_JSON'
  );

  // Safe import execution
  if (validArchiveVal.payload) {
    const importRes = await importVaultArchive(validArchiveVal.payload);
    record(
      'Import vault archive executes without error and reports counts',
      importRes.success === true && typeof importRes.skippedDuplicates === 'number'
    );
  }

  // ---------------------------------------------------------
  // 4. STORAGE HEALTH DIAGNOSTICS & GETTRACE ALIAS
  // ---------------------------------------------------------
  const diagnostics = traceStore.getStorageDiagnostics();
  record(
    'traceStore exposes diagnostic storage health metadata',
    diagnostics !== undefined &&
      typeof diagnostics.traceCount === 'number' &&
      typeof diagnostics.isInitialized === 'boolean'
  );

  const nonExistentTrace = await traceStore.getTrace('non-existent-id-xyz');
  record('traceStore.getTrace returns null safely for missing trace without throwing', nonExistentTrace === null);

  // ---------------------------------------------------------
  // 5. ACCESSIBILITY & REDUCED MOTION INVARIANTS
  // ---------------------------------------------------------
  try {
    const cssPath = path.resolve(process.cwd(), 'src/app/globals.css');
    const cssContent = fs.readFileSync(cssPath, 'utf8');
    record(
      'globals.css defines prefers-reduced-motion media query for motion accessibility',
      cssContent.includes('prefers-reduced-motion: reduce') &&
        cssContent.includes('animation-duration: 0.01ms')
    );

    const modalPath = path.resolve(process.cwd(), 'src/components/ui/Modal.tsx');
    const modalContent = fs.readFileSync(modalPath, 'utf8');
    record(
      'Modal component includes tabIndex={-1} and aria-labelledby for screen readers',
      modalContent.includes('tabIndex={-1}') && modalContent.includes('aria-labelledby')
    );
    record(
      'Modal close button includes focus-visible keyboard ring styling',
      modalContent.includes('focus-visible:ring-2') && modalContent.includes('focus-visible:outline-none')
    );
  } catch (err: unknown) {
    record('Accessibility files verification failed', false, String(err));
  }

  // ---------------------------------------------------------
  // 6. CSP HEADER COMPATIBILITY
  // ---------------------------------------------------------
  try {
    if (nextConfig.headers) {
      const headersList = await nextConfig.headers();
      const globalHeaders = headersList.find((h: any) => h.source === '/(.*)');
      const cspHeader = globalHeaders?.headers?.find((h: any) => h.key === 'Content-Security-Policy');

      record(
        'CSP includes connect-src allowing self, *.wikipedia.org, and api.github.com',
        Boolean(
          cspHeader &&
            cspHeader.value.includes('connect-src') &&
            cspHeader.value.includes('wikipedia.org') &&
            cspHeader.value.includes('api.github.com')
        )
      );
    } else {
      record('nextConfig headers defined', false, 'headers() is undefined');
    }
  } catch (err: unknown) {
    record('CSP check failed', false, String(err));
  }

  const passed = results.filter((r) => r.passed).length;
  const failed = results.filter((r) => !r.passed).length;

  return {
    suiteName: 'Production Hardening & Verification (Step 10)',
    results,
    passed,
    failed,
  };
}
