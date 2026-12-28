/**
 * RETRACE GitHub Repository Explorer Helpers (Phase 7)
 *
 * Strict read-only public GitHub API utilities:
 * - Branches, tags, releases, contributors, public issues, public pull requests
 * - File revision history (by path & branch)
 * - Two-commit compare diff (added/removed lines, modified files, patches)
 *
 * Never clones repositories, never executes code, never accesses private repos.
 */

import { safeFetch } from '../core/connectorUtils';

const GH_HEADERS = {
  Accept: 'application/vnd.github.v3+json',
  'User-Agent': 'RETRACE-Local-Forensics-Engine/1.0',
};

export interface GitHubBranchInfo {
  name: string;
  commitSha: string;
  protected: boolean;
}

export interface GitHubTagInfo {
  name: string;
  commitSha: string;
}

export interface GitHubReleaseInfo {
  id: number;
  tagName: string;
  name: string;
  publishedAt: string | null;
  author: string;
  url: string;
  prerelease: boolean;
}

export interface GitHubContributorInfo {
  login: string;
  contributions: number;
  profileUrl: string;
}

export interface GitHubCompareFile {
  filename: string;
  status: string;
  additions: number;
  deletions: number;
  changes: number;
  patch?: string;
}

export interface GitHubCommitCompareResult {
  success: boolean;
  base: string;
  head: string;
  status?: string;
  aheadBy?: number;
  behindBy?: number;
  totalCommits?: number;
  files: GitHubCompareFile[];
  totalAdditions: number;
  totalDeletions: number;
  error?: string;
}

function repoBase(owner: string, repo: string): string {
  return `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
}

export async function fetchGitHubBranches(
  owner: string,
  repo: string,
  signal?: AbortSignal
): Promise<GitHubBranchInfo[]> {
  try {
    const res = await safeFetch(`${repoBase(owner, repo)}/branches?per_page=100`, 'src-github', {
      headers: GH_HEADERS,
      timeoutMs: 10000,
      signal,
    });
    if (!res.ok) return [];
    const data = await res.json<{ name: string; commit: { sha: string }; protected?: boolean }[]>();
    if (!Array.isArray(data)) return [];
    return data.map((b) => ({
      name: b.name,
      commitSha: b.commit?.sha || 'UNKNOWN',
      protected: Boolean(b.protected),
    }));
  } catch {
    return [];
  }
}

export async function fetchGitHubTags(
  owner: string,
  repo: string,
  signal?: AbortSignal
): Promise<GitHubTagInfo[]> {
  try {
    const res = await safeFetch(`${repoBase(owner, repo)}/tags?per_page=100`, 'src-github', {
      headers: GH_HEADERS,
      timeoutMs: 10000,
      signal,
    });
    if (!res.ok) return [];
    const data = await res.json<{ name: string; commit: { sha: string } }[]>();
    if (!Array.isArray(data)) return [];
    return data.map((t) => ({ name: t.name, commitSha: t.commit?.sha || 'UNKNOWN' }));
  } catch {
    return [];
  }
}

export async function fetchGitHubReleases(
  owner: string,
  repo: string,
  signal?: AbortSignal
): Promise<GitHubReleaseInfo[]> {
  try {
    const res = await safeFetch(`${repoBase(owner, repo)}/releases?per_page=100`, 'src-github', {
      headers: GH_HEADERS,
      timeoutMs: 10000,
      signal,
    });
    if (!res.ok) return [];
    const data = await res.json<
      {
        id: number;
        tag_name: string;
        name: string | null;
        published_at: string | null;
        author?: { login?: string } | null;
        html_url: string;
        prerelease: boolean;
      }[]
    >();
    if (!Array.isArray(data)) return [];
    return data.map((r) => ({
      id: r.id,
      tagName: r.tag_name,
      name: r.name || r.tag_name,
      publishedAt: r.published_at,
      author: r.author?.login || 'UNKNOWN',
      url: r.html_url,
      prerelease: Boolean(r.prerelease),
    }));
  } catch {
    return [];
  }
}

export async function fetchGitHubContributors(
  owner: string,
  repo: string,
  signal?: AbortSignal
): Promise<GitHubContributorInfo[]> {
  try {
    const res = await safeFetch(`${repoBase(owner, repo)}/contributors?per_page=100`, 'src-github', {
      headers: GH_HEADERS,
      timeoutMs: 10000,
      signal,
    });
    if (!res.ok) return [];
    const data = await res.json<{ login?: string; contributions: number; html_url?: string }[]>();
    if (!Array.isArray(data)) return [];
    return data.map((c) => ({
      login: c.login || 'UNKNOWN',
      contributions: c.contributions || 0,
      profileUrl: c.html_url || '',
    }));
  } catch {
    return [];
  }
}

export async function compareGitHubCommits(
  owner: string,
  repo: string,
  base: string,
  head: string,
  signal?: AbortSignal
): Promise<GitHubCommitCompareResult> {
  const cleanBase = base.trim();
  const cleanHead = head.trim();
  if (!cleanBase || !cleanHead) {
    return {
      success: false,
      base,
      head,
      files: [],
      totalAdditions: 0,
      totalDeletions: 0,
      error: 'Both base and head commit SHAs or branch names are required.',
    };
  }
  try {
    const url = `${repoBase(owner, repo)}/compare/${encodeURIComponent(cleanBase)}...${encodeURIComponent(cleanHead)}`;
    const res = await safeFetch(url, 'src-github', {
      headers: GH_HEADERS,
      timeoutMs: 15000,
      signal,
    });
    if (!res.ok) {
      return {
        success: false,
        base: cleanBase,
        head: cleanHead,
        files: [],
        totalAdditions: 0,
        totalDeletions: 0,
        error: `GitHub compare API returned HTTP ${res.status}.`,
      };
    }
    const data = await res.json<{
      status?: string;
      ahead_by?: number;
      behind_by?: number;
      total_commits?: number;
      files?: {
        filename: string;
        status: string;
        additions?: number;
        deletions?: number;
        changes?: number;
        patch?: string;
      }[];
    }>();
    const files: GitHubCompareFile[] = (data.files || []).map((f) => ({
      filename: f.filename,
      status: f.status,
      additions: f.additions || 0,
      deletions: f.deletions || 0,
      changes: f.changes || 0,
      patch: f.patch,
    }));
    return {
      success: true,
      base: cleanBase,
      head: cleanHead,
      status: data.status,
      aheadBy: data.ahead_by,
      behindBy: data.behind_by,
      totalCommits: data.total_commits,
      files,
      totalAdditions: files.reduce((s, f) => s + f.additions, 0),
      totalDeletions: files.reduce((s, f) => s + f.deletions, 0),
    };
  } catch (err) {
    return {
      success: false,
      base: cleanBase,
      head: cleanHead,
      files: [],
      totalAdditions: 0,
      totalDeletions: 0,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
