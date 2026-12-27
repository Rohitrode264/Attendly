import mongoose, { Document, Schema } from 'mongoose';

export type HolidayKind =
  | 'WEEKLY_OFF'
  | 'PUBLIC_FESTIVAL'
  | 'INSTITUTE_BREAK'
  | 'EXAM_PREP'
  | 'EMERGENCY_WEATHER'
  | 'OTHER';

export const HOLIDAY_KINDS = [
  'WEEKLY_OFF',
  'PUBLIC_FESTIVAL',
  'INSTITUTE_BREAK',
  'EXAM_PREP',
  'EMERGENCY_WEATHER',
  'OTHER',
] as const;

export interface IAttendanceHoliday extends Document {
  date: string; // YYYY-MM-DD
  kind: HolidayKind;
  title: string;
  note?: string;
  isWorkingDayOverride?: boolean;
  createdByCpId: string;
  updatedByCpId?: string;
  createdAt: Date;
  updatedAt: Date;
}

const AttendanceHolidaySchema = new Schema<IAttendanceHoliday>(
  {
    date: {
      type: String,
      required: true,
      unique: true,
      match: [/^\d{4}-\d{2}-\d{2}$/, 'date must be YYYY-MM-DD'],
    },
    kind: {
      type: String,
      enum: HOLIDAY_KINDS,
      required: true,
      default: 'PUBLIC_FESTIVAL',
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    note: {
      type: String,
      trim: true,
      maxlength: 300,
    },
    isWorkingDayOverride: {
      type: Boolean,
      default: false,
    },
    createdByCpId: {
      type: String,
      required: true,
    },
    updatedByCpId: {
      type: String,
    },
  },
  { timestamps: true, collection: 'attendance_holidays' }
);

export const AttendanceHoliday = mongoose.model<IAttendanceHoliday>(
  'AttendanceHoliday',
  AttendanceHolidaySchema
);
