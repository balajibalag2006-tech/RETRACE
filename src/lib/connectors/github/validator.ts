/**
 * RETRACE GitHub Public URL Validator
 *
 * Implements Section 7:
 * - Accepts only legitimate github.com repository URLs
 * - Rejects SSRF, loopback, RFC1918, javascript:, data:, file:, etc.
 * - Parses and canonicalizes { owner, repo, canonicalUrl }
 */

import { GitHubRepoInfo } from './types';
import { validateTargetUrl } from '@/lib/security/urlValidator';

export interface GitHubUrlValidationResult {
  valid: boolean;
  reason?: string;
  blockedType?: 'ssrf' | 'protocol' | 'host' | 'malformed' | 'unsupported';
  info?: GitHubRepoInfo;
}

export function validateGitHubUrl(rawUrl: string): GitHubUrlValidationResult {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return {
      valid: false,
      reason: 'Missing or invalid URL parameter.',
      blockedType: 'malformed',
    };
  }

  const trimmed = rawUrl.trim();

  // 1. Check protocol scheme
  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('javascript:') ||
    lower.startsWith('data:') ||
    lower.startsWith('file:') ||
    lower.startsWith('blob:')
  ) {
    return {
      valid: false,
      reason: 'Rejected unsafe URL scheme. HTTPS required.',
      blockedType: 'protocol',
    };
  }

  // 2. Validate URL parsing
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(trimmed);
  } catch {
    return {
      valid: false,
      reason: 'Malformed URL: Failed to parse standard URL structure.',
      blockedType: 'malformed',
    };
  }

  // Enforce HTTPS
  if (parsedUrl.protocol !== 'https:') {
    return {
      valid: false,
      reason: 'Insecure protocol: RETRACE requires HTTPS for external connectors.',
      blockedType: 'protocol',
    };
  }

  // 3. SSRF and Network Boundary Filter
  const boundaryCheck = validateTargetUrl(trimmed);
  if (!boundaryCheck.valid) {
    return {
      valid: false,
      reason: `SSRF boundary protection blocked target: ${boundaryCheck.reason}`,
      blockedType: 'ssrf',
    };
  }

  // 4. Host validation: Strictly github.com
  const hostname = parsedUrl.hostname.toLowerCase();
  if (hostname !== 'github.com') {
    return {
      valid: false,
      reason: `Target host '${hostname}' is not allowed. Connector strictly limits traffic to github.com.`,
      blockedType: 'host',
    };
  }

  // 5. Parse repository path: /:owner/:repo
  // Pathname: "/microsoft/vscode" or "/microsoft/vscode.git" or "/microsoft/vscode/"
  const segments = parsedUrl.pathname
    .split('/')
    .map((s) => s.trim())
    .filter(Boolean);

  if (segments.length < 2) {
    return {
      valid: false,
      reason: 'Invalid GitHub repository URL. Must be in the format https://github.com/:owner/:repo',
      blockedType: 'unsupported',
    };
  }

  const owner = segments[0];
  let repo = segments[1];

  // Strip .git suffix if present
  if (repo.endsWith('.git')) {
    repo = repo.slice(0, -4);
  }

  // Validate owner and repo names conform to GitHub naming rules (alphanumeric, hyphen, underscore, dot)
  const validNameRegex = /^[a-zA-Z0-9_.-]+$/;
  if (!validNameRegex.test(owner) || !validNameRegex.test(repo)) {
    return {
      valid: false,
      reason: 'GitHub repository or owner name contains invalid characters.',
      blockedType: 'malformed',
    };
  }

  // Disallowed non-repo paths
  const reservedPaths = new Set([
    'features',
    'pricing',
    'security',
    'login',
    'join',
    'explore',
    'topics',
    'trending',
    'collections',
    'events',
    'settings',
    'organizations',
    'about',
    'contact',
    'marketplace',
  ]);

  if (reservedPaths.has(owner.toLowerCase())) {
    return {
      valid: false,
      reason: `The path '/${owner}' is a reserved GitHub system route, not a repository.`,
      blockedType: 'unsupported',
    };
  }

  const canonicalUrl = `https://github.com/${owner}/${repo}`;

  return {
    valid: true,
    info: {
      owner,
      repo,
      canonicalUrl,
    },
  };
}
