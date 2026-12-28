/**
 * RETRACE GitHub Public Connector Types
 */

import { TraceObject, EvidenceItem, TraceEvent } from '@/types';

export interface GitHubRepoInfo {
  owner: string;
  repo: string;
  canonicalUrl: string;
}

export interface GitHubRawRepoMetadata {
  id: number;
  name: string;
  full_name: string;
  private: boolean;
  html_url: string;
  description: string | null;
  default_branch: string;
  visibility?: string;
  stargazers_count?: number;
  forks_count?: number;
  watchers_count?: number;
  open_issues_count?: number;
  license?: {
    key: string;
    name: string;
    spdx_id: string;
  } | null;
  created_at?: string;
  updated_at?: string;
  pushed_at?: string;
}

export interface GitHubRawCommit {
  sha: string;
  html_url?: string;
  commit: {
    author: {
      name: string;
      email?: string;
      date: string;
    } | null;
    committer: {
      name: string;
      email?: string;
      date: string;
    } | null;
    message: string;
  };
  parents: {
    sha: string;
  }[];
}

export interface GitHubNormalizedCommit {
  sha: string;
  shortSha: string;
  authorName: string;
  authorDate: string;
  committerName: string;
  committerDate: string;
  message: string;
  parentShas: string[];
  canonicalUrl: string;
  observedAt: string;
}

export interface GitHubNormalizedRepo {
  owner: string;
  repo: string;
  fullName: string;
  description: string;
  canonicalUrl: string;
  defaultBranch: string;
  visibility: string;
  stars: number;
  forks: number;
  openIssues: number;
  licenseName: string;
  createdAt: string;
  updatedAt: string;
  observedAt: string;
  commits: GitHubNormalizedCommit[];
  hasMoreCommits: boolean;
}

export interface GitHubIngestOptions {
  maxCommits?: number; // Undefined with fetchAll=true retrieves all accessible commits via Link pagination
  fetchAll?: boolean;
  branch?: string;
  path?: string;
  resumeUrl?: string;
  rateLimitDelayMs?: number;
  signal?: AbortSignal;
  isPaused?: () => boolean;
  onBatch?: (info: {
    batchNumber: number;
    batchCommits: GitHubRawCommit[];
    totalCollected: number;
    nextPageUrl: string | null;
    hasMore: boolean;
  }) => void | Promise<void>;
}

export interface GitHubIngestResult {
  success: boolean;
  trace?: TraceObject;
  evidence?: EvidenceItem[];
  events?: TraceEvent[];
  normalizedRepo?: GitHubNormalizedRepo;
  error?: string;
  errorCode?: string;
  isPartialHistory?: boolean;
}
