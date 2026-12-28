/**
 * RETRACE GitHub Data Normalizer
 *
 * Implements Section 8 & 9:
 * - Sanitizes untrusted strings from GitHub API payloads
 * - Normalizes missing fields strictly to 'UNKNOWN'
 * - Distinct commit author timestamp vs committer timestamp
 */

import {
  GitHubRawRepoMetadata,
  GitHubRawCommit,
  GitHubNormalizedRepo,
  GitHubNormalizedCommit,
} from './types';
import { sanitizeConnectorText } from '../core/connectorUtils';

export function normalizeGitHubCommit(raw: GitHubRawCommit, observedAt: string): GitHubNormalizedCommit {
  const sha = raw.sha ? raw.sha.trim() : 'UNKNOWN';
  const shortSha = sha !== 'UNKNOWN' ? sha.slice(0, 7) : 'UNKNOWN';

  const authorName = raw.commit?.author?.name ? sanitizeConnectorText(raw.commit.author.name) : 'UNKNOWN';
  const authorDate = raw.commit?.author?.date ? raw.commit.author.date.trim() : 'UNKNOWN';

  const committerName = raw.commit?.committer?.name ? sanitizeConnectorText(raw.commit.committer.name) : 'UNKNOWN';
  const committerDate = raw.commit?.committer?.date ? raw.commit.committer.date.trim() : 'UNKNOWN';

  const rawMessage = raw.commit?.message || 'UNKNOWN';
  const message = sanitizeConnectorText(rawMessage);

  const parentShas = Array.isArray(raw.parents)
    ? raw.parents.map((p) => p.sha).filter(Boolean)
    : [];

  const canonicalUrl = raw.html_url || (sha !== 'UNKNOWN' ? `https://github.com/commit/${sha}` : 'UNKNOWN');

  return {
    sha,
    shortSha,
    authorName: authorName || 'UNKNOWN',
    authorDate: authorDate || 'UNKNOWN',
    committerName: committerName || 'UNKNOWN',
    committerDate: committerDate || 'UNKNOWN',
    message: message || 'UNKNOWN',
    parentShas,
    canonicalUrl,
    observedAt,
  };
}

export function normalizeGitHubRepo(
  rawRepo: GitHubRawRepoMetadata,
  rawCommits: GitHubRawCommit[],
  hasMoreCommits: boolean,
  observedAt: string
): GitHubNormalizedRepo {
  const nameParts = (rawRepo.full_name || '').split('/');
  const owner = sanitizeConnectorText(nameParts[0] || rawRepo.name || 'UNKNOWN');
  const repo = sanitizeConnectorText(nameParts[1] || rawRepo.name || 'UNKNOWN');
  const fullName = `${owner}/${repo}`;

  const description = rawRepo.description ? sanitizeConnectorText(rawRepo.description) : 'UNKNOWN';
  const canonicalUrl = rawRepo.html_url || `https://github.com/${owner}/${repo}`;
  const defaultBranch = rawRepo.default_branch ? sanitizeConnectorText(rawRepo.default_branch) : 'main';
  const visibility = rawRepo.visibility ? sanitizeConnectorText(rawRepo.visibility) : 'public';

  const stars = typeof rawRepo.stargazers_count === 'number' ? rawRepo.stargazers_count : 0;
  const forks = typeof rawRepo.forks_count === 'number' ? rawRepo.forks_count : 0;
  const openIssues = typeof rawRepo.open_issues_count === 'number' ? rawRepo.open_issues_count : 0;
  const licenseName = rawRepo.license?.name ? sanitizeConnectorText(rawRepo.license.name) : 'UNKNOWN';

  const createdAt = rawRepo.created_at ? rawRepo.created_at.trim() : 'UNKNOWN';
  const updatedAt = rawRepo.updated_at ? rawRepo.updated_at.trim() : 'UNKNOWN';

  const commits = rawCommits.map((c) => normalizeGitHubCommit(c, observedAt));

  return {
    owner,
    repo,
    fullName,
    description,
    canonicalUrl,
    defaultBranch,
    visibility,
    stars,
    forks,
    openIssues,
    licenseName,
    createdAt,
    updatedAt,
    observedAt,
    commits,
    hasMoreCommits,
  };
}
