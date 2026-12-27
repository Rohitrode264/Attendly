import { AttendanceAuditLog } from '../models/AuditLog.model';

export async function logAudit(params: {
  actorCpId: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  metadata?: Record<string, unknown>;
  ipAddress?: string;
}): Promise<void> {
  try {
    await AttendanceAuditLog.create(params);
  } catch (err) {
    console.error('[AuditLog] Failed to write audit log:', err);
  }
}
