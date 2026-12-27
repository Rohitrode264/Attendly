import mongoose, { Document, Schema } from 'mongoose';

export interface IAttendanceAuditLog extends Document {
  actorCpId: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  metadata?: Record<string, unknown>;
  ipAddress?: string;
  createdAt: Date;
}

const AttendanceAuditLogSchema = new Schema<IAttendanceAuditLog>(
  {
    actorCpId: { type: String, required: true, index: true },
    actorRole: { type: String, required: true },
    action: { type: String, required: true, index: true },
    entityType: { type: String, required: true },
    entityId: { type: String, required: true },
    metadata: { type: Schema.Types.Mixed },
    ipAddress: { type: String },
  },
  { timestamps: true, collection: 'attendance_audit_logs' }
);

export const AttendanceAuditLog = mongoose.model<IAttendanceAuditLog>(
  'AttendanceAuditLog',
  AttendanceAuditLogSchema
);
