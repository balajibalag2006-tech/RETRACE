/**
 * RETRACE Social Media History Connector Framework (Phase 11)
 *
 * Truthful, permission-controlled framework prepared for:
 * Instagram, Facebook, YouTube, LinkedIn, X, Reddit.
 *
 * Epistemic Guarantees:
 * - Zero fake API integrations, zero scraping, zero private account bypass.
 * - Answers timestamped metric questions ("How many likes at yesterday 8 PM?")
 *   strictly from recorded observations — otherwise returns:
 *   "Historical metrics unavailable for this timestamp." plus nearest observation separately.
 * - Trend analysis is strictly bounded by actual snapshot sampling intervals.
 */

import { CapabilityStatus } from '@/lib/history/universalHistoryTypes';

export type SocialPlatformId = 'instagram' | 'facebook' | 'youtube' | 'linkedin' | 'x' | 'reddit';

export interface SocialPlatformDescriptor {
  id: SocialPlatformId;
  name: string;
  capabilityStatus: CapabilityStatus;
  supportedAccessMethods: string[];
  requiredConfig: string;
  limitations: string[];
}

export const SOCIAL_PLATFORM_DESCRIPTORS: readonly SocialPlatformDescriptor[] = [
  {
    id: 'youtube',
    name: 'YouTube',
    capabilityStatus: 'REQUIRES_CONFIGURATION',
    supportedAccessMethods: ['Official YouTube Data API v3 (user-supplied key)', 'User-provided export/snapshots'],
    requiredConfig: 'Configure a Google Cloud YouTube Data API v3 key (server-side only) or import timestamped snapshots.',
    limitations: ['Historical views/likes prior to RETRACE observation are not exposed retroactively by the public API.'],
  },
  {
    id: 'reddit',
    name: 'Reddit',
    capabilityStatus: 'REQUIRES_CONFIGURATION',
    supportedAccessMethods: ['Official Reddit OAuth API (app credentials)', 'User-provided export/snapshots'],
    requiredConfig: 'Register a Reddit OAuth read-only application or import post/comment JSON exports.',
    limitations: ['Removed/private subreddit content cannot be accessed.'],
  },
  {
    id: 'instagram',
    name: 'Instagram',
    capabilityStatus: 'REQUIRES_CONFIGURATION',
    supportedAccessMethods: ['Official Meta Graph API (Business/Creator authorized)', 'User-downloaded account export'],
    requiredConfig: 'Official Meta Developer App + authorized account OAuth required.',
    limitations: ['Private accounts and arbitrary public scraping are strictly prohibited.'],
  },
  {
    id: 'facebook',
    name: 'Facebook',
    capabilityStatus: 'REQUIRES_CONFIGURATION',
    supportedAccessMethods: ['Official Meta Graph API (authorized scopes)', 'User-downloaded account export'],
    requiredConfig: 'Official Meta Developer App + explicit OAuth authorization required.',
    limitations: ['Does not bypass authentication, groups, or privacy settings.'],
  },
  {
    id: 'linkedin',
    name: 'LinkedIn',
    capabilityStatus: 'REQUIRES_CONFIGURATION',
    supportedAccessMethods: ['Official LinkedIn OAuth API', 'User-downloaded archive export'],
    requiredConfig: 'LinkedIn Developer App with approved API scopes required.',
    limitations: ['No automated scraping of member profiles or posts.'],
  },
  {
    id: 'x',
    name: 'X (Twitter)',
    capabilityStatus: 'REQUIRES_CONFIGURATION',
    supportedAccessMethods: ['Official X API (developer credentials)', 'User-downloaded archive export'],
    requiredConfig: 'Official X Developer Portal API credentials required (free tier has strict limits).',
    limitations: ['Edit history and historical engagement snapshots are unavailable without authorized API access or prior observation.'],
  },
];

export interface SocialEngagementSnapshot {
  id: string;
  postUrl: string;
  platform: SocialPlatformId;
  observedAt: string; // ISO timestamp when snapshot was genuinely recorded
  likes?: number;
  comments?: number;
  views?: number;
  shares?: number;
  sourceLabel: string; // e.g. 'USER_EXPORT' | 'MANUAL_OBSERVATION'
}

export interface TimestampMetricLookupResult {
  exactRecordedValueAvailable: boolean;
  message: string;
  snapshot: SocialEngagementSnapshot | null;
  nearestObservation: SocialEngagementSnapshot | null;
  nearestDistanceMinutes: number | null;
}

/**
 * Looks up recorded engagement metrics at a requested timestamp.
 * Strictly returns "Historical metrics unavailable for this timestamp." when no
 * exact observation within the tolerance window exists.
 */
export function lookupSocialMetricAtTimestamp(
  snapshots: SocialEngagementSnapshot[],
  targetTimestampIso: string,
  toleranceMinutes = 15
): TimestampMetricLookupResult {
  if (!snapshots.length) {
    return {
      exactRecordedValueAvailable: false,
      message: 'Historical metrics unavailable for this timestamp.',
      snapshot: null,
      nearestObservation: null,
      nearestDistanceMinutes: null,
    };
  }

  const targetMs = new Date(targetTimestampIso).getTime();
  if (isNaN(targetMs)) {
    return {
      exactRecordedValueAvailable: false,
      message: 'Historical metrics unavailable for this timestamp.',
      snapshot: null,
      nearestObservation: null,
      nearestDistanceMinutes: null,
    };
  }

  let nearest: SocialEngagementSnapshot | null = null;
  let nearestDiffMs = Infinity;

  for (const s of snapshots) {
    const ms = new Date(s.observedAt).getTime();
    if (isNaN(ms)) continue;
    const diff = Math.abs(ms - targetMs);
    if (diff < nearestDiffMs) {
      nearestDiffMs = diff;
      nearest = s;
    }
  }

  const distanceMinutes = nearestDiffMs === Infinity ? null : Math.round(nearestDiffMs / (1000 * 60));
  const isExact = nearest !== null && distanceMinutes !== null && distanceMinutes <= toleranceMinutes;

  if (isExact) {
    return {
      exactRecordedValueAvailable: true,
      message: `Recorded observation found within ${distanceMinutes} minute(s) of requested timestamp.`,
      snapshot: nearest,
      nearestObservation: nearest,
      nearestDistanceMinutes: distanceMinutes,
    };
  }

  return {
    exactRecordedValueAvailable: false,
    message: 'Historical metrics unavailable for this timestamp.',
    snapshot: null,
    nearestObservation: nearest,
    nearestDistanceMinutes: distanceMinutes,
  };
}

/**
 * Computes observed growth deltas between real timestamped snapshots.
 * Never claims a precise trending start time beyond the actual sampling interval.
 */
export function analyzeSocialGrowth(snapshots: SocialEngagementSnapshot[]) {
  if (snapshots.length < 2) {
    return {
      hasTrendData: false,
      deltas: [],
      samplingNotice: 'At least two timestamped observations are required to measure growth.',
    };
  }
  const sorted = [...snapshots].sort(
    (a, b) => new Date(a.observedAt).getTime() - new Date(b.observedAt).getTime()
  );
  const deltas = [];
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1];
    const curr = sorted[i];
    const intervalHours = Math.max(
      0,
      Math.round(((new Date(curr.observedAt).getTime() - new Date(prev.observedAt).getTime()) / 3600000) * 100) / 100
    );
    deltas.push({
      from: prev.observedAt,
      to: curr.observedAt,
      intervalHours,
      likesDelta: curr.likes !== undefined && prev.likes !== undefined ? curr.likes - prev.likes : null,
      viewsDelta: curr.views !== undefined && prev.views !== undefined ? curr.views - prev.views : null,
      commentsDelta: curr.comments !== undefined && prev.comments !== undefined ? curr.comments - prev.comments : null,
    });
  }
  return {
    hasTrendData: true,
    deltas,
    samplingNotice:
      'Growth rates reflect observed intervals only. Exact trending start times cannot be established between unobserved sampling points.',
  };
}
