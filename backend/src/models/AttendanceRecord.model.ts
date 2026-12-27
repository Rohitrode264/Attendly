import mongoose, { Document, Schema, Types } from 'mongoose';

export type AttendanceStatus = 'PRESENT' | 'ABSENT' | 'LATE' | 'EXCUSED';
export type EmailDeliveryStatus = 'PENDING' | 'SENT' | 'FAILED' | 'SKIPPED';

export interface IAttendanceEntry {
  studentId: Types.ObjectId;
  admissionNumber: string;
  studentName: string;
  phone: string;
  whatsappNumber?: string;
  fatherName?: string;
  status: AttendanceStatus;
  note?: string;
}

export interface IAttendanceSummary {
  total: number;
  present: number;
  absent: number;
  late: number;
  excused: number;
  attendanceRate: number;
}

export interface IAttendanceRecord extends Document {
  _id: Types.ObjectId;
  academicClassId: Types.ObjectId;
  className: string;
  academicYear: string;
  date: string; // YYYY-MM-DD in local institute calendar
  sessionLabel: string; // e.g. 'Daily', 'Physics', 'Morning'
  markedBy: {
    userId: Types.ObjectId;
    cpId: string;
    name: string;
    role: 'COORDINATOR' | 'TEACHER';
  };
  lastEditedBy?: {
    userId: Types.ObjectId;
    cpId: string;
    name: string;
    role: 'COORDINATOR' | 'TEACHER';
    editedAt: Date;
  };
  entries: IAttendanceEntry[];
  summary: IAttendanceSummary;
  emailDelivery: {
    status: EmailDeliveryStatus;
    recipients: string[];
    sentAt?: Date;
    lastAttemptAt?: Date;
    error?: string;
  };
  submissionVersion: number;
  createdAt: Date;
  updatedAt: Date;
}

const AttendanceEntrySchema = new Schema<IAttendanceEntry>(
  {
    studentId: { type: Schema.Types.ObjectId, ref: 'Student', required: true },
    admissionNumber: { type: String, required: true, trim: true },
    studentName: { type: String, required: true, trim: true },
    phone: { type: String, default: '' },
    whatsappNumber: { type: String },
    fatherName: { type: String },
    status: {
      type: String,
      enum: ['PRESENT', 'ABSENT', 'LATE', 'EXCUSED'] satisfies AttendanceStatus[],
      required: true,
    },
    note: { type: String, trim: true, maxlength: 200 },
  },
  { _id: false }
);

const AttendanceRecordSchema = new Schema<IAttendanceRecord>(
  {
    academicClassId: { type: Schema.Types.ObjectId, ref: 'AcademicClass', required: true, index: true },
    className: { type: String, required: true, trim: true },
    academicYear: { type: String, required: true, trim: true },
    date: {
      type: String,
      required: true,
      match: [/^\d{4}-\d{2}-\d{2}$/, 'date must be YYYY-MM-DD'],
      index: true,
    },
    sessionLabel: {
      type: String,
      required: true,
      trim: true,
      default: 'Daily',
      maxlength: 60,
    },
    markedBy: {
      userId: { type: Schema.Types.ObjectId, ref: 'AttendanceUser', required: true },
      cpId: { type: String, required: true },
      name: { type: String, required: true },
      role: { type: String, enum: ['COORDINATOR', 'TEACHER'], required: true },
    },
    lastEditedBy: {
      userId: { type: Schema.Types.ObjectId, ref: 'AttendanceUser' },
      cpId: { type: String },
      name: { type: String },
      role: { type: String, enum: ['COORDINATOR', 'TEACHER'] },
      editedAt: { type: Date },
    },
    entries: { type: [AttendanceEntrySchema], required: true },
    summary: {
      total: { type: Number, required: true },
      present: { type: Number, required: true },
      absent: { type: Number, required: true },
      late: { type: Number, required: true },
      excused: { type: Number, required: true },
      attendanceRate: { type: Number, required: true },
    },
    emailDelivery: {
      status: {
        type: String,
        enum: ['PENDING', 'SENT', 'FAILED', 'SKIPPED'] satisfies EmailDeliveryStatus[],
        default: 'PENDING',
      },
      recipients: { type: [String], default: [] },
      sentAt: { type: Date },
      lastAttemptAt: { type: Date },
      error: { type: String },
    },
    submissionVersion: { type: Number, default: 1 },
  },
  { timestamps: true, collection: 'attendance_records' }
);

// Ensure one record per class + date + sessionLabel
AttendanceRecordSchema.index({ academicClassId: 1, date: 1, sessionLabel: 1 }, { unique: true });
AttendanceRecordSchema.index({ date: -1, createdAt: -1 });
AttendanceRecordSchema.index({ 'entries.studentId': 1, date: -1 });

export const AttendanceRecord = mongoose.model<IAttendanceRecord>('AttendanceRecord', AttendanceRecordSchema);
