import { Response } from 'express';
import { Types } from 'mongoose';
import { z } from 'zod';
import { env } from '../config/env';
import { AuthRequest } from '../middlewares/auth.middleware';
import {
  AttendanceRecord,
  AttendanceStatus,
  IAttendanceEntry,
  IAttendanceSummary,
} from '../models/AttendanceRecord.model';
import {
  AttendanceClassReason,
  CLASS_REASON_KINDS,
  ClassReasonKind,
} from '../models/ClassDayReason.model';
import { AttendanceHoliday, HOLIDAY_KINDS, HolidayKind } from '../models/Holiday.model';
import { AttendanceUser } from '../models/User.model';
import { AcademicClass } from '../models/finance/AcademicClass.model';
import { ClassTemplate, IClassTemplate } from '../models/finance/ClassTemplate.model';
import { Enrollment } from '../models/finance/Enrollment.model';
import { FinanceStudent } from '../models/finance/Student.model';
import { logAudit } from '../services/audit.service';
import { emailService } from '../services/email.service';
import { generateAttendanceExcel } from '../services/excel.service';
import {
  isSundayDate,
  mergeHolidaysForMonth,
  resolveEffectiveHoliday,
} from '../services/holiday.service';
import { generateAbsenteePdf, generateStudentAbsentA5Pdf } from '../services/pdf.service';
import { formatClassName, getActiveClassStudentCounts, getTodayIST } from './class.controller';

export const SubmitAttendanceSchema = z.object({
  academicClassId: z.string().refine((v) => Types.ObjectId.isValid(v), 'Invalid academicClassId'),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'date must be YYYY-MM-DD'),
  sessionLabel: z.string().trim().min(1).max(60).default('Daily'),
  entries: z
    .array(
      z.object({
        studentId: z.string().refine((v) => Types.ObjectId.isValid(v), 'Invalid studentId'),
        status: z.enum(['PRESENT', 'ABSENT', 'LATE', 'EXCUSED']),
        note: z.string().trim().max(200).optional(),
      })
    )
    .min(1, 'At least one student entry is required'),
});

export const SetHolidaySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'date must be YYYY-MM-DD'),
  kind: z.enum(HOLIDAY_KINDS).default('PUBLIC_FESTIVAL'),
  title: z.string().trim().min(2, 'Holiday name must be at least 2 characters').max(100),
  note: z.string().trim().max(300).optional(),
});

export const BulkClassReasonSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'date must be YYYY-MM-DD'),
  academicClassIds: z
    .array(z.string().refine((v) => Types.ObjectId.isValid(v), 'Invalid academicClassId'))
    .min(1, 'Select at least one class'),
  kind: z.enum(CLASS_REASON_KINDS).default('CLASS_HOLIDAY'),
  reason: z.string().trim().min(2, 'Reason must be at least 2 characters').max(200),
});

export const ClearClassReasonSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'date must be YYYY-MM-DD'),
  academicClassIds: z
    .array(z.string().refine((v) => Types.ObjectId.isValid(v), 'Invalid academicClassId'))
    .min(1, 'Select at least one class'),
});

export interface CalendarDayAggregate {
  date: string;
  markedCount: number;
  totalClasses: number;
  reasonCount: number;
  unmarkedCount: number;
  holiday: {
    date: string;
    kind: HolidayKind;
    title: string;
    note?: string;
  } | null;
}

export function buildMonthCalendarDays(params: {
  totalClasses: number;
  activeClassIdSet: Set<string>;
  records: Array<{ academicClassId: Types.ObjectId | string; date: string }>;
  reasons: Array<{ academicClassId: Types.ObjectId | string; date: string }>;
  holidays: Array<{ date: string; kind?: HolidayKind; title: string; note?: string }>;
}): CalendarDayAggregate[] {
  const { totalClasses, activeClassIdSet, records, reasons, holidays } = params;

  const markedByDate = new Map<string, Set<string>>();
  for (const rec of records) {
    const cid = rec.academicClassId.toString();
    if (!activeClassIdSet.has(cid)) continue;
    let set = markedByDate.get(rec.date);
    if (!set) {
      set = new Set<string>();
      markedByDate.set(rec.date, set);
    }
    set.add(cid);
  }

  const reasonByDate = new Map<string, Set<string>>();
  for (const r of reasons) {
    const cid = r.academicClassId.toString();
    if (!activeClassIdSet.has(cid)) continue;
    if (markedByDate.get(r.date)?.has(cid)) continue;
    let set = reasonByDate.get(r.date);
    if (!set) {
      set = new Set<string>();
      reasonByDate.set(r.date, set);
    }
    set.add(cid);
  }

  const holidayByDate = new Map<string, { date: string; kind: HolidayKind; title: string; note?: string }>();
  for (const h of holidays) {
    holidayByDate.set(h.date, {
      date: h.date,
      kind: h.kind || 'OTHER',
      title: h.title,
      note: h.note || undefined,
    });
  }

  const allDates = new Set<string>([
    ...markedByDate.keys(),
    ...reasonByDate.keys(),
    ...holidayByDate.keys(),
  ]);

  return Array.from(allDates)
    .sort()
    .map((date) => {
      const markedCount = markedByDate.get(date)?.size || 0;
      const reasonCount = reasonByDate.get(date)?.size || 0;
      const unmarkedCount = Math.max(0, totalClasses - markedCount - reasonCount);
      return {
        date,
        markedCount,
        totalClasses,
        reasonCount,
        unmarkedCount,
        holiday: holidayByDate.get(date) || null,
      };
    });
}

async function resolveActorName(actor: NonNullable<AuthRequest['user']>): Promise<string> {
  const actorUser = await AttendanceUser.findById(actor.userId).select('name cpId role').lean();
  return actorUser?.name || actor.cpId;
}

export function computeSummary(entries: Pick<IAttendanceEntry, 'status'>[]): IAttendanceSummary {
  let present = 0;
  let absent = 0;
  let late = 0;
  let excused = 0;

  for (const e of entries) {
    if (e.status === 'PRESENT') present++;
    else if (e.status === 'ABSENT') absent++;
    else if (e.status === 'LATE') late++;
    else if (e.status === 'EXCUSED') excused++;
  }

  const total = entries.length;
  const attendanceRate = total > 0 ? Math.round(((present + late) / total) * 1000) / 10 : 0;
  return { total, present, absent, late, excused, attendanceRate };
}

export class AttendanceController {
  async checkExisting(req: AuthRequest, res: Response): Promise<void> {
    try {
      const classId = String(req.query.classId || '');
      const date = String(req.query.date || getTodayIST());
      const sessionLabel = String(req.query.sessionLabel || 'Daily').trim();

      if (!Types.ObjectId.isValid(classId)) {
        res.status(400).json({ error: 'Valid classId is required' });
        return;
      }

      const classObjId = new Types.ObjectId(classId);
      const [record, holiday, classReason] = await Promise.all([
        AttendanceRecord.findOne({
          academicClassId: classObjId,
          date,
          sessionLabel,
        }).lean(),
        AttendanceHoliday.findOne({ date }).select('date kind title note isWorkingDayOverride').lean(),
        AttendanceClassReason.findOne({ academicClassId: classObjId, date })
          .select('kind reason markedBy updatedAt')
          .lean(),
      ]);

      res.json({
        record: record || null,
        holiday: resolveEffectiveHoliday(date, holiday),
        classReason: classReason
          ? {
              kind: classReason.kind,
              reason: classReason.reason,
              markedBy: classReason.markedBy,
              updatedAt: classReason.updatedAt,
            }
          : null,
      });
    } catch (err) {
      console.error('Check existing attendance error:', err);
      res.status(500).json({ error: 'Failed to check attendance record' });
    }
  }

  async submitAttendance(req: AuthRequest, res: Response): Promise<void> {
    try {
      void ClassTemplate;
      const actor = req.user!;
      const body = req.body as z.infer<typeof SubmitAttendanceSchema>;

      const academicClass = await AcademicClass.findById(body.academicClassId)
        .populate('templateId')
        .lean();

      if (!academicClass || !academicClass.isActive) {
        res.status(404).json({ error: 'Active class not found in Finance system' });
        return;
      }

      // Fetch authoritative enrolled active students from Finance DB
      const enrollments = await Enrollment.find({
        academicClassId: academicClass._id,
        status: 'ONGOING',
      })
        .select('studentId')
        .lean();

      const enrolledIds = enrollments.map((e) => e.studentId);
      const students = await FinanceStudent.find({
        _id: { $in: enrolledIds },
        status: 'ACTIVE',
      })
        .select('admissionNumber firstName lastName phone whatsappNumber fatherName')
        .lean();

      const studentMap = new Map(students.map((s) => [s._id.toString(), s]));
      const submittedMap = new Map<string, { status: AttendanceStatus; note?: string }>();
      for (const item of body.entries) {
        submittedMap.set(item.studentId, { status: item.status, note: item.note });
      }

      const entries: IAttendanceEntry[] = students
        .sort((a, b) => `${a.firstName} ${a.lastName}`.localeCompare(`${b.firstName} ${b.lastName}`))
        .map((s) => {
          const picked = submittedMap.get(s._id.toString());
          return {
            studentId: s._id,
            admissionNumber: s.admissionNumber,
            studentName: `${s.firstName} ${s.lastName}`.trim(),
            phone: s.phone || '',
            whatsappNumber: s.whatsappNumber || '',
            fatherName: s.fatherName || '',
            status: picked?.status || 'PRESENT',
            note: picked?.note,
          };
        });

      // Fallback in case submitted entries include valid active students not caught above
      if (entries.length === 0) {
        res.status(400).json({ error: 'No active enrolled students found for this class' });
        return;
      }

      const summary = computeSummary(entries);
      const template = academicClass.templateId as unknown as IClassTemplate | undefined;
      const className = formatClassName(template, academicClass.section);

      const actorName = await resolveActorName(actor);

      const existing = await AttendanceRecord.findOne({
        academicClassId: academicClass._id,
        date: body.date,
        sessionLabel: body.sessionLabel,
      });

      let recordId: string;
      let isEdit = false;

      if (existing) {
        isEdit = true;
        if (actor.role === 'TEACHER') {
          const hoursElapsed = (Date.now() - existing.createdAt.getTime()) / (1000 * 60 * 60);
          if (hoursElapsed > env.TEACHER_EDIT_WINDOW_HOURS) {
            res.status(403).json({
              error: `Edit window (${env.TEACHER_EDIT_WINDOW_HOURS}h) has expired. Ask a Coordinator to update this record.`,
            });
            return;
          }
        }

        existing.className = className;
        existing.academicYear = academicClass.academicYear;
        existing.entries = entries;
        existing.summary = summary;
        existing.lastEditedBy = {
          userId: new Types.ObjectId(actor.userId),
          cpId: actor.cpId,
          name: actorName,
          role: actor.role,
          editedAt: new Date(),
        };
        existing.submissionVersion += 1;
        existing.emailDelivery = {
          status: 'PENDING',
          recipients: existing.emailDelivery?.recipients || [],
        };
        await existing.save();
        recordId = existing._id.toString();
      } else {
        const created = await AttendanceRecord.create({
          academicClassId: academicClass._id,
          className,
          academicYear: academicClass.academicYear,
          date: body.date,
          sessionLabel: body.sessionLabel,
          markedBy: {
            userId: new Types.ObjectId(actor.userId),
            cpId: actor.cpId,
            name: actorName,
            role: actor.role,
          },
          entries,
          summary,
          emailDelivery: {
            status: 'PENDING',
            recipients: [],
          },
          submissionVersion: 1,
        });
        recordId = created._id.toString();
      }

      // Clear any class-off / holiday reason on this class+date now that attendance is recorded
      await AttendanceClassReason.deleteOne({
        academicClassId: academicClass._id,
        date: body.date,
      });

      // Send absentee report ONLY to designated coordinator(s)
      const emailResult = await emailService.sendAbsenteeReport(recordId);

      await logAudit({
        actorCpId: actor.cpId,
        actorRole: actor.role,
        action: isEdit ? 'ATTENDANCE_UPDATED' : 'ATTENDANCE_SUBMITTED',
        entityType: 'AttendanceRecord',
        entityId: recordId,
        metadata: {
          className,
          date: body.date,
          sessionLabel: body.sessionLabel,
          summary,
          emailResult,
          studentCountMatched: studentMap.size,
        },
        ipAddress: req.ip,
      });

      const finalRecord = await AttendanceRecord.findById(recordId).lean();
      res.status(isEdit ? 200 : 201).json({
        message: isEdit ? 'Attendance updated successfully' : 'Attendance submitted successfully',
        record: finalRecord,
        emailDelivery: emailResult,
      });
    } catch (err) {
      console.error('Submit attendance error:', err);
      res.status(500).json({ error: 'Failed to submit attendance' });
    }
  }

  async getHistory(req: AuthRequest, res: Response): Promise<void> {
    try {
      const { classId, date, from, to, page = '1', limit = '20' } = req.query;
      const filter: Record<string, unknown> = {};

      if (typeof classId === 'string' && Types.ObjectId.isValid(classId)) {
        filter.academicClassId = new Types.ObjectId(classId);
      }
      if (typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
        filter.date = date;
      } else if (typeof from === 'string' || typeof to === 'string') {
        const range: Record<string, string> = {};
        if (typeof from === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(from)) range.$gte = from;
        if (typeof to === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(to)) range.$lte = to;
        if (Object.keys(range).length > 0) filter.date = range;
      }

      const pageNum = Math.max(1, parseInt(String(page), 10) || 1);
      const limitNum = Math.min(100, Math.max(1, parseInt(String(limit), 10) || 20));
      const skip = (pageNum - 1) * limitNum;

      const [records, total] = await Promise.all([
        AttendanceRecord.find(filter)
          .select('-entries')
          .sort({ date: -1, updatedAt: -1 })
          .skip(skip)
          .limit(limitNum)
          .lean(),
        AttendanceRecord.countDocuments(filter),
      ]);

      res.json({
        records,
        pagination: { page: pageNum, limit: limitNum, total, pages: Math.ceil(total / limitNum) },
      });
    } catch (err) {
      console.error('Get history error:', err);
      res.status(500).json({ error: 'Failed to load attendance history' });
    }
  }

  async getRecordById(req: AuthRequest, res: Response): Promise<void> {
    try {
      const id = String(req.params.recordId);
      if (!Types.ObjectId.isValid(id)) {
        res.status(400).json({ error: 'Invalid recordId' });
        return;
      }

      const record = await AttendanceRecord.findById(id).lean();
      if (!record) {
        res.status(404).json({ error: 'Attendance record not found' });
        return;
      }

      res.json({ record });
    } catch (err) {
      console.error('Get record error:', err);
      res.status(500).json({ error: 'Failed to load attendance record' });
    }
  }

  async resendEmail(req: AuthRequest, res: Response): Promise<void> {
    try {
      const id = String(req.params.recordId);
      if (!Types.ObjectId.isValid(id)) {
        res.status(400).json({ error: 'Invalid recordId' });
        return;
      }

      const result = await emailService.sendAbsenteeReport(id);

      await logAudit({
        actorCpId: req.user!.cpId,
        actorRole: req.user!.role,
        action: 'ABSENTEE_EMAIL_RESENT',
        entityType: 'AttendanceRecord',
        entityId: id,
        metadata: result as unknown as Record<string, unknown>,
        ipAddress: req.ip,
      });

      res.json({ emailDelivery: result });
    } catch (err) {
      console.error('Resend email error:', err);
      res.status(500).json({ error: 'Failed to resend absentee report email' });
    }
  }

  async downloadPdf(req: AuthRequest, res: Response): Promise<void> {
    try {
      const id = String(req.params.recordId);
      if (!Types.ObjectId.isValid(id)) {
        res.status(400).json({ error: 'Invalid recordId' });
        return;
      }

      const record = await AttendanceRecord.findById(id);
      if (!record) {
        res.status(404).json({ error: 'Attendance record not found' });
        return;
      }

      const pdfBuffer = await generateAbsenteePdf(record);
      const safeName = record.className.replace(/[^a-zA-Z0-9_-]+/g, '_');

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="Absentee_Report_${safeName}_${record.date}.pdf"`
      );
      res.send(pdfBuffer);
    } catch (err) {
      console.error('Download PDF error:', err);
      res.status(500).json({ error: 'Failed to generate PDF report' });
    }
  }

  async downloadExcel(req: AuthRequest, res: Response): Promise<void> {
    try {
      const id = String(req.params.recordId);
      if (!Types.ObjectId.isValid(id)) {
        res.status(400).json({ error: 'Invalid recordId' });
        return;
      }

      const record = await AttendanceRecord.findById(id);
      if (!record) {
        res.status(404).json({ error: 'Attendance record not found' });
        return;
      }

      const excelBuffer = await generateAttendanceExcel(record);
      const safeName = record.className.replace(/[^a-zA-Z0-9_-]+/g, '_');

      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="Attendance_${safeName}_${record.date}.xlsx"`
      );
      res.send(excelBuffer);
    } catch (err) {
      console.error('Download Excel error:', err);
      res.status(500).json({ error: 'Failed to generate Excel sheet' });
    }
  }

  async getAnalyticsSummary(req: AuthRequest, res: Response): Promise<void> {
    try {
      void ClassTemplate;
      const date =
        typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
          ? req.query.date
          : getTodayIST();

      const lookbackStart = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)
        .toISOString()
        .slice(0, 10);

      const [activeClasses, todayRecords, holiday, dayReasons, recentRecords] = await Promise.all([
        AcademicClass.find({ isActive: true }).populate('templateId').lean(),
        AttendanceRecord.find({ date }).sort({ updatedAt: -1 }).lean(),
        AttendanceHoliday.findOne({ date }).select('date kind title note isWorkingDayOverride').lean(),
        AttendanceClassReason.find({ date })
          .select('academicClassId kind reason markedBy updatedAt')
          .lean(),
        AttendanceRecord.find({ date: { $gte: lookbackStart, $lte: date } })
          .select('date className entries.studentId entries.admissionNumber entries.studentName entries.phone entries.whatsappNumber entries.status')
          .sort({ date: -1, updatedAt: -1 })
          .lean(),
      ]);

      const markedClassIds = new Set(todayRecords.map((r) => r.academicClassId.toString()));
      const reasonMap = new Map(dayReasons.map((r) => [r.academicClassId.toString(), r]));

      const pendingClasses = activeClasses
        .filter((c) => !markedClassIds.has(c._id.toString()) && !reasonMap.has(c._id.toString()))
        .map((c) => ({
          id: c._id.toString(),
          name: formatClassName(c.templateId as unknown as IClassTemplate | undefined, c.section),
          academicYear: c.academicYear,
        }))
        .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

      const reasonClasses = activeClasses
        .filter((c) => !markedClassIds.has(c._id.toString()) && reasonMap.has(c._id.toString()))
        .map((c) => {
          const r = reasonMap.get(c._id.toString())!;
          return {
            id: c._id.toString(),
            name: formatClassName(c.templateId as unknown as IClassTemplate | undefined, c.section),
            academicYear: c.academicYear,
            kind: r.kind,
            reason: r.reason,
          };
        })
        .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

      let totalStudentsMarked = 0;
      let totalPresent = 0;
      let totalAbsent = 0;
      const absenteesToday: Array<{
        recordId: string;
        className: string;
        studentName: string;
        admissionNumber: string;
        phone: string;
        whatsappNumber?: string;
        fatherName?: string;
        note?: string;
      }> = [];

      for (const rec of todayRecords) {
        totalStudentsMarked += rec.summary.total;
        totalPresent += rec.summary.present + rec.summary.late;
        totalAbsent += rec.summary.absent;

        for (const entry of rec.entries) {
          if (entry.status === 'ABSENT') {
            absenteesToday.push({
              recordId: rec._id.toString(),
              className: rec.className,
              studentName: entry.studentName,
              admissionNumber: entry.admissionNumber,
              phone: entry.phone,
              whatsappNumber: entry.whatsappNumber,
              fatherName: entry.fatherName,
              note: entry.note,
            });
          }
        }
      }

      // Compute 30-day low attendance & consecutive absence alerts
      const stuMap = new Map<
        string,
        {
          studentId: string;
          admissionNumber: string;
          studentName: string;
          className: string;
          phone: string;
          whatsappNumber?: string;
          total: number;
          present: number;
          absent: number;
          consecutiveAbsent: number;
          streakBroken: boolean;
        }
      >();

      for (const rec of recentRecords) {
        for (const entry of rec.entries) {
          const sid = entry.studentId.toString();
          let agg = stuMap.get(sid);
          if (!agg) {
            agg = {
              studentId: sid,
              admissionNumber: entry.admissionNumber,
              studentName: entry.studentName,
              className: rec.className,
              phone: entry.phone,
              whatsappNumber: entry.whatsappNumber,
              total: 0,
              present: 0,
              absent: 0,
              consecutiveAbsent: 0,
              streakBroken: false,
            };
            stuMap.set(sid, agg);
          }

          agg.total += 1;
          if (entry.status === 'PRESENT' || entry.status === 'LATE') {
            agg.present += 1;
            agg.streakBroken = true;
          } else if (entry.status === 'ABSENT') {
            agg.absent += 1;
            if (!agg.streakBroken) {
              agg.consecutiveAbsent += 1;
            }
          } else {
            agg.streakBroken = true;
          }
        }
      }

      const lowAttendanceAlerts = Array.from(stuMap.values())
        .map((s) => ({
          studentId: s.studentId,
          admissionNumber: s.admissionNumber,
          studentName: s.studentName,
          className: s.className,
          phone: s.phone,
          whatsappNumber: s.whatsappNumber,
          total: s.total,
          absent: s.absent,
          consecutiveAbsent: s.consecutiveAbsent,
          attendanceRate: s.total > 0 ? Math.round((s.present / s.total) * 1000) / 10 : 0,
        }))
        .filter((s) => (s.total >= 3 && s.attendanceRate < 75) || s.consecutiveAbsent >= 2)
        .sort((a, b) => b.consecutiveAbsent - a.consecutiveAbsent || a.attendanceRate - b.attendanceRate)
        .slice(0, 20);

      const overallRate =
        totalStudentsMarked > 0 ? Math.round((totalPresent / totalStudentsMarked) * 1000) / 10 : 0;

      res.json({
        date,
        holiday: resolveEffectiveHoliday(date, holiday),
        totalActiveClasses: activeClasses.length,
        classesMarkedToday: markedClassIds.size,
        classesOffToday: reasonClasses.length,
        classesPendingToday: pendingClasses.length,
        pendingClasses,
        reasonClasses,
        totalStudentsMarked,
        totalPresent,
        totalAbsent,
        overallRate,
        absenteesToday,
        lowAttendanceAlerts,
      });
    } catch (err) {
      console.error('Analytics summary error:', err);
      res.status(500).json({ error: 'Failed to load analytics summary' });
    }
  }

  async searchStudents(req: AuthRequest, res: Response): Promise<void> {
    try {
      void ClassTemplate;
      const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
      const classId = typeof req.query.classId === 'string' ? req.query.classId.trim() : '';
      const limit = Math.min(50, Math.max(1, parseInt(String(req.query.limit || '30'), 10) || 30));

      const filter: Record<string, unknown> = { status: 'ACTIVE' };

      if (classId && Types.ObjectId.isValid(classId)) {
        const classEnrollments = await Enrollment.find({
          academicClassId: new Types.ObjectId(classId),
          status: 'ONGOING',
        })
          .select('studentId')
          .lean();
        filter._id = { $in: classEnrollments.map((e) => e.studentId) };
      }

      if (q) {
        const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const regex = new RegExp(escaped, 'i');
        filter.$or = [
          { firstName: regex },
          { lastName: regex },
          { admissionNumber: regex },
          { phone: regex },
          { whatsappNumber: regex },
        ];
      }

      const students = await FinanceStudent.find(filter)
        .select('admissionNumber firstName lastName phone whatsappNumber fatherName')
        .sort({ firstName: 1, lastName: 1 })
        .limit(limit)
        .lean();

      const studentIds = students.map((s) => s._id);

      const [enrollments, recentRecords] = await Promise.all([
        Enrollment.find({ studentId: { $in: studentIds }, status: 'ONGOING' })
          .populate({ path: 'academicClassId', populate: { path: 'templateId' } })
          .lean(),
        AttendanceRecord.find({ 'entries.studentId': { $in: studentIds } })
          .select('entries.studentId entries.status')
          .lean(),
      ]);

      const classNamesByStudent = new Map<string, string[]>();
      for (const enr of enrollments) {
        const sid = enr.studentId.toString();
        const cls = enr.academicClassId as unknown as {
          section?: string;
          templateId?: IClassTemplate;
        } | null;
        if (cls?.section) {
          const label = formatClassName(cls.templateId, cls.section);
          const list = classNamesByStudent.get(sid) || [];
          if (!list.includes(label)) list.push(label);
          classNamesByStudent.set(sid, list);
        }
      }

      const statsByStudent = new Map<string, { total: number; present: number; absent: number }>();
      for (const rec of recentRecords) {
        for (const entry of rec.entries) {
          const sid = entry.studentId.toString();
          const st = statsByStudent.get(sid) || { total: 0, present: 0, absent: 0 };
          st.total += 1;
          if (entry.status === 'PRESENT' || entry.status === 'LATE') st.present += 1;
          else if (entry.status === 'ABSENT') st.absent += 1;
          statsByStudent.set(sid, st);
        }
      }

      res.json({
        students: students.map((s) => {
          const sid = s._id.toString();
          const st = statsByStudent.get(sid) || { total: 0, present: 0, absent: 0 };
          const rate = st.total > 0 ? Math.round((st.present / st.total) * 1000) / 10 : 0;
          return {
            studentId: sid,
            admissionNumber: s.admissionNumber,
            name: `${s.firstName} ${s.lastName}`.trim(),
            phone: s.phone || '',
            whatsappNumber: s.whatsappNumber || '',
            fatherName: s.fatherName || '',
            classes: classNamesByStudent.get(sid) || [],
            stats: { ...st, attendanceRate: rate },
          };
        }),
      });
    } catch (err) {
      console.error('Search students error:', err);
      res.status(500).json({ error: 'Failed to search students' });
    }
  }

  async getClassMonthSummary(req: AuthRequest, res: Response): Promise<void> {
    try {
      const classId = String(req.params.classId);
      if (!Types.ObjectId.isValid(classId)) {
        res.status(400).json({ error: 'Invalid classId' });
        return;
      }

      const today = getTodayIST();
      const defaultMonth = today.slice(0, 7);
      const month =
        typeof req.query.month === 'string' && /^\d{4}-\d{2}$/.test(req.query.month)
          ? req.query.month
          : defaultMonth;

      const classObjId = new Types.ObjectId(classId);
      const [records, holidays, classReasons] = await Promise.all([
        AttendanceRecord.find({
          academicClassId: classObjId,
          date: { $regex: `^${month}-` },
        })
          .select('date sessionLabel summary')
          .sort({ date: 1, updatedAt: -1 })
          .lean(),
        AttendanceHoliday.find({ date: { $regex: `^${month}-` } })
          .select('date kind title note isWorkingDayOverride')
          .lean(),
        AttendanceClassReason.find({
          academicClassId: classObjId,
          date: { $regex: `^${month}-` },
        })
          .select('date kind reason')
          .lean(),
      ]);

      const byDate = new Map<
        string,
        {
          date: string;
          present: number;
          absent: number;
          late: number;
          total: number;
          attendanceRate: number;
          sessionCount: number;
        }
      >();

      for (const rec of records) {
        const existing = byDate.get(rec.date);
        if (!existing) {
          byDate.set(rec.date, {
            date: rec.date,
            present: rec.summary.present + rec.summary.late,
            absent: rec.summary.absent,
            late: rec.summary.late,
            total: rec.summary.total,
            attendanceRate: rec.summary.attendanceRate,
            sessionCount: 1,
          });
        } else {
          // If multiple sessions exist on same day, track latest/primary counts & increment sessionCount
          existing.sessionCount += 1;
        }
      }

      res.json({
        month,
        days: Array.from(byDate.values()),
        holidays: mergeHolidaysForMonth(month, holidays),
        classReasons: classReasons.map((r) => ({
          date: r.date,
          kind: r.kind,
          reason: r.reason,
        })),
      });
    } catch (err) {
      console.error('Class month summary error:', err);
      res.status(500).json({ error: 'Failed to load monthly attendance summary' });
    }
  }

  async getCalendarMonth(req: AuthRequest, res: Response): Promise<void> {
    try {
      void ClassTemplate;
      const today = getTodayIST();
      const month =
        typeof req.query.month === 'string' && /^\d{4}-\d{2}$/.test(req.query.month)
          ? req.query.month
          : today.slice(0, 7);
      const academicYear =
        typeof req.query.academicYear === 'string' && req.query.academicYear.trim() && req.query.academicYear !== 'ALL'
          ? req.query.academicYear.trim()
          : 'ALL';

      const allActiveClasses = await AcademicClass.find({ isActive: true }).populate('templateId').lean();

      const academicYears = Array.from(
        new Set(allActiveClasses.map((c) => c.academicYear).filter(Boolean))
      ).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

      const scopedClasses =
        academicYear === 'ALL'
          ? allActiveClasses
          : allActiveClasses.filter((c) => c.academicYear === academicYear);

      const scopedIds = scopedClasses.map((c) => c._id);
      const activeClassIdSet = new Set(scopedIds.map((id) => id.toString()));

      const [records, reasons, holidays] = await Promise.all([
        scopedIds.length > 0
          ? AttendanceRecord.find({
              academicClassId: { $in: scopedIds },
              date: { $regex: `^${month}-` },
            })
              .select('academicClassId date')
              .lean()
          : Promise.resolve([]),
        scopedIds.length > 0
          ? AttendanceClassReason.find({
              academicClassId: { $in: scopedIds },
              date: { $regex: `^${month}-` },
            })
              .select('academicClassId date')
              .lean()
          : Promise.resolve([]),
        AttendanceHoliday.find({ date: { $regex: `^${month}-` } })
          .select('date kind title note isWorkingDayOverride')
          .sort({ date: 1 })
          .lean(),
      ]);

      const effectiveHolidays = mergeHolidaysForMonth(month, holidays);

      const days = buildMonthCalendarDays({
        totalClasses: scopedClasses.length,
        activeClassIdSet,
        records,
        reasons,
        holidays: effectiveHolidays,
      });

      res.json({
        month,
        today,
        academicYear,
        academicYears,
        totalClasses: scopedClasses.length,
        days,
      });
    } catch (err) {
      console.error('Get calendar month error:', err);
      res.status(500).json({ error: 'Failed to load attendance calendar' });
    }
  }

  async getCalendarDay(req: AuthRequest, res: Response): Promise<void> {
    try {
      void ClassTemplate;
      const today = getTodayIST();
      const date =
        typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
          ? req.query.date
          : today;
      const academicYear =
        typeof req.query.academicYear === 'string' && req.query.academicYear.trim() && req.query.academicYear !== 'ALL'
          ? req.query.academicYear.trim()
          : 'ALL';

      const classQuery: Record<string, unknown> = { isActive: true };
      if (academicYear !== 'ALL') {
        classQuery.academicYear = academicYear;
      }

      const activeClasses = await AcademicClass.find(classQuery).populate('templateId').lean();
      const classIds = activeClasses.map((c) => c._id);

      const [countMap, records, dayReasons, holiday] = await Promise.all([
        getActiveClassStudentCounts(classIds),
        classIds.length > 0
          ? AttendanceRecord.find({ academicClassId: { $in: classIds }, date })
              .select('academicClassId sessionLabel summary markedBy updatedAt')
              .sort({ updatedAt: -1 })
              .lean()
          : Promise.resolve([]),
        classIds.length > 0
          ? AttendanceClassReason.find({ academicClassId: { $in: classIds }, date })
              .select('academicClassId kind reason markedBy updatedAt')
              .lean()
          : Promise.resolve([]),
        AttendanceHoliday.findOne({ date })
          .select('date kind title note isWorkingDayOverride createdByCpId updatedAt')
          .lean(),
      ]);

      const reasonMap = new Map(dayReasons.map((r) => [r.academicClassId.toString(), r]));
      const recordsByClass = new Map<string, typeof records>();
      for (const rec of records) {
        const key = rec.academicClassId.toString();
        const list = recordsByClass.get(key) || [];
        list.push(rec);
        recordsByClass.set(key, list);
      }

      let markedCount = 0;
      let reasonCount = 0;

      const classes = activeClasses
        .map((cls) => {
          const template = cls.templateId as unknown as IClassTemplate | undefined;
          const idStr = cls._id.toString();
          const sessions = recordsByClass.get(idStr) || [];
          const reasonDoc = reasonMap.get(idStr);

          let status: 'MARKED' | 'REASON_ASSIGNED' | 'UNMARKED' = 'UNMARKED';
          if (sessions.length > 0) {
            status = 'MARKED';
            markedCount += 1;
          } else if (reasonDoc) {
            status = 'REASON_ASSIGNED';
            reasonCount += 1;
          }

          return {
            id: idStr,
            name: formatClassName(template, cls.section),
            grade: template?.grade || '',
            stream: template?.stream || null,
            board: template?.board || '',
            section: cls.section,
            academicYear: cls.academicYear,
            studentCount: countMap.get(idStr) || 0,
            status,
            sessions: sessions.map((r) => ({
              recordId: r._id.toString(),
              sessionLabel: r.sessionLabel,
              summary: r.summary,
              markedBy: r.markedBy,
              updatedAt: r.updatedAt,
            })),
            dayReason:
              sessions.length === 0 && reasonDoc
                ? {
                    kind: reasonDoc.kind,
                    reason: reasonDoc.reason,
                    markedBy: reasonDoc.markedBy,
                    updatedAt: reasonDoc.updatedAt,
                  }
                : null,
          };
        })
        .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

      const totalClasses = classes.length;
      const unmarkedCount = Math.max(0, totalClasses - markedCount - reasonCount);

      res.json({
        date,
        today,
        academicYear,
        holiday: resolveEffectiveHoliday(date, holiday),
        summary: {
          totalClasses,
          markedCount,
          reasonCount,
          unmarkedCount,
        },
        classes,
      });
    } catch (err) {
      console.error('Get calendar day error:', err);
      res.status(500).json({ error: 'Failed to load calendar day details' });
    }
  }

  async assignBulkClassReasons(req: AuthRequest, res: Response): Promise<void> {
    try {
      void ClassTemplate;
      const actor = req.user!;
      const body = req.body as z.infer<typeof BulkClassReasonSchema>;
      const uniqueIds = Array.from(new Set(body.academicClassIds));

      if (actor.role === 'TEACHER' && uniqueIds.length > 1) {
        res.status(403).json({
          error: 'Only Coordinators can assign reasons to multiple classes at once.',
        });
        return;
      }

      const objIds = uniqueIds.map((id) => new Types.ObjectId(id));
      const activeClasses = await AcademicClass.find({
        _id: { $in: objIds },
        isActive: true,
      })
        .populate('templateId')
        .lean();

      if (activeClasses.length === 0) {
        res.status(404).json({ error: 'No matching active classes found' });
        return;
      }

      const existingRecords = await AttendanceRecord.find({
        academicClassId: { $in: activeClasses.map((c) => c._id) },
        date: body.date,
      })
        .select('academicClassId')
        .lean();

      const markedSet = new Set(existingRecords.map((r) => r.academicClassId.toString()));
      const eligible = activeClasses.filter((c) => !markedSet.has(c._id.toString()));
      const skippedMarked = activeClasses.filter((c) => markedSet.has(c._id.toString()));

      if (eligible.length === 0) {
        res.status(409).json({
          error: 'All selected classes already have attendance marked for this date.',
        });
        return;
      }

      const actorName = await resolveActorName(actor);
      const markedBy = {
        userId: new Types.ObjectId(actor.userId),
        cpId: actor.cpId,
        name: actorName,
        role: actor.role,
      };

      const ops = eligible.map((cls) => {
        const template = cls.templateId as unknown as IClassTemplate | undefined;
        const className = formatClassName(template, cls.section);
        return {
          updateOne: {
            filter: { academicClassId: cls._id, date: body.date },
            update: {
              $set: {
                className,
                academicYear: cls.academicYear,
                kind: body.kind,
                reason: body.reason,
                markedBy,
              },
            },
            upsert: true,
          },
        };
      });

      await AttendanceClassReason.bulkWrite(ops);

      const assignedClassNames = eligible.map((cls) =>
        formatClassName(cls.templateId as unknown as IClassTemplate | undefined, cls.section)
      );
      const skippedClassNames = skippedMarked.map((cls) =>
        formatClassName(cls.templateId as unknown as IClassTemplate | undefined, cls.section)
      );

      await logAudit({
        actorCpId: actor.cpId,
        actorRole: actor.role,
        action: 'CLASS_REASONS_ASSIGNED',
        entityType: 'AttendanceClassReason',
        entityId: body.date,
        metadata: {
          date: body.date,
          kind: body.kind,
          reason: body.reason,
          assignedCount: eligible.length,
          skippedMarkedCount: skippedMarked.length,
          assignedClassNames,
        },
        ipAddress: req.ip,
      });

      res.json({
        message: `Assigned reason to ${eligible.length} class${eligible.length === 1 ? '' : 'es'}`,
        assignedCount: eligible.length,
        skippedMarkedCount: skippedMarked.length,
        skippedClassNames,
        assignedClassIds: eligible.map((c) => c._id.toString()),
      });
    } catch (err) {
      console.error('Assign bulk class reasons error:', err);
      res.status(500).json({ error: 'Failed to assign reasons to selected classes' });
    }
  }

  async clearClassReasons(req: AuthRequest, res: Response): Promise<void> {
    try {
      const actor = req.user!;
      const body = req.body as z.infer<typeof ClearClassReasonSchema>;
      const uniqueIds = Array.from(new Set(body.academicClassIds));

      if (actor.role === 'TEACHER' && uniqueIds.length > 1) {
        res.status(403).json({
          error: 'Only Coordinators can clear reasons for multiple classes at once.',
        });
        return;
      }

      const objIds = uniqueIds.map((id) => new Types.ObjectId(id));
      const result = await AttendanceClassReason.deleteMany({
        date: body.date,
        academicClassId: { $in: objIds },
      });

      await logAudit({
        actorCpId: actor.cpId,
        actorRole: actor.role,
        action: 'CLASS_REASONS_CLEARED',
        entityType: 'AttendanceClassReason',
        entityId: body.date,
        metadata: {
          date: body.date,
          classCount: uniqueIds.length,
          deletedCount: result.deletedCount,
        },
        ipAddress: req.ip,
      });

      res.json({
        message: 'Class reason(s) removed',
        clearedCount: result.deletedCount || 0,
      });
    } catch (err) {
      console.error('Clear class reasons error:', err);
      res.status(500).json({ error: 'Failed to clear class reasons' });
    }
  }

  async getHolidays(req: AuthRequest, res: Response): Promise<void> {
    try {
      const month = typeof req.query.month === 'string' && /^\d{4}-\d{2}$/.test(req.query.month)
        ? req.query.month
        : null;
      const filter = month
        ? { date: { $regex: `^${month}-` } }
        : { isWorkingDayOverride: { $ne: true } };
      const holidays = await AttendanceHoliday.find(filter).sort({ date: 1 }).lean();
      res.json({
        holidays: month
          ? mergeHolidaysForMonth(month, holidays)
          : holidays.map((h) => ({
              date: h.date,
              kind: h.kind || 'OTHER',
              title: h.title,
              note: h.note || '',
            })),
      });
    } catch (err) {
      console.error('Get holidays error:', err);
      res.status(500).json({ error: 'Failed to load holidays' });
    }
  }

  async setHoliday(req: AuthRequest, res: Response): Promise<void> {
    try {
      const { date, kind, title, note } = req.body as z.infer<typeof SetHolidaySchema>;
      const holiday = await AttendanceHoliday.findOneAndUpdate(
        { date },
        {
          $set: {
            kind,
            title,
            note: note || undefined,
            isWorkingDayOverride: false,
            updatedByCpId: req.user!.cpId,
          },
          $setOnInsert: {
            createdByCpId: req.user!.cpId,
          },
        },
        { new: true, upsert: true }
      );

      await logAudit({
        actorCpId: req.user!.cpId,
        actorRole: req.user!.role,
        action: 'HOLIDAY_SET',
        entityType: 'AttendanceHoliday',
        entityId: date,
        metadata: { date, kind, title, note },
        ipAddress: req.ip,
      });

      res.json({
        holiday: {
          date: holiday.date,
          kind: holiday.kind || kind,
          title: holiday.title,
          note: holiday.note || '',
          isDefault: false,
        },
      });
    } catch (err) {
      console.error('Set holiday error:', err);
      res.status(500).json({ error: 'Failed to save holiday' });
    }
  }

  async deleteHoliday(req: AuthRequest, res: Response): Promise<void> {
    try {
      const date = String(req.params.date);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        res.status(400).json({ error: 'Invalid date format (expected YYYY-MM-DD)' });
        return;
      }

      // Sundays default to WEEKLY_OFF, so record a working-day override instead of deleting
      // so the Sunday does not immediately reappear as a holiday on the next load.
      if (isSundayDate(date)) {
        await AttendanceHoliday.findOneAndUpdate(
          { date },
          {
            $set: {
              kind: 'OTHER',
              title: 'Working Sunday',
              note: '',
              isWorkingDayOverride: true,
              updatedByCpId: req.user!.cpId,
            },
            $setOnInsert: {
              createdByCpId: req.user!.cpId,
            },
          },
          { upsert: true }
        );
      } else {
        await AttendanceHoliday.deleteOne({ date });
      }

      await logAudit({
        actorCpId: req.user!.cpId,
        actorRole: req.user!.role,
        action: 'HOLIDAY_REMOVED',
        entityType: 'AttendanceHoliday',
        entityId: date,
        metadata: { isSundayOverride: isSundayDate(date) },
        ipAddress: req.ip,
      });

      res.json({ message: 'Holiday removed' });
    } catch (err) {
      console.error('Delete holiday error:', err);
      res.status(500).json({ error: 'Failed to delete holiday' });
    }
  }

  async getStudentHistory(req: AuthRequest, res: Response): Promise<void> {
    try {
      void ClassTemplate;
      const studentId = String(req.params.studentId);
      if (!Types.ObjectId.isValid(studentId)) {
        res.status(400).json({ error: 'Invalid studentId' });
        return;
      }

      const objId = new Types.ObjectId(studentId);
      const [student, enrollments, records] = await Promise.all([
        FinanceStudent.findById(objId)
          .select('admissionNumber firstName lastName phone whatsappNumber fatherName status')
          .lean(),
        Enrollment.find({ studentId: objId, status: 'ONGOING' })
          .populate({ path: 'academicClassId', populate: { path: 'templateId' } })
          .lean(),
        AttendanceRecord.find({ 'entries.studentId': objId })
          .select('className date sessionLabel entries markedBy')
          .sort({ date: -1 })
          .limit(365)
          .lean(),
      ]);

      if (!student) {
        res.status(404).json({ error: 'Student not found' });
        return;
      }

      const classes = Array.from(
        new Set(
          enrollments
            .map((enr) => {
              const cls = enr.academicClassId as unknown as {
                section?: string;
                templateId?: IClassTemplate;
              } | null;
              return cls?.section ? formatClassName(cls.templateId, cls.section) : '';
            })
            .filter(Boolean)
        )
      );

      const history = records.map((rec) => {
        const entry = rec.entries.find((e) => e.studentId.toString() === studentId);
        return {
          recordId: rec._id.toString(),
          date: rec.date,
          className: rec.className,
          sessionLabel: rec.sessionLabel,
          status: entry?.status || 'PRESENT',
          note: entry?.note || '',
          markedBy: rec.markedBy.name,
        };
      });

      const summary = computeSummary(history.map((h) => ({ status: h.status })));

      res.json({
        student: {
          studentId: student._id.toString(),
          admissionNumber: student.admissionNumber,
          name: `${student.firstName} ${student.lastName}`.trim(),
          phone: student.phone,
          whatsappNumber: student.whatsappNumber,
          fatherName: student.fatherName,
          status: student.status,
          classes,
        },
        summary,
        history,
      });
    } catch (err) {
      console.error('Student history error:', err);
      res.status(500).json({ error: 'Failed to fetch student attendance history' });
    }
  }

  async downloadStudentAbsentA5Pdf(req: AuthRequest, res: Response): Promise<void> {
    try {
      void ClassTemplate;
      const studentId = String(req.params.studentId);
      if (!Types.ObjectId.isValid(studentId)) {
        res.status(400).json({ error: 'Invalid studentId' });
        return;
      }

      const objId = new Types.ObjectId(studentId);
      const [student, enrollments, records] = await Promise.all([
        FinanceStudent.findById(objId)
          .select('admissionNumber firstName lastName phone whatsappNumber fatherName')
          .lean(),
        Enrollment.find({ studentId: objId, status: 'ONGOING' })
          .populate({ path: 'academicClassId', populate: { path: 'templateId' } })
          .lean(),
        AttendanceRecord.find({ 'entries.studentId': objId })
          .select('className date sessionLabel entries markedBy')
          .sort({ date: -1 })
          .lean(),
      ]);

      if (!student) {
        res.status(404).json({ error: 'Student not found' });
        return;
      }

      const classes = Array.from(
        new Set(
          enrollments
            .map((enr) => {
              const cls = enr.academicClassId as unknown as {
                section?: string;
                templateId?: IClassTemplate;
              } | null;
              return cls?.section ? formatClassName(cls.templateId, cls.section) : '';
            })
            .filter(Boolean)
        )
      );

      const allStatuses: Array<{ status: AttendanceStatus }> = [];
      const absences: Array<{
        date: string;
        className: string;
        sessionLabel: string;
        markedBy: string;
        note?: string;
      }> = [];

      for (const rec of records) {
        const entry = rec.entries.find((e) => e.studentId.toString() === studentId);
        if (!entry) continue;
        allStatuses.push({ status: entry.status });
        if (entry.status === 'ABSENT') {
          absences.push({
            date: rec.date,
            className: rec.className,
            sessionLabel: rec.sessionLabel,
            markedBy: rec.markedBy.name,
            note: entry.note,
          });
        }
      }

      const summary = computeSummary(allStatuses);
      const pdfBuffer = await generateStudentAbsentA5Pdf({
        student: {
          name: `${student.firstName} ${student.lastName}`.trim(),
          admissionNumber: student.admissionNumber,
          fatherName: student.fatherName,
          phone: student.phone,
          whatsappNumber: student.whatsappNumber,
          classes,
        },
        summary,
        absences,
      });

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="Absences_${student.admissionNumber}_A5.pdf"`
      );
      res.send(pdfBuffer);
    } catch (err) {
      console.error('Download student absent A5 PDF error:', err);
      res.status(500).json({ error: 'Failed to generate A5 absence report' });
    }
  }
}

export const attendanceController = new AttendanceController();
