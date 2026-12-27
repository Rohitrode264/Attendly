import { Request, Response } from 'express';
import { Types } from 'mongoose';
import { AttendanceRecord } from '../models/AttendanceRecord.model';
import { AttendanceClassReason } from '../models/ClassDayReason.model';
import { AttendanceHoliday } from '../models/Holiday.model';
import { AcademicClass } from '../models/finance/AcademicClass.model';
import { ClassTemplate, IClassTemplate } from '../models/finance/ClassTemplate.model';
import { Enrollment } from '../models/finance/Enrollment.model';
import { FinanceStudent } from '../models/finance/Student.model';
import { resolveEffectiveHoliday } from '../services/holiday.service';

export function formatClassName(template: IClassTemplate | null | undefined, section: string): string {
  if (!template) return `Class - ${section}`;
  const streamPart = template.stream ? ` ${template.stream}` : '';
  const boardPart = template.board?.trim() ? ` (${template.board.trim()})` : '';
  return `${template.grade}${streamPart}${boardPart} - ${section}`;
}

export function getTodayIST(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export async function getActiveClassStudentCounts(
  classIds: Types.ObjectId[]
): Promise<Map<string, number>> {
  if (classIds.length === 0) return new Map();
  const enrollmentAgg = await Enrollment.aggregate<{ _id: Types.ObjectId; count: number }>([
    { $match: { academicClassId: { $in: classIds }, status: 'ONGOING' } },
    {
      $lookup: {
        from: 'students',
        localField: 'studentId',
        foreignField: '_id',
        as: 'student',
      },
    },
    { $unwind: '$student' },
    { $match: { 'student.status': 'ACTIVE' } },
    { $group: { _id: '$academicClassId', count: { $sum: 1 } } },
  ]);
  return new Map(enrollmentAgg.map((e) => [e._id.toString(), e.count]));
}

export class ClassController {
  /**
   * Lists ALL active AcademicClasses from the shared Finance DB (unlike Test_Platform's CET-only filter),
   * enriched with active student counts and today's attendance status.
   */
  async getClasses(req: Request, res: Response): Promise<void> {
    try {
      void ClassTemplate;
      const date = typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
        ? req.query.date
        : getTodayIST();

      const classes = await AcademicClass.find({ isActive: true })
        .populate('templateId')
        .lean();

      const classIds = classes.map((c) => c._id);

      // Count active enrolled students per class, today's records, class reasons & optional holiday in parallel
      const [countMap, todayRecords, holiday, dayReasons] = await Promise.all([
        getActiveClassStudentCounts(classIds),
        AttendanceRecord.find({
          academicClassId: { $in: classIds },
          date,
        })
          .select('academicClassId sessionLabel summary markedBy emailDelivery updatedAt')
          .lean(),
        AttendanceHoliday.findOne({ date }).select('date kind title note isWorkingDayOverride').lean(),
        AttendanceClassReason.find({
          academicClassId: { $in: classIds },
          date,
        })
          .select('academicClassId kind reason markedBy updatedAt')
          .lean(),
      ]);

      const reasonMap = new Map(dayReasons.map((r) => [r.academicClassId.toString(), r]));

      const result = classes
        .map((cls) => {
          const template = cls.templateId as unknown as IClassTemplate | undefined;
          const idStr = cls._id.toString();
          const recordsForClass = todayRecords.filter((r) => r.academicClassId.toString() === idStr);
          const dayReason = reasonMap.get(idStr);

          return {
            id: idStr,
            name: formatClassName(template, cls.section),
            grade: template?.grade || '',
            stream: template?.stream || null,
            board: template?.board || '',
            section: cls.section,
            academicYear: cls.academicYear,
            studentCount: countMap.get(idStr) || 0,
            todaySessions: recordsForClass.map((r) => ({
              recordId: r._id.toString(),
              sessionLabel: r.sessionLabel,
              summary: r.summary,
              markedBy: r.markedBy,
              emailStatus: r.emailDelivery?.status,
              updatedAt: r.updatedAt,
            })),
            dayReason:
              recordsForClass.length === 0 && dayReason
                ? {
                    kind: dayReason.kind,
                    reason: dayReason.reason,
                    markedBy: dayReason.markedBy,
                    updatedAt: dayReason.updatedAt,
                  }
                : null,
          };
        })
        .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

      res.json({
        date,
        holiday: resolveEffectiveHoliday(date, holiday),
        classes: result,
      });
    } catch (err) {
      console.error('Get classes error:', err);
      res.status(500).json({ error: 'Failed to fetch classes from Finance database' });
    }
  }

  /**
   * Lists ALL active enrolled students in a given AcademicClass (no cetBucket/whatsapp filter).
   */
  async getClassStudents(req: Request, res: Response): Promise<void> {
    try {
      void ClassTemplate;
      const classId = String(req.params.classId);
      if (!Types.ObjectId.isValid(classId)) {
        res.status(400).json({ error: 'Invalid classId' });
        return;
      }

      const academicClass = await AcademicClass.findById(classId).populate('templateId').lean();
      if (!academicClass) {
        res.status(404).json({ error: 'Class not found' });
        return;
      }

      const enrollments = await Enrollment.find({
        academicClassId: academicClass._id,
        status: 'ONGOING',
      })
        .select('studentId')
        .lean();

      const studentIds = enrollments.map((e) => e.studentId);

      const students = await FinanceStudent.find({
        _id: { $in: studentIds },
        status: 'ACTIVE',
      })
        .select('admissionNumber firstName lastName phone whatsappNumber fatherName program cetBucket')
        .lean();

      students.sort((a, b) =>
        `${a.firstName} ${a.lastName}`.localeCompare(`${b.firstName} ${b.lastName}`)
      );

      const template = academicClass.templateId as unknown as IClassTemplate | undefined;

      res.json({
        classInfo: {
          id: academicClass._id.toString(),
          name: formatClassName(template, academicClass.section),
          academicYear: academicClass.academicYear,
          grade: template?.grade || '',
          stream: template?.stream || null,
          board: template?.board || '',
          section: academicClass.section,
        },
        students: students.map((s) => ({
          studentId: s._id.toString(),
          admissionNumber: s.admissionNumber,
          name: `${s.firstName} ${s.lastName}`.trim(),
          phone: s.phone || '',
          whatsappNumber: s.whatsappNumber || '',
          fatherName: s.fatherName || '',
          program: s.program || '',
          cetBucket: s.cetBucket || null,
        })),
      });
    } catch (err) {
      console.error('Get class students error:', err);
      res.status(500).json({ error: 'Failed to fetch enrolled students' });
    }
  }
}

export const classController = new ClassController();
