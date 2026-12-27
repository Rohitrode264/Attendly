import mongoose, { Document, Schema, Types } from 'mongoose';

export type ClassReasonKind =
  | 'CLASS_HOLIDAY'
  | 'EXAM_PREP'
  | 'EVENT_ACTIVITY'
  | 'TEACHER_UNAVAILABLE'
  | 'WEEKLY_OFF'
  | 'OTHER';

export const CLASS_REASON_KINDS = [
  'CLASS_HOLIDAY',
  'EXAM_PREP',
  'EVENT_ACTIVITY',
  'TEACHER_UNAVAILABLE',
  'WEEKLY_OFF',
  'OTHER',
] as const;

export interface IAttendanceClassReason extends Document {
  _id: Types.ObjectId;
  academicClassId: Types.ObjectId;
  className: string;
  academicYear: string;
  date: string; // YYYY-MM-DD
  kind: ClassReasonKind;
  reason: string;
  markedBy: {
    userId: Types.ObjectId;
    cpId: string;
    name: string;
    role: 'COORDINATOR' | 'TEACHER';
  };
  createdAt: Date;
  updatedAt: Date;
}

const AttendanceClassReasonSchema = new Schema<IAttendanceClassReason>(
  {
    academicClassId: {
      type: Schema.Types.ObjectId,
      ref: 'AcademicClass',
      required: true,
      index: true,
    },
    className: {
      type: String,
      required: true,
      trim: true,
    },
    academicYear: {
      type: String,
      required: true,
      trim: true,
    },
    date: {
      type: String,
      required: true,
      match: [/^\d{4}-\d{2}-\d{2}$/, 'date must be YYYY-MM-DD'],
      index: true,
    },
    kind: {
      type: String,
      enum: CLASS_REASON_KINDS,
      required: true,
      default: 'CLASS_HOLIDAY',
    },
    reason: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    markedBy: {
      userId: { type: Schema.Types.ObjectId, ref: 'AttendanceUser', required: true },
      cpId: { type: String, required: true },
      name: { type: String, required: true },
      role: { type: String, enum: ['COORDINATOR', 'TEACHER'], required: true },
    },
  },
  { timestamps: true, collection: 'attendance_class_reasons' }
);

AttendanceClassReasonSchema.index({ academicClassId: 1, date: 1 }, { unique: true });

export const AttendanceClassReason = mongoose.model<IAttendanceClassReason>(
  'AttendanceClassReason',
  AttendanceClassReasonSchema
);
