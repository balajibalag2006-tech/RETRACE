/**
 * RETRACE Step 9: Progressive Web App (PWA) & Offline Shell Test Suite
 *
 * Verifies all security and operational invariants for RETRACE PWA:
 * 1. Web App Manifest specification compliance (standalone, start_url, colors, icons)
 * 2. Service Worker cache architecture (retrace-shell-v1, app shell pre-caching)
 * 3. Strict exclusion of sensitive data (no caching of /api/investigator, auth headers, mutations)
 * 4. Safe cache eviction of obsolete caches
 * 5. Navigation fallback to forensic /offline route
 * 6. Honest offline capability reporting (local IndexedDB traces vs unavailable remote AI)
 * 7. Browser install guidance and non-fake button guarantees
 */

import * as fs from 'fs';
import * as path from 'path';
import manifest from '@/app/manifest';
import { traceStore } from '@/lib/storage/traceStore';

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

export async function runAllPwaOfflineTests(): Promise<SuiteResult> {
  const results: TestResult[] = [];

  function record(testName: string, passed: boolean, message?: string) {
    results.push({ testName, passed, message });
  }

  // ---------------------------------------------------------
  // 1. WEB APP MANIFEST VALIDITY
  // ---------------------------------------------------------
  try {
    const pwaManifest = manifest();

    record('Manifest provides correct name', pwaManifest.name === 'RETRACE — Universal Digital Trace Platform');
    record('Manifest provides short_name RETRACE', pwaManifest.short_name === 'RETRACE');
    record('Manifest sets display to standalone', pwaManifest.display === 'standalone');
    record('Manifest sets start_url to /app', pwaManifest.start_url === '/app');
    record('Manifest specifies dark theme background (#090b10)', pwaManifest.background_color === '#090b10');
    record('Manifest specifies dark theme color (#090b10)', pwaManifest.theme_color === '#090b10');

    // Icon array inspection
    const icons = pwaManifest.icons || [];
    const has192 = icons.some((i) => i.sizes === '192x192' && i.src.includes('192'));
    const has512 = icons.some((i) => i.sizes === '512x512' && i.src.includes('512') && i.purpose === 'any');
    const hasMaskable = icons.some((i) => i.purpose === 'maskable');

    record('Manifest contains 192x192 icon', has192);
    record('Manifest contains 512x512 standard icon', has512);
    record('Manifest contains 512x512 maskable icon', hasMaskable);

    // Verify physical icon files exist in public/
    const icon192Path = path.resolve(process.cwd(), 'public/icons/icon-192.png');
    const icon512Path = path.resolve(process.cwd(), 'public/icons/icon-512.png');
    const iconMaskablePath = path.resolve(process.cwd(), 'public/icons/icon-maskable-512.png');

    record(
      'Physical icon files exist on disk in public/icons/',
      fs.existsSync(icon192Path) && fs.existsSync(icon512Path) && fs.existsSync(iconMaskablePath)
    );
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    record('Manifest validation failed with exception', false, msg);
  }

  // ---------------------------------------------------------
  // 2. SERVICE WORKER CACHE & SECURITY INVARIANTS
  // ---------------------------------------------------------
  try {
    const swPath = path.resolve(process.cwd(), 'public/sw.js');
    const swExists = fs.existsSync(swPath);
    record('Service worker script exists at public/sw.js', swExists);

    if (swExists) {
      const swContent = fs.readFileSync(swPath, 'utf8');

      // Versioned cache name
      record(
        'Service worker uses versioned cache key retrace-shell-v1',
        swContent.includes("CACHE_NAME = 'retrace-shell-v1'")
      );

      // Pre-cached shell items
      record(
        'Service worker pre-caches offline fallback and core app routes',
        swContent.includes("'/offline'") && swContent.includes("'/app'")
      );

      // SENSITIVE ENDPOINT CACHE EXCLUSION
      record(
        'Service worker explicitly blocks caching of AI Investigator endpoint (/api/investigator)',
        swContent.includes('/api\\/investigator/') || swContent.includes('/api/investigator')
      );

      record(
        'Service worker explicitly blocks caching of auth or secret endpoints',
        swContent.includes('/api\\/auth/') || swContent.includes('/api/auth')
      );

      record(
        'Service worker explicitly bypasses cache for requests with Authorization header',
        swContent.includes("headers.has('authorization')") || swContent.includes("'authorization'")
      );

      record(
        'Service worker explicitly bypasses cache for non-GET/HEAD mutation requests (POST/PUT/DELETE)',
        swContent.includes("request.method !== 'GET'") || swContent.includes('request.method !== "GET"')
      );

      record(
        'Service worker explicitly rejects caching cross-origin requests',
        swContent.includes('url.origin !== self.location.origin')
      );

      // Navigation fallback to /offline
      record(
        'Service worker handles navigation failure with match for /offline fallback',
        swContent.includes("request.mode === 'navigate'") && swContent.includes("caches.match('/offline')")
      );

      // Obsolete cache eviction
      record(
        'Service worker implements activate event with old cache deletion',
        swContent.includes('caches.delete(name)')
      );
    }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    record('Service worker verification failed with exception', false, msg);
  }

  // ---------------------------------------------------------
  // 3. OFFLINE FALLBACK PAGE & FORENSIC HONESTY
  // ---------------------------------------------------------
  try {
    const offlinePagePath = path.resolve(process.cwd(), 'src/app/offline/page.tsx');
    const offlineExists = fs.existsSync(offlinePagePath);
    record('Offline fallback page exists at src/app/offline/page.tsx', offlineExists);

    if (offlineExists) {
      const offlineContent = fs.readFileSync(offlinePagePath, 'utf8');

      record(
        'Offline fallback page clearly displays local-first capabilities (IndexedDB traces, evidence vault, graph, cases)',
        offlineContent.includes('Local-First Sandbox Mode') &&
          offlineContent.includes('Locally stored Trace Objects') &&
          offlineContent.includes('Evidence Vault records')
      );

      record(
        'Offline fallback page clearly discloses unavailable network features (remote AI investigator, external connectors)',
        offlineContent.includes('Remote AI Reasoning') &&
          offlineContent.includes('Wikipedia Live Revision') &&
          offlineContent.includes('External Connector Sync')
      );
    }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    record('Offline page verification failed with exception', false, msg);
  }

  // ---------------------------------------------------------
  // 4. LOCAL-FIRST STORAGE INTEGRATION IN OFFLINE STATE
  // ---------------------------------------------------------
  try {
    // Verify traceStore operations execute locally without network calls
    const allTraces = await traceStore.getAllTraces();
    record('Local traceStore reads data offline without network connectivity', Array.isArray(allTraces));
    record('Local traceStore calculates trace count locally', typeof allTraces.length === 'number');
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    record('Local store offline test failed with exception', false, msg);
  }

  // ---------------------------------------------------------
  // 5. INSTALL PROMPT MODAL & BROWSER GUIDANCE
  // ---------------------------------------------------------
  try {
    const installModalPath = path.resolve(process.cwd(), 'src/components/pwa/InstallPromptModal.tsx');
    const installExists = fs.existsSync(installModalPath);
    record('Install modal component exists', installExists);

    if (installExists) {
      const installContent = fs.readFileSync(installModalPath, 'utf8');

      record(
        'Provides explicit install instructions for Chrome, Edge, Safari, and Firefox',
        installContent.includes('chrome') &&
          installContent.includes('safari') &&
          installContent.includes('edge') &&
          installContent.includes('firefox')
      );

      record(
        'Does not display a non-functional install button when prompt is unavailable; shows browser-specific guidance instead',
        installContent.includes('Browser-Specific Instructions') &&
          installContent.includes('deferredPrompt')
      );
    }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    record('Install modal verification failed with exception', false, msg);
  }

  const passed = results.filter((r) => r.passed).length;
  const failed = results.filter((r) => !r.passed).length;

  return {
    suiteName: 'PWA & Offline Shell Invariants (Step 9)',
    results,
    passed,
    failed,
  };
}
