/**
 * RETRACE GitHub Public Connector
 *
 * Implements Section 6–13:
 * - Public GitHub repository metadata & commits
 * - Strict read-only public access (no personal tokens, no private repositories)
 * - TraceConnector contract implementation
 * - Automatic registration in connectorRegistry
 */

import {
  TraceConnector,
  ValidationResult,
  PermissionRequest,
  ConnectorResult,
  ConnectorTraceOptions,
} from '../core/connectorTypes';
import { connectorRegistry } from '../core/connectorRegistry';
import { assertConnectorPermissions } from '../core/connectorPermissions';
import { CONNECTOR_SCOPES } from '@/lib/security/permissionEngine';
import { auditLog } from '@/lib/security/auditLog';
import { traceStore } from '@/lib/storage/traceStore';
import { validateGitHubUrl } from './validator';
import { fetchGitHubRepoData } from './client';
import { normalizeGitHubRepo } from './normalizer';
import { mapGitHubRepoToTrace } from './mapper';
import { GitHubIngestResult } from './types';

export class GitHubConnector implements TraceConnector<string> {
  public readonly id = 'github_public';
  public readonly name = 'GitHub Public Repository';
  public readonly description =
    'Inspects public GitHub repositories, cryptographic commit trees, and published release manifests via public API.';
  public readonly sourceType = 'GITHUB_PUBLIC' as const;
  public readonly accessModel = 'PUBLIC' as const;
  public readonly capabilities = [
    'READ_METADATA',
    'READ_COMMITS',
    'READ_HISTORY',
    'READ_PUBLIC_CONTENT',
  ] as const;

  public readonly requiredScopes = CONNECTOR_SCOPES['src-github'] || [];

  public readonly limitations = [
    'Accesses strictly public repositories; private repositories and organizations are refused.',
    'No user authentication or Personal Access Tokens are accepted or stored in this step.',
    'Commit history is bounded to a maximum of 100 commits.',
    'Does not clone or execute repository source code.',
  ];

  public canHandle(input: unknown): boolean {
    if (typeof input !== 'string') return false;
    const clean = input.trim().toLowerCase();
    return clean.includes('github.com');
  }

  public validate(input: unknown): ValidationResult<string> {
    if (typeof input !== 'string') {
      return { valid: false, reason: 'Input must be a GitHub repository URL string.' };
    }
    const val = validateGitHubUrl(input);
    if (!val.valid || !val.info) {
      return {
        valid: false,
        reason: val.reason || 'Invalid GitHub repository URL.',
        blockedType: val.blockedType,
      };
    }
    return {
      valid: true,
      normalizedInput: val.info.canonicalUrl,
    };
  }

  public requestPermission(): PermissionRequest {
    return {
      sourceId: 'src-github',
      sourceName: 'GitHub Repositories',
      accessModel: 'PUBLIC',
      requiredScopes: this.requiredScopes.filter((s) => s.required),
      optionalScopes: this.requiredScopes.filter((s) => !s.required),
      userConsentPrompt:
        'RETRACE will access public repository metadata and commit history from the GitHub URL you provide. No private repositories, tokens, or personal account data will be accessed.',
      whatWillBeAccessed: [
        'Public repository name, stars, forks, default branch, and license',
        'Public commit SHAs, author pseudonyms, and commit timestamps (up to 100)',
        'Public commit messages and parent tree hashes',
      ],
      whatWillNotBeAccessed: [
        'Private repositories or organization memberships',
        'Personal Access Tokens, SSH keys, or passwords',
        'Private pull requests, issues, or user notifications',
      ],
    };
  }

  public async trace(
    url: string,
    options?: ConnectorTraceOptions
  ): Promise<ConnectorResult> {
    const start = new Date().toISOString();

    // 1. Validate Input
    const val = validateGitHubUrl(url);
    if (!val.valid || !val.info) {
      return {
        success: false,
        state: 'INVALID_INPUT',
        error: val.reason || 'Invalid GitHub repository URL.',
        errorCode: 'INVALID_INPUT',
        timestamp: start,
      };
    }

    const info = val.info;

    // 2. Explicit Permission Verification
    try {
      assertConnectorPermissions('src-github', this.requiredScopes.filter((s) => s.required));
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : 'Explicit permission required for GitHub connector.';

      auditLog.recordEvent({
        action: 'connector_permission_denied',
        sourceId: 'src-github',
        sourceName: 'GitHub Repositories',
        targetResourceId: info.canonicalUrl,
        dataClassification: 'PUBLIC',
        description: 'GitHub trace attempt blocked due to missing explicit user authorization.',
        status: 'denied',
        metadata: {
          reason: 'PERMISSION_DENIED',
          targetUrl: info.canonicalUrl,
        },
      });

      return {
        success: false,
        state: 'ACCESS_DENIED',
        error: errorMsg,
        errorCode: 'PERMISSION_DENIED',
        timestamp: start,
      };
    }

    // 3. Audit Trace Started
    auditLog.recordEvent({
      action: 'connector_trace_started',
      sourceId: 'src-github',
      sourceName: 'GitHub Repositories',
      targetResourceId: info.canonicalUrl,
      dataClassification: 'PUBLIC',
      description: `Initiated public GitHub trace for repository '${info.owner}/${info.repo}'.`,
      metadata: {
        owner: info.owner,
        repo: info.repo,
        canonicalUrl: info.canonicalUrl,
      },
      status: 'success',
    });

    // 4. Fetch Public Data from GitHub API
    const fetchRes = await fetchGitHubRepoData(info, {
      maxCommits: options?.maxItems || 100,
      signal: options?.signal,
    });

    if (!fetchRes.success || !fetchRes.rawRepo) {
      auditLog.recordEvent({
        action: 'connector_trace_failed',
        sourceId: 'src-github',
        sourceName: 'GitHub Repositories',
        targetResourceId: info.canonicalUrl,
        dataClassification: 'PUBLIC',
        description: `GitHub trace fetch failed for '${info.owner}/${info.repo}': ${fetchRes.error}`,
        metadata: {
          errorCode: fetchRes.errorCode || 'FAILED',
          errorDetails: fetchRes.error || '',
        },
        status: 'error',
      });

      return {
        success: false,
        state: fetchRes.errorCode === 'RATE_LIMITED' ? 'RATE_LIMITED' : 'FAILED',
        error: fetchRes.error || 'Failed to fetch public repository data from GitHub.',
        errorCode: fetchRes.errorCode || 'NETWORK_ERROR',
        timestamp: start,
      };
    }

    // 5. Normalize Raw API Response
    const observedAt = new Date().toISOString();
    const normalizedRepo = normalizeGitHubRepo(
      fetchRes.rawRepo,
      fetchRes.rawCommits || [],
      Boolean(fetchRes.hasMore),
      observedAt
    );

    // 6. Map to RETRACE Core Primitives
    const mapped = mapGitHubRepoToTrace(normalizedRepo, observedAt);

    // 7. Persist to Vault
    await traceStore.saveWikipediaTraceBundle({
      trace: mapped.traceObject,
      evidence: mapped.evidenceItems,
      events: mapped.timelineEvents,
    });

    // 8. Audit Completed
    auditLog.recordEvent({
      action: 'connector_evidence_ingested',
      sourceId: 'src-github',
      sourceName: 'GitHub Repositories',
      targetResourceId: mapped.traceObject.id,
      dataClassification: 'PUBLIC',
      description: `Ingested ${mapped.evidenceItems.length} evidence records and ${mapped.timelineEvents.length} commit events for '${normalizedRepo.fullName}'.`,
      metadata: {
        fullName: normalizedRepo.fullName,
        stars: normalizedRepo.stars,
        commitsIngested: normalizedRepo.commits.length,
        isPartialHistory: normalizedRepo.hasMoreCommits,
      },
      status: 'success',
    });

    auditLog.recordEvent({
      action: 'connector_trace_completed',
      sourceId: 'src-github',
      sourceName: 'GitHub Repositories',
      targetResourceId: mapped.traceObject.id,
      dataClassification: 'PUBLIC',
      description: `Successfully completed GitHub trace for repository '${normalizedRepo.fullName}'.`,
      metadata: {
        traceId: mapped.traceObject.id,
        commitCount: normalizedRepo.commits.length,
        isPartialHistory: normalizedRepo.hasMoreCommits,
      },
      status: 'success',
    });

    return {
      success: true,
      state: 'READY',
      data: {
        traceObject: mapped.traceObject,
        evidenceItems: mapped.evidenceItems,
        timelineEvents: mapped.timelineEvents,
        sourceMetadata: mapped.traceObject.metadata,
        isPartialHistory: normalizedRepo.hasMoreCommits,
      },
      isPartialHistory: normalizedRepo.hasMoreCommits,
      timestamp: start,
    };
  }
}

export const gitHubConnector = new GitHubConnector();

// Self-register in Connector Registry
try {
  if (!connectorRegistry.getConnector(gitHubConnector.id)) {
    connectorRegistry.registerConnector(gitHubConnector);
  }
} catch {
  // Defensive guard in testing/HMR environments
}

/**
 * Convenience entry point for direct programmatic ingestion.
 */
export async function ingestGitHubRepo(
  url: string,
  options?: ConnectorTraceOptions
): Promise<GitHubIngestResult> {
  const res = await gitHubConnector.trace(url, options);
  if (!res.success || !res.data) {
    return {
      success: false,
      error: res.error,
      errorCode: res.errorCode,
    };
  }
  return {
    success: true,
    trace: res.data.traceObject,
    evidence: res.data.evidenceItems,
    events: res.data.timelineEvents,
    isPartialHistory: res.isPartialHistory,
  };
}
