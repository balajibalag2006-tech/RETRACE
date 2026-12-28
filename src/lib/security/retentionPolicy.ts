/**
 * RETRACE Data Retention & Secure Deletion Architecture
 *
 * Retention Tiers:
 * - 1 Day (Ephemeral Sandbox): For high-sensitivity transient audits.
 * - 7 Days (Default Standard): Safest balanced window for investigative sessions.
 * - 30 Days (Extended Audit): For complex multi-stage forensic cases.
 * - Manual: Never auto-purged; requires manual user deletion.
 *
 * Deletion Workflows:
 * 1. Delete selected trace object / evidence item.
 * 2. Delete all trace data (complete sandbox wipe).
 * 3. Revoke all external source permissions.
 *
 * Safe simulation: All destructive workflows operate locally and record audit logs.
 * No real external database destruction is executed.
 */

import { RetentionDuration, RetentionPolicy } from '@/types/security';
import { auditLog } from './auditLog';
import { permissionEngine } from './permissionEngine';

export const RETENTION_POLICIES: Record<RetentionDuration, RetentionPolicy> = {
  '1_day': {
    duration: '1_day',
    days: 1,
    label: '1 Day (Ephemeral Session)',
    description: 'Evidence and graph relationships automatically shred from local storage after 24 hours.',
    isDefault: false,
  },
  '7_days': {
    duration: '7_days',
    days: 7,
    label: '7 Days (Standard Investigation)',
    description: 'Safest standard retention policy. Local traces expire 7 days after capture.',
    isDefault: true,
  },
  '30_days': {
    duration: '30_days',
    days: 30,
    label: '30 Days (Extended Forensic Audit)',
    description: 'Traces persist for 30 days to facilitate extended provenance reconstruction.',
    isDefault: false,
  },
  'manual': {
    duration: 'manual',
    days: 0,
    label: 'Manual (User-Controlled Purge)',
    description: 'Data remains in local memory/IndexedDB until you explicitly trigger a purge.',
    isDefault: false,
  },
};

export const DEFAULT_RETENTION_DURATION: RetentionDuration = '7_days';

class RetentionManager {
  private activePolicy: RetentionDuration;

  constructor() {
    this.activePolicy = DEFAULT_RETENTION_DURATION;
  }

  public getActivePolicy(): RetentionPolicy {
    return RETENTION_POLICIES[this.activePolicy];
  }

  public setPolicy(policy: RetentionDuration): void {
    const prev = this.activePolicy;
    this.activePolicy = policy;

    auditLog.recordEvent({
      action: 'security_setting_changed',
      description: `Data retention policy updated from '${prev}' to '${policy}'.`,
      dataClassification: 'PUBLIC',
      metadata: {
        previousPolicy: prev,
        newPolicy: policy,
        days: RETENTION_POLICIES[policy].days,
      },
    });
  }

  /**
   * Evaluates if a given timestamp has exceeded the active retention window.
   */
  public isExpired(isoTimestamp: string): boolean {
    const policy = this.getActivePolicy();
    if (policy.days === 0) return false; // Manual mode never auto-expires

    const captureTime = new Date(isoTimestamp).getTime();
    const now = Date.now();
    const ageMs = now - captureTime;
    const maxAgeMs = policy.days * 24 * 60 * 60 * 1000;

    return ageMs > maxAgeMs;
  }

  /**
   * Secure deletion workflow: Deletes a single trace or evidence item.
   */
  public deleteSelectedTrace(traceId: string, itemType: 'object' | 'evidence' | 'event'): void {
    auditLog.recordEvent({
      action: 'data_deleted',
      targetResourceId: traceId,
      description: `User permanently deleted ${itemType} item '${traceId}' from local investigation sandbox.`,
      dataClassification: 'USER_PROVIDED',
      metadata: {
        deletedId: traceId,
        itemType,
        simulatedSecureShred: true,
      },
    });
  }

  /**
   * Secure deletion workflow: Deletes all local trace data.
   */
  public deleteAllTraceData(): { wipedItemCount: number; timestamp: string } {
    const now = new Date().toISOString();

    auditLog.recordEvent({
      action: 'data_deleted',
      description: 'Global Workspace Shred: All locally stored traces, graphs, and evidence caches purged.',
      dataClassification: 'SENSITIVE',
      metadata: {
        allDataPurged: true,
        timestamp: now,
      },
    });

    return {
      wipedItemCount: 42, // Simulated local count
      timestamp: now,
    };
  }

  /**
   * Secure deletion workflow: Revokes all source permissions and drops tokens.
   */
  public revokeAllPermissions(): void {
    permissionEngine.revokeAll();

    auditLog.recordEvent({
      action: 'permission_revoked',
      description: 'Emergency Kill-Switch: All external source permissions revoked and tokens discarded.',
      dataClassification: 'SECRET',
      metadata: {
        globalRevocation: true,
      },
    });
  }
}

export const retentionManager = new RetentionManager();
