import mongoose, { Document, Schema, Types } from 'mongoose';

export interface IAttendanceSession extends Document {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  cpId: string;
  role: 'COORDINATOR' | 'TEACHER';
  sessionId: string;
  refreshTokenHash: string;
  userAgent?: string;
  lastSeen: Date;
  expiresAt: Date;
  createdAt: Date;
}

const AttendanceSessionSchema = new Schema<IAttendanceSession>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'AttendanceUser', required: true, index: true },
    cpId: { type: String, required: true, index: true },
    role: { type: String, enum: ['COORDINATOR', 'TEACHER'], required: true },
    sessionId: { type: String, required: true, unique: true },
    refreshTokenHash: { type: String, required: true },
    userAgent: { type: String },
    lastSeen: { type: Date, default: Date.now },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true, collection: 'attendance_sessions' }
);

AttendanceSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const AttendanceSession = mongoose.model<IAttendanceSession>('AttendanceSession', AttendanceSessionSchema);
