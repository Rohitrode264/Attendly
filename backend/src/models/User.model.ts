import mongoose, { Document, Schema, Types } from 'mongoose';

export type AttendanceUserRole = 'COORDINATOR' | 'TEACHER';

export interface IAttendanceUser extends Document {
  _id: Types.ObjectId;
  cpId: string;
  email: string;
  passwordHash: string;
  role: AttendanceUserRole;
  name: string;
  phone?: string;
  subject?: string;
  designation?: string;
  /**
   * Only COORDINATOR users with isReportRecipient === true receive
   * the absentee report email whenever attendance is submitted.
   */
  isReportRecipient: boolean;
  isActive: boolean;
  resetOtpHash?: string | null;
  resetOtpExpiresAt?: Date | null;
  resetOtpSentAt?: Date | null;
  resetOtpResendCount: number;
  createdAt: Date;
  updatedAt: Date;
}

const AttendanceUserSchema = new Schema<IAttendanceUser>(
  {
    cpId: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^\S+@\S+\.\S+$/, 'Invalid email format'],
    },
    passwordHash: {
      type: String,
      required: true,
      select: false,
    },
    role: {
      type: String,
      enum: ['COORDINATOR', 'TEACHER'] satisfies AttendanceUserRole[],
      required: true,
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    phone: {
      type: String,
      trim: true,
    },
    subject: {
      type: String,
      trim: true,
    },
    designation: {
      type: String,
      trim: true,
    },
    isReportRecipient: {
      type: Boolean,
      default: false,
      index: true,
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
    resetOtpHash: {
      type: String,
      select: false,
      default: null,
    },
    resetOtpExpiresAt: {
      type: Date,
      select: false,
      default: null,
    },
    resetOtpSentAt: {
      type: Date,
      select: false,
      default: null,
    },
    resetOtpResendCount: {
      type: Number,
      default: 0,
      select: false,
    },
  },
  {
    timestamps: true,
    collection: 'attendance_users',
    toJSON: {
      transform(_doc, ret: Record<string, unknown>) {
        ret.id = String(ret._id);
        delete ret._id;
        delete ret.__v;
        delete ret.passwordHash;
        delete ret.resetOtpHash;
        delete ret.resetOtpExpiresAt;
        delete ret.resetOtpSentAt;
        delete ret.resetOtpResendCount;
        return ret;
      },
    },
  }
);

AttendanceUserSchema.index({ role: 1, isActive: 1, isReportRecipient: 1 });

export const AttendanceUser = mongoose.model<IAttendanceUser>('AttendanceUser', AttendanceUserSchema);
