import mongoose, { Document, Schema } from 'mongoose';

export interface IAttendanceCounter extends Document<string> {
  _id: string;
  seq: number;
}

const AttendanceCounterSchema = new Schema<IAttendanceCounter>(
  {
    _id: { type: String, required: true },
    seq: { type: Number, default: 0 },
  },
  { collection: 'attendance_counters' }
);

export const AttendanceCounter = mongoose.model<IAttendanceCounter>('AttendanceCounter', AttendanceCounterSchema);
