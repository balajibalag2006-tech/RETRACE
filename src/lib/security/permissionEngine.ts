/**
 * RETRACE Permission & Authorization Engine
 *
 * Core Principles:
 * 1. Explicit consent only.
 * 2. No permission = No access.
 * 3. Read-only access by default.
 * 4. Least-privilege permissions.
 * 5. Every connector starts as NOT_CONNECTED.
 * 6. Revocation terminates access instantly.
 */

import {
  AccessMode,
  ConsentRecord,
  PermissionScope,
  SourceAuthorization,
} from '@/types/security';
import { generateSecureRandomId } from './crypto';

export class PermissionDeniedError extends Error {
  public readonly sourceId: string;
  public readonly requiredScope?: string;

  constructor(sourceId: string, requiredScope?: string, details?: string) {
    const message = requiredScope
      ? `[PERMISSION_DENIED] Access to source '${sourceId}' denied. Missing required scope '${requiredScope}'. ${details || ''}`
      : `[PERMISSION_DENIED] Source '${sourceId}' is not connected or permission was revoked.`;
    super(message);
    this.name = 'PermissionDeniedError';
    this.sourceId = sourceId;
    this.requiredScope = requiredScope;
  }
}

/**
 * Registry of all known connector definitions.
 * All default strictly to NOT_CONNECTED.
 */
export const INITIAL_CONNECTOR_AUTHORIZATIONS: Record<string, SourceAuthorization> = {
  'src-wikipedia': {
    source: 'src-wikipedia',
    sourceName: 'Wikipedia Revisions',
    access_mode: 'read_only',
    scopes: [],
    granted_at: null,
    revoked_at: null,
    status: 'NOT_CONNECTED',
    last_accessed_at: null,
    activeConsentRecordId: null,
  },
  'src-github': {
    source: 'src-github',
    sourceName: 'GitHub Repositories',
    access_mode: 'authorized_scope',
    scopes: [],
    granted_at: null,
    revoked_at: null,
    status: 'NOT_CONNECTED',
    last_accessed_at: null,
    activeConsentRecordId: null,
  },
  'src-gdrive': {
    source: 'src-gdrive',
    sourceName: 'Google Drive Files',
    access_mode: 'authorized_scope',
    scopes: [],
    granted_at: null,
    revoked_at: null,
    status: 'NOT_CONNECTED',
    last_accessed_at: null,
    activeConsentRecordId: null,
  },
  'src-extension': {
    source: 'src-extension',
    sourceName: 'Browser Capture Extension',
    access_mode: 'snapshot_only',
    scopes: [],
    granted_at: null,
    revoked_at: null,
    status: 'NOT_CONNECTED',
    last_accessed_at: null,
    activeConsentRecordId: null,
  },
  'src-public-web': {
    source: 'src-public-web',
    sourceName: 'Public Web Observer',
    access_mode: 'read_only',
    scopes: [],
    granted_at: null,
    revoked_at: null,
    status: 'NOT_CONNECTED',
    last_accessed_at: null,
    activeConsentRecordId: null,
  },
  'src-instagram': {
    source: 'src-instagram',
    sourceName: 'Instagram Post Observer',
    access_mode: 'read_only',
    scopes: [],
    granted_at: null,
    revoked_at: null,
    status: 'NOT_CONNECTED',
    last_accessed_at: null,
    activeConsentRecordId: null,
  },
};

/**
 * Granular scope catalog with unambiguous, concrete boundaries.
 * No vague permission text.
 */
export const CONNECTOR_SCOPES: Record<string, PermissionScope[]> = {
  'src-wikipedia': [
    {
      id: 'wiki:read_metadata',
      name: 'Read Public Page Metadata',
      description: 'Fetch public page title, page ID, namespace, and canonical URL.',
      category: 'metadata',
      whatWillBeAccessed: 'Public page identifier and canonical URL for the requested Wikipedia article.',
      whyNeeded: 'Required to bind the target digital object to its canonical source.',
      whatWillNotBeAccessed: 'User login cookies, private watchlists, or user account information.',
      required: true,
      granted: false,
      dataClassification: 'PUBLIC',
    },
    {
      id: 'wiki:read_revisions',
      name: 'Read Public Revisions',
      description: 'Fetch publicly recorded revision IDs, timestamps, and editor pseudonyms.',
      category: 'metadata',
      whatWillBeAccessed: 'Public revision history metadata for explicitly requested article titles.',
      whyNeeded: 'Required to build chronological revision timeline and provenance graphs.',
      whatWillNotBeAccessed: 'User login cookies, private watchlists, Wikipedia account settings, or unedited drafts.',
      required: true,
      granted: false,
      dataClassification: 'PUBLIC',
    },
    {
      id: 'wiki:compute_diff',
      name: 'Compute Text Diffs',
      description: 'Stream revision byte differences to compute local delta hashes.',
      category: 'diff',
      whatWillBeAccessed: 'Wikitext line additions and deletions between consecutive public revisions.',
      whyNeeded: 'Needed to highlight evidentiary changes across document versions.',
      whatWillNotBeAccessed: 'Any personal data outside the public edit summary.',
      required: false,
      granted: false,
      dataClassification: 'PUBLIC',
    },
  ],
  'src-github': [
    {
      id: 'gh:read_commits',
      name: 'Read Repository Commits',
      description: 'Extract commit hashes, parent trees, commit messages, and GPG author signatures.',
      category: 'signatures',
      whatWillBeAccessed: 'Git commit metadata and cryptographically signed commit tags for selected repositories.',
      whyNeeded: 'Verifies authorship integrity and tamper-evidence of codebase milestones.',
      whatWillNotBeAccessed: 'Organization private repositories, issue trackers, private PR discussions, or personal access tokens.',
      required: true,
      granted: false,
      dataClassification: 'USER_AUTHORIZED',
    },
    {
      id: 'gh:release_checksums',
      name: 'Release Asset Checksums',
      description: 'Read published release checksums (SHA-256) and artifact manifests.',
      category: 'metadata',
      whatWillBeAccessed: 'Publicly posted release tags and downloadable checksum files.',
      whyNeeded: 'Correlates binary builds with source tree commit snapshots.',
      whatWillNotBeAccessed: 'GitHub Secrets, billing settings, SSH private keys, or workflow runner logs.',
      required: false,
      granted: false,
      dataClassification: 'PUBLIC',
    },
  ],
  'src-gdrive': [
    {
      id: 'gd:read_selected_files',
      name: 'Read User-Selected Documents',
      description: 'Read metadata and byte content of files explicitly chosen via picker.',
      category: 'content',
      whatWillBeAccessed: 'Content and version history of individual files manually picked by the user.',
      whyNeeded: 'Establishes cryptographic integrity hash of chosen evidence documents.',
      whatWillNotBeAccessed: 'Entire Google Drive folder listings, personal emails, calendars, photos, or unselected files.',
      required: true,
      granted: false,
      dataClassification: 'USER_AUTHORIZED',
    },
  ],
  'src-extension': [
    {
      id: 'ext:manual_snapshot',
      name: 'On-Demand DOM Snapshot',
      description: 'Capture active browser tab content only when user clicks the capture button.',
      category: 'content',
      whatWillBeAccessed: 'Sanitized DOM text and response TLS cert of the active browser tab at the moment of click.',
      whyNeeded: 'Provides verifiable snapshot of web evidence for offline analysis.',
      whatWillNotBeAccessed: 'Browsing history, background tabs, password input fields, saved autofill data, or keystrokes.',
      required: true,
      granted: false,
      dataClassification: 'USER_PROVIDED',
    },
  ],
  'src-public-web': [
    {
      id: 'web:inspect_headers',
      name: 'Inspect Public HTTP Headers & TLS',
      description: 'Query public HTTP headers (ETag, Last-Modified) and X.509 TLS certificate chains.',
      category: 'network',
      whatWillBeAccessed: 'Public edge server response headers and TLS certificate chain for user-provided URLs.',
      whyNeeded: 'Extracts cryptographic certificates and cache timestamps to verify endpoint provenance.',
      whatWillNotBeAccessed: 'Authenticated session cookies, private intranets, localhost, or unrequested websites.',
      required: true,
      granted: false,
      dataClassification: 'PUBLIC',
    },
  ],
  'src-instagram': [
    {
      id: 'instagram:url_only_observe',
      name: 'Local URL-Only Observation',
      description: 'Validate, normalize, strip tracking parameters, and bookmark an Instagram URL locally.',
      category: 'metadata',
      whatWillBeAccessed: 'Only the URL text you explicitly paste (no network request made).',
      whyNeeded: 'Creates a local trace bookmark and records capture timestamp without API credentials.',
      whatWillNotBeAccessed: 'Private accounts, passwords, session cookies, DMs, or unconsented post content.',
      required: true,
      granted: false,
      dataClassification: 'USER_PROVIDED',
    },
    {
      id: 'instagram:read_oembed',
      name: 'Read Official Meta oEmbed Metadata',
      description: 'Query server-side Meta Graph API v22.0 instagram_oembed if META_APP_ACCESS_TOKEN is configured.',
      category: 'network',
      whatWillBeAccessed: 'Public oEmbed response fields only (embed availability and optional caption title).',
      whyNeeded: 'Retrieves legitimately authorized public post metadata without scraping.',
      whatWillNotBeAccessed: 'Session cookies, passwords, private posts, followers, or unauthorized engagement scraping.',
      required: false,
      granted: false,
      dataClassification: 'PUBLIC',
    },
  ],
};

/**
 * In-memory local permission store singleton for session lifecycle.
 */
class PermissionStore {
  private authorizations: Map<string, SourceAuthorization>;
  private consentRecords: Map<string, ConsentRecord>;

  constructor() {
    this.authorizations = new Map();
    this.consentRecords = new Map();
    this.resetToDefaults();
  }

  public resetToDefaults(): void {
    this.authorizations.clear();
    for (const [key, value] of Object.entries(INITIAL_CONNECTOR_AUTHORIZATIONS)) {
      this.authorizations.set(key, { ...value });
    }
    this.consentRecords.clear();
  }

  public getAuthorization(sourceId: string): SourceAuthorization {
    const existing = this.authorizations.get(sourceId);
    if (existing) {
      return { ...existing };
    }
    // Default for any unknown source is always strictly NOT_CONNECTED
    return {
      source: sourceId,
      sourceName: sourceId,
      access_mode: 'none',
      scopes: [],
      granted_at: null,
      revoked_at: null,
      status: 'NOT_CONNECTED',
      last_accessed_at: null,
      activeConsentRecordId: null,
    };
  }

  public getAllAuthorizations(): SourceAuthorization[] {
    return Array.from(this.authorizations.values());
  }

  /**
   * Evaluates if access should be granted under least-privilege rules.
   * Throws PermissionDeniedError if denied.
   */
  public verifyAccess(sourceId: string, requiredScope?: string): void {
    const auth = this.getAuthorization(sourceId);

    // Rule 2: No permission = No access
    if (auth.status !== 'CONNECTED') {
      throw new PermissionDeniedError(
        sourceId,
        requiredScope,
        `Current connection status is '${auth.status}'. Explicit connection required.`
      );
    }

    if (requiredScope && !auth.scopes.includes(requiredScope)) {
      throw new PermissionDeniedError(
        sourceId,
        requiredScope,
        `Scope '${requiredScope}' has not been granted by user.`
      );
    }

    // Update last_accessed_at
    auth.last_accessed_at = new Date().toISOString();
    this.authorizations.set(sourceId, auth);
  }

  /**
   * Grants explicit authorization based on a confirmed consent record.
   */
  public grantAuthorization(
    sourceId: string,
    grantedScopes: string[],
    purpose: string,
    accessMode: AccessMode = 'read_only'
  ): ConsentRecord {
    const consentId = `consent-${generateSecureRandomId(8)}`;
    const now = new Date().toISOString();

    const consentRecord: ConsentRecord = {
      id: consentId,
      sourceId,
      scopeIds: grantedScopes,
      purpose,
      grantedAt: now,
      expiresAt: null, // Scoped to local session
      revokedAt: null,
      consentVersion: '1.0.0-security-first',
      clientFingerprint: 'local-investigator-sandbox',
      isExplicitConsent: true,
    };

    this.consentRecords.set(consentId, consentRecord);

    const auth = this.getAuthorization(sourceId);
    auth.status = 'CONNECTED';
    auth.access_mode = accessMode;
    auth.scopes = [...grantedScopes];
    auth.granted_at = now;
    auth.revoked_at = null;
    auth.activeConsentRecordId = consentId;
    this.authorizations.set(sourceId, auth);

    return consentRecord;
  }

  /**
   * Revokes access to a source immediately.
   */
  public revokeAuthorization(sourceId: string): void {
    const auth = this.getAuthorization(sourceId);
    const now = new Date().toISOString();

    auth.status = 'REVOKED';
    auth.revoked_at = now;
    auth.scopes = [];

    if (auth.activeConsentRecordId) {
      const record = this.consentRecords.get(auth.activeConsentRecordId);
      if (record) {
        record.revokedAt = now;
      }
      auth.activeConsentRecordId = null;
    }

    this.authorizations.set(sourceId, auth);
  }

  /**
   * Revokes ALL external source connections (global emergency kill-switch).
   */
  public revokeAll(): void {
    for (const sourceId of this.authorizations.keys()) {
      this.revokeAuthorization(sourceId);
    }
  }
}

export const permissionEngine = new PermissionStore();
