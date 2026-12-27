import mongoose, { Document, Schema, Types } from 'mongoose';
import { ClassTemplate, IClassTemplate } from './ClassTemplate.model';

void ClassTemplate;

/**
 * Read-only model pointing to Finance Management's 'academicclasses' collection.
 */
export interface IAcademicClass extends Document {
  _id: Types.ObjectId;
  templateId: Types.ObjectId | IClassTemplate;
  academicYear: string;
  section: string;
  expiresAt?: Date | null;
  accountsClosure?: {
    closedAt: Date;
    closedBy?: Types.ObjectId;
    note?: string;
  } | null;
  isActive: boolean;
}

const AcademicClassSchema = new Schema<IAcademicClass>(
  {
    templateId: { type: Schema.Types.ObjectId, ref: 'ClassTemplate', required: true },
    academicYear: { type: String, required: true },
    section: { type: String, required: true },
    expiresAt: { type: Date, default: null },
    accountsClosure: {
      closedAt: { type: Date },
      closedBy: { type: Schema.Types.ObjectId },
      note: { type: String },
    },
    isActive: { type: Boolean, default: true },
  },
  { collection: 'academicclasses' }
);

export const AcademicClass = mongoose.model<IAcademicClass>('AcademicClass', AcademicClassSchema);
