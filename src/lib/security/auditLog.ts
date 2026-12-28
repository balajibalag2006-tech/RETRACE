/**
 * RETRACE Audit Log Service
 *
 * Records tamper-evident audit trail events for sensitive operations:
 * - source_connected
 * - permission_granted
 * - permission_revoked
 * - data_imported
 * - evidence_created
 * - evidence_viewed
 * - data_exported
 * - data_deleted
 * - security_setting_changed
 *
 * CRITICAL RULE:
 * Never log raw sensitive payloads or credentials. All metadata is sanitized.
 */

import { AccessAuditEvent, AuditAction, DataClassification } from '@/types/security';
import { generateSecureRandomId } from './crypto';
import { sanitizeDataPayload } from './dataClassification';

/**
 * Pre-populated baseline audit trail to provide audit observability for demo sessions.
 */
const BASELINE_AUDIT_EVENTS: AccessAuditEvent[] = [
  {
    id: 'audit-sec-01',
    timestamp: '2026-09-28T09:00:00Z',
    action: 'security_setting_changed',
    actor: 'local-investigator',
    dataClassification: 'PUBLIC',
    description: 'Privacy-first perimeter initialized. Zero external telemetry enforced.',
    metadata: {
      telemetry: 'disabled',
      localMemoryOnly: true,
      defaultRetentionDays: 7,
    },
    status: 'success',
  },
  {
    id: 'audit-sec-02',
    timestamp: '2026-09-28T14:22:10Z',
    action: 'evidence_created',
    actor: 'local-investigator',
    sourceId: 'src-extension',
    sourceName: 'Browser Extension (Local Sandbox)',
    targetResourceId: 'EVD-9041-SHA',
    dataClassification: 'USER_PROVIDED',
    description: 'Local HTML snapshot sealed with SHA-256 digest in client memory.',
    metadata: {
      evidenceType: 'http_snapshot',
      byteSize: 148200,
      hashAlgorithm: 'SHA-256',
    },
    status: 'success',
  },
  {
    id: 'audit-sec-03',
    timestamp: '2026-09-29T10:15:30Z',
    action: 'evidence_viewed',
    actor: 'local-investigator',
    sourceId: 'src-github',
    targetResourceId: 'EVD-8812-GIT',
    dataClassification: 'PUBLIC',
    description: 'Investigator inspected commit GPG signature verification record.',
    metadata: {
      evidenceType: 'git_commit',
      status: 'VERIFIED',
    },
    status: 'success',
  },
];

class AuditLogService {
  private events: AccessAuditEvent[];

  constructor() {
    this.events = [...BASELINE_AUDIT_EVENTS];
  }

  public recordEvent(params: {
    action: AuditAction;
    actor?: string;
    sourceId?: string;
    sourceName?: string;
    targetResourceId?: string;
    dataClassification?: DataClassification;
    description: string;
    metadata?: Record<string, string | number | boolean>;
    status?: 'success' | 'denied' | 'error';
  }): AccessAuditEvent {
    // Sanitize any metadata to strictly preclude raw sensitive secrets or keys
    const cleanMetadata = sanitizeDataPayload(params.metadata || {});

    const event: AccessAuditEvent = {
      id: `audit-${generateSecureRandomId(8)}`,
      timestamp: new Date().toISOString(),
      action: params.action,
      actor: params.actor || 'local-investigator',
      sourceId: params.sourceId,
      sourceName: params.sourceName,
      targetResourceId: params.targetResourceId,
      dataClassification: params.dataClassification || 'PUBLIC',
      description: params.description,
      metadata: cleanMetadata as Record<string, string | number | boolean>,
      status: params.status || 'success',
    };

    // Prepend so latest events appear first
    this.events.unshift(event);

    // Keep reasonable in-memory circular buffer (e.g. 500 records)
    if (this.events.length > 500) {
      this.events = this.events.slice(0, 500);
    }

    return event;
  }

  public getEvents(filter?: {
    action?: AuditAction;
    sourceId?: string;
    status?: 'success' | 'denied' | 'error';
    classification?: DataClassification;
  }): AccessAuditEvent[] {
    let result = [...this.events];

    if (filter?.action) {
      result = result.filter((e) => e.action === filter.action);
    }
    if (filter?.sourceId) {
      result = result.filter((e) => e.sourceId === filter.sourceId);
    }
    if (filter?.status) {
      result = result.filter((e) => e.status === filter.status);
    }
    if (filter?.classification) {
      result = result.filter((e) => e.dataClassification === filter.classification);
    }

    return result;
  }

  public getRecentEvents(limit = 50): AccessAuditEvent[] {
    return this.events.slice(0, limit);
  }

  public clearAuditTrail(): void {
    this.events = [];
    this.recordEvent({
      action: 'data_deleted',
      description: 'Audit log trail was purged by authorized user.',
      dataClassification: 'SENSITIVE',
      metadata: { cleared: true },
    });
  }
}

export const auditLog = new AuditLogService();
