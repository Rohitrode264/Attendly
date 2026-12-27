import crypto from 'crypto';
import { Request, Response } from 'express';
import { Types } from 'mongoose';
import { z } from 'zod';
import { AuthRequest } from '../middlewares/auth.middleware';
import { AttendanceRecord, AttendanceStatus } from '../models/AttendanceRecord.model';
import { AttendanceHoliday } from '../models/Holiday.model';
import { ParentAccess } from '../models/ParentAccess.model';
import { AttendanceUser } from '../models/User.model';
import { IAcademicClass } from '../models/finance/AcademicClass.model';
import { ClassTemplate, IClassTemplate } from '../models/finance/ClassTemplate.model';
import { Enrollment } from '../models/finance/Enrollment.model';
import { FinanceStudent } from '../models/finance/Student.model';
import { getSundaysInRange, mergeHolidaysForDates } from '../services/holiday.service';
import {
  createParentLinkToken,
  parseParentLinkToken,
  verifyParentLinkToken,
} from '../services/parentLink.service';
import { generateStudentAbsentA5Pdf } from '../services/pdf.service';
import { computeSummary } from './attendance.controller';
import { formatClassName } from './class.controller';

export const UpdateParentAccessSchema = z.object({
  enabled: z.boolean().optional(),
  regenerate: z.boolean().optional(),
});

export const VerifyParentLookupSchema = z.object({
  mobile: z.string().trim().min(10, 'Enter a valid 10-digit parent mobile number').max(20),
});

const UNIFORM_LOOKUP_ERROR =
  "No students found linked to this phone number. Please check the father's or mother's mobile number registered at admission.";

/**
 * Extracts normalized 10-digit Indian mobile number (strips +91, spaces, hyphens, leading 0).
 */
export function normalizeIndianMobile(raw?: string | null): string | null {
  if (!raw) return null;
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 10) return digits;
  if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1);
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  if (digits.length === 13 && digits.startsWith('091')) return digits.slice(3);
  return null;
}

/**
 * Builds a safe exact-match regex for a verified 10-digit mobile number so DB records
 * stored with "+91", leading "0", spaces, or hyphens still match reliably.
 */
function buildMobileMatchRegex(normalized10Digits: string): RegExp {
  const flexibleDigits = normalized10Digits.split('').join('[\\s-]*');
  return new RegExp(`^(?:\\+?91|0)?[\\s-]*${flexibleDigits}$`);
}

function timingSafePhoneMatch(
  inputDigits: string,
  candidates: Array<string | undefined | null>
): boolean {
  const inputBuf = Buffer.from(inputDigits, 'utf8');
  let matched = false;
  let compared = 0;

  for (const rawCandidate of candidates) {
    const candidateDigits = normalizeIndianMobile(rawCandidate);
    if (!candidateDigits || candidateDigits.length !== inputBuf.length) continue;
    compared += 1;
    if (crypto.timingSafeEqual(inputBuf, Buffer.from(candidateDigits, 'utf8'))) {
      matched = true;
    }
  }

  if (compared === 0) {
    crypto.timingSafeEqual(inputBuf, Buffer.alloc(inputBuf.length));
  }
  return matched;
}

/**
 * Parses end year of an academic year label like "2024-25" or "2024-2025".
 * Used ONLY as a fallback when a class document has no explicit `expiresAt` date.
 */
function parseAcademicYearEndYear(academicYear?: string | null): number | null {
  if (!academicYear) return null;
  const match = academicYear.trim().match(/^(\d{4})-(\d{2,4})$/);
  if (!match) return null;
  const startYear = Number(match[1]);
  const endPart = match[2];
  if (endPart.length === 4) return Number(endPart);
  const century = Math.floor(startYear / 100) * 100;
  let endYear = century + Number(endPart);
  if (endYear < startYear) endYear += 100;
  return endYear;
}

/**
 * Determines whether a single class enrollment has reached academic year expiration.
 * Uses Finance's authoritative `expiresAt` / `accountsClosure` / `isActive` / enrollment status
 * first, falling back to May 31 of the academic year's end year only if `expiresAt` is absent.
 */
export function isEnrollmentExpired(params: {
  enrollmentStatus: string;
  academicYear: string;
  isActive?: boolean;
  expiresAt?: Date | string | null;
  accountsClosure?: { closedAt?: Date | string } | null;
  now?: Date;
}): { expired: boolean; reason: string | null; expiresAtIso: string | null } {
  const now = params.now ?? new Date();
  const expiresAtDate = params.expiresAt ? new Date(params.expiresAt) : null;
  const validExpiresAt =
    expiresAtDate && !Number.isNaN(expiresAtDate.getTime()) ? expiresAtDate : null;
  const expiresAtIso = validExpiresAt ? validExpiresAt.toISOString() : null;

  if (params.enrollmentStatus === 'CANCELLED') {
    return { expired: true, reason: 'Enrollment cancelled', expiresAtIso };
  }
  if (params.enrollmentStatus === 'COMPLETED') {
    return { expired: true, reason: 'Academic year completed', expiresAtIso };
  }
  if (params.accountsClosure?.closedAt) {
    return { expired: true, reason: 'Academic year closed', expiresAtIso };
  }
  if (params.isActive === false) {
    return { expired: true, reason: 'Class inactive', expiresAtIso };
  }
  if (validExpiresAt && validExpiresAt.getTime() < now.getTime()) {
    return { expired: true, reason: 'Academic year expired', expiresAtIso };
  }

  // Fallback for legacy classes created without explicit expiresAt
  if (!validExpiresAt) {
    const endYear = parseAcademicYearEndYear(params.academicYear);
    if (endYear !== null) {
      // Standard Indian academic year ends May 31 of endYear (23:59:59.999 IST = 18:29:59.999 UTC)
      const fallbackEndMs = Date.UTC(endYear, 4, 31, 18, 29, 59, 999);
      if (now.getTime() > fallbackEndMs) {
        return { expired: true, reason: `AY ${params.academicYear} ended`, expiresAtIso: null };
      }
    }
  }

  return { expired: false, reason: null, expiresAtIso };
}

export interface ParentEnrollmentDetail {
  className: string;
  academicYear: string;
  status: string;
  isExpired: boolean;
  expiredReason: string | null;
  expiresAt: string | null;
}

export function evaluateStudentAcademicStatus(params: {
  studentStatus: string;
  enrollments: ParentEnrollmentDetail[];
}): {
  isExpired: boolean;
  academicStatus: 'ACTIVE' | 'EXPIRED' | 'DROPPED';
  academicLabel: string;
  activeClasses: string[];
  expiredClasses: string[];
  primaryAcademicYear: string;
} {
  const activeEnrollments = params.enrollments.filter((e) => !e.isExpired);
  const expiredEnrollments = params.enrollments.filter((e) => e.isExpired);

  const activeClasses = Array.from(new Set(activeEnrollments.map((e) => e.className)));
  const expiredClasses = Array.from(new Set(expiredEnrollments.map((e) => e.className)));

  const sortedYears = Array.from(
    new Set(params.enrollments.map((e) => e.academicYear).filter(Boolean))
  ).sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));

  const primaryAcademicYear =
    activeEnrollments[0]?.academicYear || sortedYears[0] || '';

  if (params.studentStatus === 'DROPPED') {
    return {
      isExpired: true,
      academicStatus: 'DROPPED',
      academicLabel: 'Inactive / Discontinued',
      activeClasses,
      expiredClasses,
      primaryAcademicYear,
    };
  }

  if (params.studentStatus === 'PASSED_OUT') {
    return {
      isExpired: true,
      academicStatus: 'EXPIRED',
      academicLabel: primaryAcademicYear
        ? `Passed Out • AY ${primaryAcademicYear}`
        : 'Passed Out',
      activeClasses,
      expiredClasses,
      primaryAcademicYear,
    };
  }

  if (params.enrollments.length > 0 && activeEnrollments.length === 0) {
    return {
      isExpired: true,
      academicStatus: 'EXPIRED',
      academicLabel: primaryAcademicYear
        ? `Academic Year Ended • AY ${primaryAcademicYear}`
        : 'Academic Year Ended',
      activeClasses,
      expiredClasses,
      primaryAcademicYear,
    };
  }

  return {
    isExpired: false,
    academicStatus: 'ACTIVE',
    academicLabel: primaryAcademicYear ? `AY ${primaryAcademicYear}` : 'Active',
    activeClasses,
    expiredClasses,
    primaryAcademicYear,
  };
}

async function loadStudentEnrollmentDetails(
  studentObjIds: Types.ObjectId[]
): Promise<Map<string, ParentEnrollmentDetail[]>> {
  void ClassTemplate;
  const map = new Map<string, ParentEnrollmentDetail[]>();
  if (studentObjIds.length === 0) return map;

  const enrollments = await Enrollment.find({ studentId: { $in: studentObjIds } })
    .populate({ path: 'academicClassId', populate: { path: 'templateId' } })
    .lean();

  const now = new Date();
  for (const enr of enrollments) {
    const sid = enr.studentId.toString();
    const cls = enr.academicClassId as unknown as (IAcademicClass & {
      templateId?: IClassTemplate;
    }) | null;
    if (!cls) continue;

    const year = cls.academicYear || enr.academicYear || '';
    const check = isEnrollmentExpired({
      enrollmentStatus: enr.status,
      academicYear: year,
      isActive: cls.isActive,
      expiresAt: cls.expiresAt ?? null,
      accountsClosure: cls.accountsClosure ?? null,
      now,
    });

    const list = map.get(sid) || [];
    list.push({
      className: formatClassName(cls.templateId, cls.section),
      academicYear: year,
      status: enr.status,
      isExpired: check.expired,
      expiredReason: check.reason,
      expiresAt: check.expiresAtIso,
    });
    map.set(sid, list);
  }

  // Sort active enrollments first, newest academic year first
  for (const [sid, list] of map.entries()) {
    list.sort((a, b) => {
      if (a.isExpired !== b.isExpired) return a.isExpired ? 1 : -1;
      return b.academicYear.localeCompare(a.academicYear, undefined, { numeric: true });
    });
    map.set(sid, list);
  }

  return map;
}

type ResolveResult =
  | { ok: false; status: number; code: string; error: string }
  | {
      ok: true;
      studentObjId: Types.ObjectId;
      student: {
        admissionNumber: string;
        firstName: string;
        lastName: string;
        status: string;
      };
    };

async function resolveAuthorizedStudent(rawToken: string): Promise<ResolveResult> {
  const parsed = parseParentLinkToken(rawToken);
  if (!parsed) {
    return {
      ok: false,
      status: 404,
      code: 'INVALID_LINK',
      error: 'Invalid access token. Please sign in with the registered parent phone number.',
    };
  }

  const studentObjId = new Types.ObjectId(parsed.studentId);
  const access = await ParentAccess.findOne({ studentId: studentObjId }).lean();
  const activeVersion = access?.version ?? 1;
  const enabled = access?.enabled ?? true;

  const verifiedId = verifyParentLinkToken(rawToken, activeVersion);
  if (!verifiedId) {
    return {
      ok: false,
      status: 403,
      code: 'LINK_REVOKED',
      error:
        'Saved access on this device was reset by New Career Point. Please sign in again with your registered mobile number.',
    };
  }

  if (!enabled) {
    return {
      ok: false,
      status: 403,
      code: 'ACCESS_PAUSED',
      error: 'Parent access is currently paused for this student. Please contact New Career Point.',
    };
  }

  // Strictly minimal projection — never queries phone, email, address, or fee fields.
  const student = await FinanceStudent.findById(studentObjId)
    .select('admissionNumber firstName lastName status')
    .lean();

  if (!student) {
    return {
      ok: false,
      status: 404,
      code: 'STUDENT_NOT_FOUND',
      error: 'Student record was not found.',
    };
  }

  return { ok: true, studentObjId, student };
}

export class ParentController {
  /**
   * Coordinator-only: retrieves the student's current revocable parent access metadata.
   */
  async getStudentParentLink(req: AuthRequest, res: Response): Promise<void> {
    try {
      const studentId = String(req.params.studentId);
      if (!Types.ObjectId.isValid(studentId)) {
        res.status(400).json({ error: 'Invalid studentId' });
        return;
      }

      const studentObjId = new Types.ObjectId(studentId);
      const [exists, access] = await Promise.all([
        FinanceStudent.exists({ _id: studentObjId }),
        ParentAccess.findOne({ studentId: studentObjId }).lean(),
      ]);

      if (!exists) {
        res.status(404).json({ error: 'Student not found' });
        return;
      }

      const version = access?.version ?? 1;
      const enabled = access?.enabled ?? true;
      const token = createParentLinkToken(studentId, version);

      res.setHeader('Cache-Control', 'private, no-store');
      res.json({
        studentId,
        enabled,
        version,
        token,
        viewCount: access?.viewCount ?? 0,
        lastViewedAt: access?.lastViewedAt ?? null,
      });
    } catch (err) {
      console.error('Get parent link error:', err);
      res.status(500).json({ error: 'Failed to load parent access details' });
    }
  }

  /**
   * Coordinator-only: pause/resume parent access OR rotate version to sign out saved devices.
   */
  async updateStudentParentLink(req: AuthRequest, res: Response): Promise<void> {
    try {
      const studentId = String(req.params.studentId);
      if (!Types.ObjectId.isValid(studentId)) {
        res.status(400).json({ error: 'Invalid studentId' });
        return;
      }

      const parsed = req.body as z.infer<typeof UpdateParentAccessSchema>;
      const studentObjId = new Types.ObjectId(studentId);
      const exists = await FinanceStudent.exists({ _id: studentObjId });
      if (!exists) {
        res.status(404).json({ error: 'Student not found' });
        return;
      }

      const actor = req.user?.userId
        ? await AttendanceUser.findById(req.user.userId).select('name cpId').lean()
        : null;

      let access = await ParentAccess.findOne({ studentId: studentObjId });
      if (!access) {
        access = new ParentAccess({
          studentId: studentObjId,
          enabled: true,
          version: 1,
          viewCount: 0,
        });
      }

      if (typeof parsed.enabled === 'boolean') {
        access.enabled = parsed.enabled;
      }
      if (parsed.regenerate) {
        access.version += 1;
      }
      if (actor) {
        access.updatedBy = {
          userId: req.user?.userId ? new Types.ObjectId(req.user.userId) : undefined,
          cpId: actor.cpId,
          name: actor.name,
        };
      }

      await access.save();
      const token = createParentLinkToken(studentId, access.version);

      res.setHeader('Cache-Control', 'private, no-store');
      res.json({
        studentId,
        enabled: access.enabled,
        version: access.version,
        token,
        viewCount: access.viewCount,
        lastViewedAt: access.lastViewedAt ?? null,
      });
    } catch (err) {
      console.error('Update parent link error:', err);
      res.status(500).json({ error: 'Failed to update parent access' });
    }
  }

  /**
   * Public phone-only zero-OTP parent sign-in:
   * Matches father's, mother's, WhatsApp, or alternate phone number against all students
   * and returns ALL linked children separated clearly into active vs expired academic years.
   */
  async verifyParentLookup(req: Request, res: Response): Promise<void> {
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    try {
      const body = req.body as z.infer<typeof VerifyParentLookupSchema>;
      const inputMobile = normalizeIndianMobile(body.mobile);

      if (!inputMobile) {
        res.status(400).json({ error: 'Please enter a valid 10-digit mobile number.' });
        return;
      }

      const phoneRegex = buildMobileMatchRegex(inputMobile);

      const candidates = await FinanceStudent.find({
        $or: [
          { phone: phoneRegex },
          { motherPhone: phoneRegex },
          { whatsappNumber: phoneRegex },
          { alternatePhone: phoneRegex },
        ],
      })
        .select('admissionNumber firstName lastName phone motherPhone whatsappNumber alternatePhone status')
        .lean();

      // Double-verify normalized 10-digit equality in constant time
      const matchedStudents = candidates.filter((stu) =>
        timingSafePhoneMatch(inputMobile, [
          stu.phone,
          stu.motherPhone,
          stu.whatsappNumber,
          stu.alternatePhone,
        ])
      );

      if (matchedStudents.length === 0) {
        timingSafePhoneMatch(inputMobile, []);
        res.status(404).json({ error: UNIFORM_LOOKUP_ERROR });
        return;
      }

      const studentIds = matchedStudents.map((s) => s._id);
      const [accessDocs, enrollmentMap, statsAgg] = await Promise.all([
        ParentAccess.find({ studentId: { $in: studentIds } }).lean(),
        loadStudentEnrollmentDetails(studentIds),
        AttendanceRecord.aggregate<{
          _id: Types.ObjectId;
          total: number;
          absent: number;
        }>([
          { $match: { 'entries.studentId': { $in: studentIds } } },
          { $unwind: '$entries' },
          { $match: { 'entries.studentId': { $in: studentIds } } },
          {
            $group: {
              _id: '$entries.studentId',
              total: { $sum: 1 },
              absent: {
                $sum: { $cond: [{ $eq: ['$entries.status', 'ABSENT'] }, 1, 0] },
              },
            },
          },
        ]),
      ]);

      const accessMap = new Map(accessDocs.map((a) => [a.studentId.toString(), a]));
      const statsMap = new Map(statsAgg.map((s) => [s._id.toString(), s]));

      const children = matchedStudents.map((stu) => {
        const sid = stu._id.toString();
        const access = accessMap.get(sid);
        const enabled = access?.enabled ?? true;
        const version = access?.version ?? 1;
        const enrollments = enrollmentMap.get(sid) || [];
        const academic = evaluateStudentAcademicStatus({
          studentStatus: stu.status,
          enrollments,
        });
        const agg = statsMap.get(sid);
        const total = agg?.total ?? 0;
        const absent = agg?.absent ?? 0;
        const present = Math.max(0, total - absent);
        const attendanceRate = total > 0 ? Math.round((present / total) * 1000) / 10 : 0;

        // Identify cleanly which parent number matched (without echoing raw phone numbers)
        const matchedVia: Array<'FATHER' | 'MOTHER'> = [];
        if (timingSafePhoneMatch(inputMobile, [stu.phone, stu.whatsappNumber, stu.alternatePhone])) {
          matchedVia.push('FATHER');
        }
        if (timingSafePhoneMatch(inputMobile, [stu.motherPhone])) {
          matchedVia.push('MOTHER');
        }

        return {
          token: enabled ? createParentLinkToken(sid, version) : null,
          accessPaused: !enabled,
          admissionNumber: stu.admissionNumber,
          name: `${stu.firstName} ${stu.lastName}`.trim(),
          classes: academic.activeClasses.length > 0 ? academic.activeClasses : academic.expiredClasses,
          activeClasses: academic.activeClasses,
          expiredClasses: academic.expiredClasses,
          academicYear: academic.primaryAcademicYear,
          academicStatus: academic.academicStatus,
          academicLabel: academic.academicLabel,
          isExpired: academic.isExpired,
          matchedVia,
          stats: {
            total,
            present,
            absent,
            attendanceRate,
          },
        };
      });

      // Active students first, then expired/archived students, alphabetically inside each group
      children.sort((a, b) => {
        if (a.isExpired !== b.isExpired) return a.isExpired ? 1 : -1;
        return a.name.localeCompare(b.name);
      });

      res.json({
        totalMatched: children.length,
        activeCount: children.filter((c) => !c.isExpired).length,
        expiredCount: children.filter((c) => c.isExpired).length,
        students: children,
      });
    } catch (err) {
      console.error('Parent verify lookup error:', err);
      res.status(500).json({ error: 'Unable to look up students right now. Please try again.' });
    }
  }

  /**
   * Public read-only endpoint: returns strictly scoped attendance info for one child,
   * including active vs expired/completed class metadata.
   */
  async getPublicStudentView(req: Request, res: Response): Promise<void> {
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    try {
      const resolved = await resolveAuthorizedStudent(String(req.params.token));
      if (!resolved.ok) {
        res.status(resolved.status).json({ code: resolved.code, error: resolved.error });
        return;
      }

      const { studentObjId, student } = resolved;
      const studentIdStr = studentObjId.toString();

      const [enrollmentMap, records, holidays] = await Promise.all([
        loadStudentEnrollmentDetails([studentObjId]),
        AttendanceRecord.find({ 'entries.studentId': studentObjId })
          .select('className date sessionLabel entries')
          .sort({ date: -1 })
          .limit(365)
          .lean(),
        AttendanceHoliday.find({})
          .select('date kind title isWorkingDayOverride')
          .sort({ date: -1 })
          .limit(365)
          .lean(),
      ]);

      const enrollments = enrollmentMap.get(studentIdStr) || [];
      const academic = evaluateStudentAcademicStatus({
        studentStatus: student.status,
        enrollments,
      });

      // Track lightweight view telemetry asynchronously (never fails the parent view).
      ParentAccess.findOneAndUpdate(
        { studentId: studentObjId },
        {
          $inc: { viewCount: 1 },
          $set: { lastViewedAt: new Date() },
          $setOnInsert: { enabled: true, version: 1 },
        },
        { upsert: true }
      ).catch(() => {});

      const history = records.map((rec) => {
        const entry = rec.entries.find((e) => e.studentId.toString() === studentIdStr);
        const rawStatus: AttendanceStatus = entry?.status || 'PRESENT';
        return {
          date: rec.date,
          className: rec.className,
          sessionLabel: rec.sessionLabel,
          status: rawStatus === 'ABSENT' ? ('ABSENT' as const) : ('PRESENT' as const),
        };
      });

      const summary = computeSummary(history.map((h) => ({ status: h.status })));

      // Include every Sunday across the past year and next 60 days so Parent calendars
      // always display default Sunday holidays alongside explicit institute holidays.
      const nowMs = Date.now();
      const rangeStart = new Date(nowMs - 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
      const rangeEnd = new Date(nowMs + 60 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
      const effectiveHolidays = mergeHolidaysForDates(
        getSundaysInRange(rangeStart, rangeEnd),
        holidays
      );

      res.json({
        student: {
          admissionNumber: student.admissionNumber,
          name: `${student.firstName} ${student.lastName}`.trim(),
          status: student.status,
          classes:
            academic.activeClasses.length > 0 ? academic.activeClasses : academic.expiredClasses,
          activeClasses: academic.activeClasses,
          expiredClasses: academic.expiredClasses,
          isExpired: academic.isExpired,
          academicStatus: academic.academicStatus,
          academicLabel: academic.academicLabel,
          academicYear: academic.primaryAcademicYear,
          enrollments,
        },
        summary: {
          total: summary.total,
          present: summary.present,
          absent: summary.absent,
          attendanceRate: summary.attendanceRate,
        },
        history,
        holidays: effectiveHolidays.map((h) => ({
          date: h.date,
          kind: h.kind,
          title: h.title,
        })),
      });
    } catch (err) {
      console.error('Public parent view error:', err);
      res.status(500).json({ error: 'Unable to load attendance right now. Please try again.' });
    }
  }

  /**
   * Public read-only endpoint: downloads child's A5 absences-only PDF with private fields omitted.
   */
  async downloadPublicAbsentA5Pdf(req: Request, res: Response): Promise<void> {
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    try {
      const resolved = await resolveAuthorizedStudent(String(req.params.token));
      if (!resolved.ok) {
        res.status(resolved.status).json({ code: resolved.code, error: resolved.error });
        return;
      }

      const { studentObjId, student } = resolved;
      const studentIdStr = studentObjId.toString();

      const [enrollmentMap, records] = await Promise.all([
        loadStudentEnrollmentDetails([studentObjId]),
        AttendanceRecord.find({ 'entries.studentId': studentObjId })
          .select('className date sessionLabel entries')
          .sort({ date: -1 })
          .lean(),
      ]);

      const enrollments = enrollmentMap.get(studentIdStr) || [];
      const classes = Array.from(new Set(enrollments.map((e) => e.className)));

      const allStatuses: Array<{ status: AttendanceStatus }> = [];
      const absences: Array<{
        date: string;
        className: string;
        sessionLabel: string;
        markedBy: string;
      }> = [];

      for (const rec of records) {
        const entry = rec.entries.find((e) => e.studentId.toString() === studentIdStr);
        if (!entry) continue;
        const normalized: AttendanceStatus = entry.status === 'ABSENT' ? 'ABSENT' : 'PRESENT';
        allStatuses.push({ status: normalized });
        if (normalized === 'ABSENT') {
          absences.push({
            date: rec.date,
            className: rec.className,
            sessionLabel: rec.sessionLabel,
            markedBy: '',
          });
        }
      }

      const summary = computeSummary(allStatuses);
      const pdfBuffer = await generateStudentAbsentA5Pdf({
        hidePrivateDetails: true,
        student: {
          name: `${student.firstName} ${student.lastName}`.trim(),
          admissionNumber: student.admissionNumber,
          classes,
        },
        summary,
        absences,
      });

      const safeAdm = student.admissionNumber.replace(/[^A-Za-z0-9_-]/g, '');
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="Absences_${safeAdm}_A5.pdf"`);
      res.send(pdfBuffer);
    } catch (err) {
      console.error('Public parent A5 PDF error:', err);
      res.status(500).json({ error: 'Failed to generate absences PDF' });
    }
  }
}

export const parentController = new ParentController();
