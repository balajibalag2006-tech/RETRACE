/**
 * RETRACE Instagram Connector & Social Routing Verification Suite
 */

import '../../index';
import { connectorRegistry } from '../../core/connectorRegistry';
import { publicWebConnector } from '../../web/webConnector';
import {
  detectSocialPlatform,
  parseInstagramUrl,
} from '../platformDetector';
import { instagramConnector } from '../instagramConnector';
import { permissionEngine } from '@/lib/security/permissionEngine';
import { traceStore } from '@/lib/storage/traceStore';
import { lookupSocialMetricAtTimestamp } from '../socialFramework';

export async function runAllInstagramConnectorTests(): Promise<{
  passed: number;
  failed: number;
  results: { testName: string; passed: boolean; message?: string }[];
}> {
  const results: { testName: string; passed: boolean; message?: string }[] = [];
  const record = (testName: string, passed: boolean, message?: string) =>
    results.push({ testName, passed, message });

  // 1. Post URL parsing & tracking parameter stripping
  {
    const res = parseInstagramUrl('https://www.instagram.com/p/C8xYz12AbCd/?igsh=MTIzNDU2&utm_source=ig_web_copy_link');
    record(
      'ig_1_post_url_normalized_tracking_stripped',
      res.valid &&
        res.platform === 'instagram' &&
        res.contentType === 'Post' &&
        res.shortcode === 'C8xYz12AbCd' &&
        res.canonicalUrl === 'https://www.instagram.com/p/C8xYz12AbCd/' &&
        res.strippedTrackingParams.includes('igsh'),
      `Normalized to ${res.canonicalUrl}; stripped: ${res.strippedTrackingParams.join(', ')}`
    );
  }

  // 2. Reel & IGTV & user-prefixed URLs
  {
    const reel = parseInstagramUrl('https://instagram.com/reel/DeFgHiJk123/?igsh=abc');
    const tv = parseInstagramUrl('https://instagram.com/tv/TvCode1234/');
    const userPost = parseInstagramUrl('https://www.instagram.com/nasa/p/UserPost999/');
    record(
      'ig_2_reel_igtv_user_prefixed_urls',
      reel.valid && reel.contentType === 'Reel' && reel.shortcode === 'DeFgHiJk123' &&
        tv.valid && tv.contentType === 'IGTV' && tv.shortcode === 'TvCode1234' &&
        userPost.valid && userPost.contentType === 'Post' && userPost.shortcode === 'UserPost999',
      'Reel, IGTV, and username-prefixed post URLs parsed accurately'
    );
  }

  // 3. Impersonating domains & unsafe URLs blocked
  {
    const fake1 = detectSocialPlatform('https://instagram.com.evil.com/p/ABC1234/');
    const fake2 = detectSocialPlatform('https://evil-instagram.com/p/ABC1234/');
    const unsafe = parseInstagramUrl('javascript:alert(1)');
    const embedded = parseInstagramUrl('https://user:pass@www.instagram.com/p/ABC1234/');
    record(
      'ig_3_impersonation_and_unsafe_blocked',
      !fake1.valid && fake1.isImpersonationAttempt === true &&
        !fake2.valid && fake2.isImpersonationAttempt === true &&
        !unsafe.valid &&
        !embedded.valid && embedded.errorCode === 'SECURITY_BLOCKED',
      'Impersonating domains, javascript:, and embedded credentials strictly rejected'
    );
  }

  // 4. All 6 social platforms detected and blocked from generic Public Web connector
  {
    const urls = [
      'https://www.instagram.com/p/ABC1234/',
      'https://www.facebook.com/watch/?v=123',
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      'https://x.com/openai/status/1234567890',
      'https://www.linkedin.com/posts/test_activity-1',
      'https://www.reddit.com/r/osint/comments/abc123/test/',
    ];
    const allDetected = urls.every((u) => detectSocialPlatform(u).detected);
    const noneHandledByWeb = urls.every((u) => !publicWebConnector.canHandle(u));
    const webRejectsIg = !publicWebConnector.validate('https://www.instagram.com/p/ABC1234/').valid;
    record(
      'ig_4_social_urls_not_routed_to_public_web',
      allDetected && noneHandledByWeb && webRejectsIg,
      'All 6 social platforms detected and prevented from falling through to Public Web fetcher'
    );
  }

  // 5. Connector Registry routing (Instagram, Wikipedia, GitHub, Public Web)
  {
    const igConn = connectorRegistry.findConnectorForInput('https://www.instagram.com/reel/AbCdEf123/');
    const wikiConn = connectorRegistry.findConnectorForInput('https://en.wikipedia.org/wiki/Cryptography');
    const ghConn = connectorRegistry.findConnectorForInput('https://github.com/vercel/next.js');
    const webConn = connectorRegistry.findConnectorForInput('https://example.com/article');
    record(
      'ig_5_connector_registry_routing',
      igConn?.id === 'instagram_public' &&
        wikiConn?.id === 'wikipedia_public' &&
        ghConn?.id === 'github_public' &&
        webConn?.id === 'public_web',
      'Registry routes Instagram -> instagram_public while keeping Wikipedia, GitHub, and Web intact'
    );
  }

  // 6. Permission denial enforced before trace execution
  {
    permissionEngine.revokeAuthorization('src-instagram');
    const denied = await instagramConnector.trace('https://www.instagram.com/p/PermTest123/');
    record(
      'ig_6_permission_denial_enforced',
      !denied.success && denied.state === 'ACCESS_DENIED' && denied.errorCode === 'PERMISSION_DENIED',
      'Unconsented trace rejected with PERMISSION_DENIED'
    );
  }

  // 7. Free URL-only observation persistence + UNKNOWN unavailable fields + duplicate prevention
  {
    const preUrl = 'https://www.instagram.com/p/UrlOnlyTest1/?igsh=stripme';
    const saved = await instagramConnector.saveUrlOnlyObservation(preUrl, { mode: 'URL_ONLY' });
    const t = saved.data?.traceObject;
    const dup = await instagramConnector.saveUrlOnlyObservation(
      'https://instagram.com/p/UrlOnlyTest1/'
    );
    record(
      'ig_7_url_only_observation_and_duplicate_guard',
      saved.success &&
        t?.objectType === 'SOCIAL_POST' &&
        t?.sourceId === 'INSTAGRAM_URL_ONLY' &&
        t?.metadata?.['Username'] === 'UNKNOWN' &&
        t?.metadata?.['Likes'] === 'UNKNOWN' &&
        t?.metadata?.['Caption'] === 'UNKNOWN' &&
        !dup.success &&
        dup.errorCode === 'PARTIAL_DATA',
      'URL-only observation saved with UNKNOWN fields preserved; normalized duplicate detected'
    );

    // 8. User-provided metadata import & historical timestamp honesty
    const imp = await instagramConnector.importUserProvidedMetadata(
      'https://www.instagram.com/p/UrlOnlyTest1/',
      {
        username: 'public_creator',
        caption: 'Sample user-provided observation',
        likes: 250,
        comments: 14,
        hashtags: ['#osint'],
      }
    );
    const updatedObs = t ? await traceStore.getObservationsForTrace(t.id) : [];
    const lookupMiss = lookupSocialMetricAtTimestamp(
      [
        {
          id: 'ig-s1',
          postUrl: 'https://www.instagram.com/p/UrlOnlyTest1/',
          platform: 'instagram',
          observedAt: new Date().toISOString(),
          likes: 250,
          sourceLabel: 'USER_PROVIDED',
        },
      ],
      '2020-01-01T20:00:00Z'
    );
    record(
      'ig_8_user_metadata_import_and_history_honesty',
      imp.success &&
        updatedObs.length >= 2 &&
        !lookupMiss.exactRecordedValueAvailable &&
        lookupMiss.message === 'Historical metrics unavailable for this timestamp.',
      `Imported observation persisted (obs=${updatedObs.length}); missing historical timestamp returned honest unavailable message`
    );

    // Clean up isolated test trace
    if (t) {
      await traceStore.deleteTrace(t.id);
    }
  }

  const passed = results.filter((r) => r.passed).length;
  const failed = results.filter((r) => !r.passed).length;
  return { passed, failed, results };
}
