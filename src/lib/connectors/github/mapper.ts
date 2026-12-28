/**
 * RETRACE GitHub Data Mapper
 *
 * Implements Section 10, 11, 12:
 * - Maps normalized repository metadata to TraceObject
 * - Maps repository metadata and commits to EvidenceItems
 * - Maps commits to chronological TraceEvents
 */

import { TraceObject, EvidenceItem, TraceEvent } from '@/types';
import { GitHubNormalizedRepo } from './types';

export interface MappedGitHubTrace {
  traceObject: TraceObject;
  evidenceItems: EvidenceItem[];
  timelineEvents: TraceEvent[];
}

export function mapGitHubRepoToTrace(
  repo: GitHubNormalizedRepo,
  observedAt: string
): MappedGitHubTrace {
  const traceId = `trace-gh-${repo.owner.toLowerCase()}-${repo.repo.toLowerCase()}`;

  // 1. Core TraceObject
  const traceObject: TraceObject = {
    id: traceId,
    name: repo.fullName,
    objectType: 'GITHUB_REPOSITORY',
    sourceId: 'GITHUB_PUBLIC',
    originSourceId: 'GITHUB_PUBLIC',
    canonicalUrl: repo.canonicalUrl,
    firstObservedAt: observedAt,
    lastObservedAt: observedAt,
    capturedAt: observedAt,
    createdAt: repo.createdAt,
    verificationStatus: 'observed',
    epistemicState: 'OBSERVED',
    integrityHash: `sha256-gh-${repo.owner}-${repo.repo}`,
    metadata: {
      owner: repo.owner,
      repo: repo.repo,
      defaultBranch: repo.defaultBranch,
      visibility: repo.visibility,
      stars: repo.stars,
      forks: repo.forks,
      openIssues: repo.openIssues,
      license: repo.licenseName,
      createdAt: repo.createdAt,
      updatedAt: repo.updatedAt,
      commitCount: repo.commits.length,
      isPartialHistory: repo.hasMoreCommits,
    },
    eventCount: repo.commits.length,
    evidenceCount: repo.commits.length + 1, // 1 repo metadata + N commits
    isDemo: false,
  };

  const evidenceItems: EvidenceItem[] = [];
  const timelineEvents: TraceEvent[] = [];

  // 2. Primary Repository Metadata Evidence
  const metaEvidenceId = `ev-gh-meta-${repo.owner}-${repo.repo}`;
  const metaEvidence: EvidenceItem = {
    id: metaEvidenceId,
    traceObjectId: traceId,
    sourceId: 'GITHUB_PUBLIC',
    sourceName: 'GitHub Public API',
    capturedAt: observedAt,
    eventTime: repo.createdAt !== 'UNKNOWN' ? repo.createdAt : null,
    evidenceType: 'GITHUB_REPOSITORY_METADATA',
    verificationStatus: 'observed',
    epistemicState: 'OBSERVED',
    hash: `sha256-meta-${repo.owner}-${repo.repo}`,
    hashAlgorithm: 'SHA-256',
    rawPayloadSummary: `Public repository metadata for ${repo.fullName} (${repo.stars} stars, ${repo.forks} forks, ${repo.licenseName} license).`,
    provenanceChain: [
      'GitHub Public REST API (https://api.github.com)',
      'RETRACE Local Security Perimeter',
    ],
    uri: repo.canonicalUrl,
    isDemo: false,
  };
  evidenceItems.push(metaEvidence);

  // 3. Commit Evidence & Timeline Events
  for (const commit of repo.commits) {
    const commitEvId = `ev-gh-commit-${commit.sha.slice(0, 12)}`;
    const commitEvidence: EvidenceItem = {
      id: commitEvId,
      traceObjectId: traceId,
      sourceId: 'GITHUB_PUBLIC',
      sourceName: 'GitHub Public API',
      capturedAt: observedAt,
      eventTime: commit.authorDate !== 'UNKNOWN' ? commit.authorDate : null,
      evidenceType: 'GITHUB_COMMIT',
      externalRevisionId: commit.sha,
      author: commit.authorName,
      comment: commit.message,
      verificationStatus: 'observed',
      epistemicState: 'OBSERVED',
      hash: commit.sha,
      sha256: commit.sha,
      hashAlgorithm: 'SHA-256',
      rawPayloadSummary: `Git commit ${commit.shortSha} by '${commit.authorName}': ${commit.message.slice(0, 100)}`,
      provenanceChain: [
        `GitHub Public Commit Object (${commit.sha})`,
        'RETRACE Local Vault',
      ],
      uri: commit.canonicalUrl,
      isDemo: false,
    };
    evidenceItems.push(commitEvidence);

    // Timeline event for each commit
    const eventId = `evt-gh-commit-${commit.sha.slice(0, 12)}`;
    const commitEvent: TraceEvent = {
      id: eventId,
      objectId: traceId,
      lifecycle: 'committed',
      title: 'COMMIT',
      description: commit.message,
      revisionId: commit.sha,
      author: commit.authorName,
      actorOrOrigin: commit.authorName,
      timestamp: commit.authorDate !== 'UNKNOWN' ? commit.authorDate : observedAt,
      historicalTimestamp: commit.authorDate !== 'UNKNOWN' ? commit.authorDate : undefined,
      observedAt,
      sourceId: 'GITHUB_PUBLIC',
      sourceName: 'GitHub Public API',
      verificationStatus: 'observed',
      epistemicState: 'OBSERVED',
      evidenceIds: [commitEvId],
      isDemo: false,
    };
    timelineEvents.push(commitEvent);
  }

  // Sort timeline events chronologically (oldest first)
  timelineEvents.sort((a, b) => {
    const timeA = new Date(a.historicalTimestamp || a.timestamp).getTime();
    const timeB = new Date(b.historicalTimestamp || b.timestamp).getTime();
    return timeA - timeB;
  });

  return {
    traceObject,
    evidenceItems,
    timelineEvents,
  };
}
