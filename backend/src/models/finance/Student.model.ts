import mongoose, { Document, Schema, Types } from 'mongoose';

/**
 * Read-only model pointing to Finance Management's 'students' collection.
 */
export interface IFinanceStudent extends Document {
  _id: Types.ObjectId;
  admissionNumber: string;
  firstName: string;
  lastName: string;
  phone: string;
  whatsappNumber?: string;
  alternatePhone?: string;
  motherPhone?: string;
  email?: string;
  fatherName?: string;
  program?: string;
  cetBucket?: 'PCM' | 'PCB';
  status: 'ACTIVE' | 'DROPPED' | 'PASSED_OUT' | string;
}

const FinanceStudentSchema = new Schema<IFinanceStudent>(
  {
    admissionNumber: { type: String, required: true },
    firstName: { type: String, required: true },
    lastName: { type: String, required: true },
    phone: { type: String, required: true },
    whatsappNumber: { type: String },
    alternatePhone: { type: String },
    motherPhone: { type: String },
    email: { type: String },
    fatherName: { type: String },
    program: { type: String },
    cetBucket: { type: String },
    status: { type: String, required: true },
  },
  { collection: 'students' }
);

export const FinanceStudent = mongoose.model<IFinanceStudent>('Student', FinanceStudentSchema);
