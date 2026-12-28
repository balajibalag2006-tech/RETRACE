/**
 * RETRACE Security & Trace Engine Test Verification Runner
 * Runs all security checks, Step 1 trace engine, Step 2 Wikipedia, Step 3 Graph, and Step 4 Multi-Source Connectors.
 */

import { runAllSecurityTests } from '../src/lib/security/__tests__/security.test';
import { runAllTraceEngineTests } from '../src/lib/security/__tests__/traceEngine.test';
import { runAllWikipediaConnectorTests } from '../src/lib/security/__tests__/wikipediaConnector.test';
import { runAllTraceGraphTests } from '../src/lib/graph/__tests__/traceGraph.test';
import { runAllConnectorFrameworkTests } from '../src/lib/connectors/__tests__/connectorFramework.test';
import { runAllIdentityEngineTests } from '../src/lib/intelligence/identity/__tests__/identityEngine.test';
import { runAllTimelineEngineTests } from '../src/lib/timeline/__tests__/timelineEngine.test';
import { runAllInvestigationEngineTests } from '../src/lib/investigation/__tests__/investigationEngine.test';
import { runAllInvestigatorTests } from '../src/lib/investigator/__tests__/investigatorEngine.test';
import { runAllExtensionSecurityTests } from '../src/lib/extension/__tests__/extensionSecurity.test';
import { runAllPwaOfflineTests } from '../src/lib/pwa/__tests__/pwaOffline.test';
import { runAllProductionHardeningTests } from '../src/lib/security/__tests__/productionHardening.test';
import { runAllFileIngestionRegressionTests } from '../src/lib/security/__tests__/fileIngestionRegression.test';
import { runAllUniversalHistoryTests } from '../src/lib/history/__tests__/universalHistory.test';
import { runAllInstagramConnectorTests } from '../src/lib/connectors/social/__tests__/instagramConnector.test';

async function main() {
  console.log('====================================================');
  console.log('  RETRACE SECURITY & PRODUCTION HARDENING TEST SUITE');
  console.log('  Verifying security, engine, Wikipedia, graph, connectors, identity, timeline, investigation, AI investigator, extension, PWA & hardening');
  console.log('====================================================\n');

  const startTime = Date.now();

  console.log('--- SECTION 1: SECURITY & PRIVACY INVARIANTS ---');
  const secSuite = await runAllSecurityTests();
  for (const r of secSuite.results) {
    const icon = r.passed ? '✓ [PASS]' : '✗ [FAIL]';
    console.log(`${icon.padEnd(9)} ${r.testName}`);
    if (r.message) {
      console.log(`          ↳ ${r.message}`);
    }
  }

  console.log('\n--- SECTION 2: STEP 1 TRACE ENGINE INVARIANTS ---');
  const engineSuite = await runAllTraceEngineTests();
  for (const r of engineSuite.results) {
    const icon = r.passed ? '✓ [PASS]' : '✗ [FAIL]';
    console.log(`${icon.padEnd(9)} ${r.testName}`);
    if (r.message) {
      console.log(`          ↳ ${r.message}`);
    }
  }

  console.log('\n--- SECTION 3: WIKIPEDIA CONNECTOR INVARIANTS (STEP 2) ---');
  const wikiSuite = await runAllWikipediaConnectorTests();
  for (const r of wikiSuite.results) {
    const icon = r.passed ? '✓ [PASS]' : '✗ [FAIL]';
    console.log(`${icon.padEnd(9)} ${r.testName}`);
    if (r.message) {
      console.log(`          ↳ ${r.message}`);
    }
  }

  console.log('\n--- SECTION 4: TRACE GRAPH & RELATIONSHIP INTELLIGENCE INVARIANTS (STEP 3) ---');
  const graphSuite = await runAllTraceGraphTests();
  for (const r of graphSuite.results) {
    const icon = r.passed ? '✓ [PASS]' : '✗ [FAIL]';
    console.log(`${icon.padEnd(9)} ${r.testName}`);
    if (r.message) {
      console.log(`          ↳ ${r.message}`);
    }
  }

  console.log('\n--- SECTION 5: MULTI-SOURCE CONNECTOR FRAMEWORK INVARIANTS (STEP 4) ---');
  const connectorSuite = await runAllConnectorFrameworkTests();
  for (const r of connectorSuite.results) {
    const icon = r.passed ? '✓ [PASS]' : '✗ [FAIL]';
    console.log(`${icon.padEnd(9)} ${r.testName}`);
    if (r.message) {
      console.log(`          ↳ ${r.message}`);
    }
  }

  console.log('\n--- SECTION 6: UNIVERSAL TRACE OBJECT & IDENTITY INTELLIGENCE INVARIANTS (STEP 5) ---');
  const identitySuite = await runAllIdentityEngineTests();
  for (const r of identitySuite.results) {
    const icon = r.passed ? '✓ [PASS]' : '✗ [FAIL]';
    console.log(`${icon.padEnd(9)} ${r.testName}`);
    if (r.message) {
      console.log(`          ↳ ${r.message}`);
    }
  }

  console.log('\n--- SECTION 7: TIMELINE & TIME MACHINE ENGINE INVARIANTS (STEP 6) ---');
  const timelineSuite = await runAllTimelineEngineTests();
  for (const r of timelineSuite.results) {
    const icon = r.passed ? '✓ [PASS]' : '✗ [FAIL]';
    console.log(`${icon.padEnd(9)} ${r.testName}`);
    if (r.message) {
      console.log(`          ↳ ${r.message}`);
    }
  }

  console.log('\n--- SECTION 8: EVIDENCE & INVESTIGATION INTELLIGENCE INVARIANTS (STEP 7) ---');
  const investigationSuite = await runAllInvestigationEngineTests();
  for (const r of investigationSuite.results) {
    const icon = r.passed ? '✓ [PASS]' : '✗ [FAIL]';
    console.log(`${icon.padEnd(9)} ${r.testName}`);
    if (r.message) {
      console.log(`          ↳ ${r.message}`);
    }
  }

  console.log('\n--- SECTION 9: AI INVESTIGATOR & REASONING ENGINE INVARIANTS (STEP 8) ---');
  const aiSuite = await runAllInvestigatorTests();
  for (const r of aiSuite.results) {
    const icon = r.passed ? '✓ [PASS]' : '✗ [FAIL]';
    console.log(`${icon.padEnd(9)} ${r.testName}`);
    if (r.message) {
      console.log(`          ↳ ${r.message}`);
    }
  }

  console.log('\n--- SECTION 10: BROWSER EXTENSION SECURITY INVARIANTS (STEP 9) ---');
  const extSuite = await runAllExtensionSecurityTests();
  for (const r of extSuite.results) {
    const icon = r.passed ? '✓ [PASS]' : '✗ [FAIL]';
    console.log(`${icon.padEnd(9)} ${r.testName}`);
    if (r.message) {
      console.log(`          ↳ ${r.message}`);
    }
  }

  console.log('\n--- SECTION 11: PROGRESSIVE WEB APP & OFFLINE SHELL INVARIANTS (STEP 9) ---');
  const pwaSuite = await runAllPwaOfflineTests();
  for (const r of pwaSuite.results) {
    const icon = r.passed ? '✓ [PASS]' : '✗ [FAIL]';
    console.log(`${icon.padEnd(9)} ${r.testName}`);
    if (r.message) {
      console.log(`          ↳ ${r.message}`);
    }
  }

  console.log('\n--- SECTION 12: PRODUCTION HARDENING & INTEGRITY INVARIANTS (STEP 10) ---');
  const hardeningSuite = await runAllProductionHardeningTests();
  for (const r of hardeningSuite.results) {
    const icon = r.passed ? '✓ [PASS]' : '✗ [FAIL]';
    console.log(`${icon.padEnd(9)} ${r.testName}`);
    if (r.message) {
      console.log(`          ↳ ${r.message}`);
    }
  }

  console.log('\n--- SECTION 13: FILE INGESTION & INDEXEDDB DEADLOCK REGRESSION TESTS ---');
  const ingestionSuite = await runAllFileIngestionRegressionTests();
  for (const r of ingestionSuite.results) {
    const icon = r.passed ? '✓ [PASS]' : '✗ [FAIL]';
    console.log(`${icon.padEnd(9)} ${r.testName}`);
    if (r.message) {
      console.log(`          ↳ ${r.message}`);
    }
  }

  console.log('\n--- SECTION 14: UNIVERSAL HISTORY EXPLORER VERIFICATION ---');
  const universalSuite = await runAllUniversalHistoryTests();
  for (const r of universalSuite.results) {
    const icon = r.passed ? '✓ [PASS]' : '✗ [FAIL]';
    console.log(`${icon.padEnd(9)} ${r.testName}`);
    if (r.message) {
      console.log(`          ↳ ${r.message}`);
    }
  }

  console.log('\n--- SECTION 15: INSTAGRAM CONNECTOR & SOCIAL ROUTING ---');
  const instagramSuite = await runAllInstagramConnectorTests();
  for (const r of instagramSuite.results) {
    const icon = r.passed ? '✓ [PASS]' : '✗ [FAIL]';
    console.log(`${icon.padEnd(9)} ${r.testName}`);
    if (r.message) {
      console.log(`          ↳ ${r.message}`);
    }
  }

  const elapsed = Date.now() - startTime;
  const totalPassed =
    secSuite.passed +
    engineSuite.passed +
    wikiSuite.passed +
    graphSuite.passed +
    connectorSuite.passed +
    identitySuite.passed +
    timelineSuite.passed +
    investigationSuite.passed +
    aiSuite.passed +
    extSuite.passed +
    pwaSuite.passed +
    hardeningSuite.passed +
    ingestionSuite.passed +
    universalSuite.passed +
    instagramSuite.passed;
  const totalFailed =
    secSuite.failed +
    engineSuite.failed +
    wikiSuite.failed +
    graphSuite.failed +
    connectorSuite.failed +
    identitySuite.failed +
    timelineSuite.failed +
    investigationSuite.failed +
    aiSuite.failed +
    extSuite.failed +
    pwaSuite.failed +
    hardeningSuite.failed +
    ingestionSuite.failed +
    universalSuite.failed +
    instagramSuite.failed;
  const totalChecks =
    secSuite.results.length +
    engineSuite.results.length +
    wikiSuite.results.length +
    graphSuite.results.length +
    connectorSuite.results.length +
    identitySuite.results.length +
    timelineSuite.results.length +
    investigationSuite.results.length +
    aiSuite.results.length +
    extSuite.results.length +
    pwaSuite.results.length +
    hardeningSuite.results.length +
    ingestionSuite.results.length +
    universalSuite.results.length +
    instagramSuite.results.length;

  console.log('\n----------------------------------------------------');
  console.log(
    `Total Checks: ${totalChecks} | Passed: ${totalPassed} | Failed: ${totalFailed} | Duration: ${elapsed}ms`
  );
  console.log('----------------------------------------------------');

  if (totalFailed > 0) {
    console.error(`\nFAILED: ${totalFailed} check(s) did not meet invariants.`);
    process.exit(1);
  } else {
    console.log(
      `\nSUCCESS: All ${totalChecks} security, trace engine, Wikipedia, graph, connector, identity, timeline, investigation, AI investigator, extension, PWA, and production hardening invariants verified successfully.`
    );
    process.exit(0);
  }
}

main().catch((err) => {
  console.error('Fatal test runner error:', err);
  process.exit(1);
});


