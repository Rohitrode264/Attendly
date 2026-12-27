import mongoose, { Document, Schema, Types } from 'mongoose';

/**
 * Tracks revocable read-only parent share links per student.
 * Lives in Attendly's own collection so Finance's 'students' collection stays strictly read-only.
 * Raw share tokens are NEVER persisted; tokens are derived via HMAC-SHA256 from (secret, studentId, version).
 */
export interface IParentAccess extends Document {
  _id: Types.ObjectId;
  studentId: Types.ObjectId;
  enabled: boolean;
  version: number;
  viewCount: number;
  lastViewedAt?: Date;
  failedAttempts: number;
  lockedUntil?: Date;
  updatedBy?: {
    userId?: Types.ObjectId;
    cpId: string;
    name: string;
  };
  createdAt: Date;
  updatedAt: Date;
}

const ParentAccessSchema = new Schema<IParentAccess>(
  {
    studentId: { type: Schema.Types.ObjectId, ref: 'Student', required: true, unique: true, index: true },
    enabled: { type: Boolean, default: true },
    version: { type: Number, default: 1, min: 1 },
    viewCount: { type: Number, default: 0, min: 0 },
    lastViewedAt: { type: Date },
    failedAttempts: { type: Number, default: 0, min: 0 },
    lockedUntil: { type: Date },
    updatedBy: {
      userId: { type: Schema.Types.ObjectId, ref: 'AttendanceUser' },
      cpId: { type: String },
      name: { type: String },
    },
  },
  { timestamps: true, collection: 'attendance_parent_access' }
);

export const ParentAccess = mongoose.model<IParentAccess>('ParentAccess', ParentAccessSchema);
