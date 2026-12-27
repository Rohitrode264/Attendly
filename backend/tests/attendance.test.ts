import {
  attendanceController,
  buildMonthCalendarDays,
  BulkClassReasonSchema,
  computeSummary,
  SetHolidaySchema,
} from '../src/controllers/attendance.controller';
import { AttendanceAuditLog } from '../src/models/AuditLog.model';
import { AttendanceClassReason } from '../src/models/ClassDayReason.model';
import { AttendanceHoliday } from '../src/models/Holiday.model';
import {
  getSundaysInMonth,
  isSundayDate,
  mergeHolidaysForMonth,
  resolveEffectiveHoliday,
} from '../src/services/holiday.service';
import { AcademicClass } from '../src/models/finance/AcademicClass.model';
import { AttendanceRecord } from '../src/models/AttendanceRecord.model';
import { AttendanceUser } from '../src/models/User.model';
import { authService } from '../src/services/auth.service';
import { emailService } from '../src/services/email.service';
import {
  evaluateStudentAcademicStatus,
  isEnrollmentExpired,
  normalizeIndianMobile,
  parentController,
} from '../src/controllers/parent.controller';
import { Enrollment } from '../src/models/finance/Enrollment.model';
import { ParentAccess } from '../src/models/ParentAccess.model';
import { FinanceStudent } from '../src/models/finance/Student.model';
import {
  createParentLinkToken,
  parseParentLinkToken,
  verifyParentLinkToken,
} from '../src/services/parentLink.service';
import { generateAbsenteePdf, generateStudentAbsentA5Pdf } from '../src/services/pdf.service';
import { Types } from 'mongoose';

describe('Attendance Backend Core Logic', () => {
  test('computeSummary calculates totals and attendance rate accurately', () => {
    const summary = computeSummary([
      { status: 'PRESENT' },
      { status: 'PRESENT' },
      { status: 'LATE' },
      { status: 'ABSENT' },
      { status: 'EXCUSED' },
    ]);

    expect(summary).toEqual({
      total: 5,
      present: 2,
      absent: 1,
      late: 1,
      excused: 1,
      attendanceRate: 60,
    });
  });

  test('authService hashes and verifies passwords via bcrypt and signs JWT tokens', async () => {
    const hash = await authService.hashPassword('SecurePass@2026');
    expect(hash).not.toBe('SecurePass@2026');
    expect(await authService.verifyPassword('SecurePass@2026', hash)).toBe(true);
    expect(await authService.verifyPassword('WrongPass', hash)).toBe(false);

    const token = authService.generateAccessToken({
      userId: '65f000000000000000000001',
      cpId: 'CPC00001',
      role: 'COORDINATOR',
      sessionId: 'sess-123',
    });
    const decoded = authService.verifyAccessToken(token);
    expect(decoded.cpId).toBe('CPC00001');
    expect(decoded.role).toBe('COORDINATOR');
  });

  test('generateAbsenteePdf produces a valid PDF buffer', async () => {
    const mockRecord = new AttendanceRecord({
      academicClassId: new Types.ObjectId(),
      className: '11 SCIENCE (STATE) - A',
      academicYear: '2026-27',
      date: '2026-12-12',
      sessionLabel: 'Daily',
      markedBy: {
        userId: new Types.ObjectId(),
        cpId: 'CPT00001',
        name: 'Prof. Sharma',
        role: 'TEACHER',
      },
      entries: [
        {
          studentId: new Types.ObjectId(),
          admissionNumber: 'CP20260001',
          studentName: 'Aarav Patil',
          phone: '9876543210',
          whatsappNumber: '9876543210',
          fatherName: 'Rajesh Patil',
          status: 'ABSENT',
        },
        {
          studentId: new Types.ObjectId(),
          admissionNumber: 'CP20260002',
          studentName: 'Sneha Kulkarni',
          phone: '9876500000',
          status: 'PRESENT',
        },
      ],
      summary: { total: 2, present: 1, absent: 1, late: 0, excused: 0, attendanceRate: 50 },
      submissionVersion: 1,
    });

    const buf = await generateAbsenteePdf(mockRecord);
    expect(Buffer.isBuffer(buf)).toBe(true);
    expect(buf.slice(0, 4).toString('utf8')).toBe('%PDF');
  });

  test('emailService.sendAbsenteeReport skips email when no students are absent', async () => {
    const id = new Types.ObjectId();
    const findSpy = jest.spyOn(AttendanceRecord, 'findById').mockResolvedValueOnce({
      _id: id,
      entries: [
        { studentId: new Types.ObjectId(), admissionNumber: 'CP1', studentName: 'Student A', phone: '', status: 'PRESENT' },
        { studentId: new Types.ObjectId(), admissionNumber: 'CP2', studentName: 'Student B', phone: '', status: 'LATE' },
      ],
      summary: { total: 2, present: 1, absent: 0, late: 1, excused: 0, attendanceRate: 100 },
    } as never);
    const updateSpy = jest.spyOn(AttendanceRecord, 'updateOne').mockResolvedValueOnce({} as never);
    const recipientSpy = jest.spyOn(emailService, 'resolveCoordinatorRecipients');

    const result = await emailService.sendAbsenteeReport(id.toString());

    expect(result.status).toBe('SKIPPED');
    expect(result.recipients).toEqual([]);
    expect(recipientSpy).not.toHaveBeenCalled();
    expect(updateSpy).toHaveBeenCalledTimes(1);

    findSpy.mockRestore();
    updateSpy.mockRestore();
    recipientSpy.mockRestore();
  });

  test('generateStudentAbsentA5Pdf creates a valid A5 PDF buffer with absences only', async () => {
    const buf = await generateStudentAbsentA5Pdf({
      student: {
        name: 'Aarav Patil',
        admissionNumber: 'CP20260001',
        fatherName: 'Rajesh Patil',
        phone: '9876543210',
        classes: ['9 (CBSE) - A'],
      },
      summary: { total: 10, present: 8, absent: 2, late: 0, attendanceRate: 80 },
      absences: [
        { date: '2026-12-10', className: '9 (CBSE) - A', sessionLabel: 'Daily', markedBy: 'Prof. Sharma' },
        { date: '2026-12-04', className: '9 (CBSE) - A', sessionLabel: 'Daily', markedBy: 'Prof. Sharma' },
      ],
    });

    expect(Buffer.isBuffer(buf)).toBe(true);
    expect(buf.slice(0, 4).toString('utf8')).toBe('%PDF');
  });

  test('buildMonthCalendarDays deduplicates multiple sessions per class and separates marked vs class-reason counts', () => {
    const c1 = new Types.ObjectId().toString();
    const c2 = new Types.ObjectId().toString();
    const c3 = new Types.ObjectId().toString();
    const c4 = new Types.ObjectId().toString();
    const activeSet = new Set([c1, c2, c3, c4]);

    const days = buildMonthCalendarDays({
      totalClasses: 4,
      activeClassIdSet: activeSet,
      records: [
        { academicClassId: c1, date: '2026-12-08' },
        { academicClassId: c1, date: '2026-12-08' }, // duplicate session same class
        { academicClassId: c2, date: '2026-12-08' },
      ],
      reasons: [
        { academicClassId: c2, date: '2026-12-08' }, // overlaps with marked c2 -> should be ignored
        { academicClassId: c3, date: '2026-12-08' }, // lower class holiday
        { academicClassId: c4, date: '2026-12-08' }, // lower class holiday
      ],
      holidays: [
        { date: '2026-12-06', kind: 'WEEKLY_OFF', title: 'Sunday Off', note: 'Weekend' },
      ],
    });

    expect(days).toHaveLength(2);
    expect(days[0]).toEqual({
      date: '2026-12-06',
      markedCount: 0,
      totalClasses: 4,
      reasonCount: 0,
      unmarkedCount: 4,
      holiday: {
        date: '2026-12-06',
        kind: 'WEEKLY_OFF',
        title: 'Sunday Off',
        note: 'Weekend',
      },
    });
    expect(days[1]).toEqual({
      date: '2026-12-08',
      markedCount: 2,
      totalClasses: 4,
      reasonCount: 2,
      unmarkedCount: 0,
      holiday: null,
    });
  });

  test('SetHolidaySchema and BulkClassReasonSchema validate holiday kinds and multi-class reasons', () => {
    const holidayParsed = SetHolidaySchema.safeParse({
      date: '2026-12-01',
      kind: 'PUBLIC_FESTIVAL',
      title: 'Regional Holiday',
    });
    expect(holidayParsed.success).toBe(true);

    const invalidKind = SetHolidaySchema.safeParse({
      date: '2026-12-01',
      kind: 'INVALID_KIND',
      title: 'Test',
    });
    expect(invalidKind.success).toBe(false);

    const bulkParsed = BulkClassReasonSchema.safeParse({
      date: '2026-12-10',
      academicClassIds: [new Types.ObjectId().toString(), new Types.ObjectId().toString()],
      kind: 'CLASS_HOLIDAY',
      reason: 'Holiday for 8th, 9th & 10th classes',
    });
    expect(bulkParsed.success).toBe(true);
  });

  test('assignBulkClassReasons restricts teachers on multi-class bulk and skips marked classes for coordinators', async () => {
    const c8 = new Types.ObjectId();
    const c9 = new Types.ObjectId();
    const c11 = new Types.ObjectId();

    const makeRes = () => {
      const res: { statusCode: number; body: unknown; status: (c: number) => typeof res; json: (b: unknown) => typeof res } = {
        statusCode: 200,
        body: null,
        status(code: number) {
          this.statusCode = code;
          return this;
        },
        json(payload: unknown) {
          this.body = payload;
          return this;
        },
      };
      return res;
    };

    // Teacher cannot assign to > 1 class at once
    const teacherRes = makeRes();
    await attendanceController.assignBulkClassReasons(
      {
        user: { userId: new Types.ObjectId().toString(), cpId: 'CPT00001', role: 'TEACHER', sessionId: 's1' },
        body: {
          date: '2026-12-10',
          academicClassIds: [c8.toString(), c9.toString()],
          kind: 'CLASS_HOLIDAY',
          reason: 'Lower class holiday',
        },
      } as never,
      teacherRes as never
    );
    expect(teacherRes.statusCode).toBe(403);

    // Coordinator assigns to 8th, 9th, 11th where 11th is already marked -> 8th & 9th updated, 11th skipped
    const classFindSpy = jest.spyOn(AcademicClass, 'find').mockReturnValue({
      populate: () => ({
        lean: async () => [
          { _id: c8, academicYear: '2026-27', section: 'A', templateId: { grade: '8', stream: null, board: 'CBSE' } },
          { _id: c9, academicYear: '2026-27', section: 'A', templateId: { grade: '9', stream: null, board: 'CBSE' } },
          { _id: c11, academicYear: '2026-27', section: 'A', templateId: { grade: '11', stream: 'SCI', board: 'STATE' } },
        ],
      }),
    } as never);
    const recFindSpy = jest.spyOn(AttendanceRecord, 'find').mockReturnValue({
      select: () => ({
        lean: async () => [{ academicClassId: c11 }],
      }),
    } as never);
    const userFindSpy = jest.spyOn(AttendanceUser, 'findById').mockReturnValue({
      select: () => ({
        lean: async () => ({ name: 'Lead Coordinator' }),
      }),
    } as never);
    const bulkWriteSpy = jest.spyOn(AttendanceClassReason, 'bulkWrite').mockResolvedValueOnce({} as never);
    const auditSpy = jest.spyOn(AttendanceAuditLog, 'create').mockResolvedValueOnce({} as never);

    const coordRes = makeRes();
    await attendanceController.assignBulkClassReasons(
      {
        user: { userId: new Types.ObjectId().toString(), cpId: 'CPC00001', role: 'COORDINATOR', sessionId: 's2' },
        body: {
          date: '2026-12-10',
          academicClassIds: [c8.toString(), c9.toString(), c11.toString()],
          kind: 'CLASS_HOLIDAY',
          reason: 'Holiday for 8th and 9th',
        },
      } as never,
      coordRes as never
    );

    expect(coordRes.statusCode).toBe(200);
    expect(coordRes.body).toMatchObject({
      assignedCount: 2,
      skippedMarkedCount: 1,
      skippedClassNames: ['11 SCI (STATE) - A'],
    });
    expect(bulkWriteSpy).toHaveBeenCalledTimes(1);

    classFindSpy.mockRestore();
    recFindSpy.mockRestore();
    userFindSpy.mockRestore();
    bulkWriteSpy.mockRestore();
    auditSpy.mockRestore();
  });

  test('parentLink tokens verify in constant time, reject tampering, and revoke on version bump', () => {
    const studentId = new Types.ObjectId().toString();
    const otherStudentId = new Types.ObjectId().toString();

    const v1Token = createParentLinkToken(studentId, 1);
    expect(parseParentLinkToken(v1Token)?.studentId).toBe(studentId.toLowerCase());
    expect(verifyParentLinkToken(v1Token, 1)).toBe(studentId.toLowerCase());

    // Tampered signature must fail
    const [, sig] = v1Token.split('.');
    const flippedChar = sig[0] === 'A' ? 'B' : 'A';
    expect(verifyParentLinkToken(`${studentId}.${flippedChar}${sig.slice(1)}`, 1)).toBeNull();

    // Swapping studentId with same signature must fail
    expect(verifyParentLinkToken(`${otherStudentId}.${sig}`, 1)).toBeNull();

    // Version rotation revokes v1 token immediately
    expect(verifyParentLinkToken(v1Token, 2)).toBeNull();
    const v2Token = createParentLinkToken(studentId, 2);
    expect(v2Token).not.toBe(v1Token);
    expect(verifyParentLinkToken(v2Token, 2)).toBe(studentId.toLowerCase());

    // Malformed strings rejected
    expect(parseParentLinkToken('not-a-valid-token')).toBeNull();
  });

  test('generateStudentAbsentA5Pdf supports privacy mode omitting phone and staff details', async () => {
    const buf = await generateStudentAbsentA5Pdf({
      hidePrivateDetails: true,
      student: {
        name: 'Riya Deshmukh',
        admissionNumber: 'CP20260099',
        classes: ['10 (CBSE) - A'],
      },
      summary: { total: 10, present: 9, absent: 1, late: 0, attendanceRate: 90 },
      absences: [
        { date: '2026-12-15', className: '10 (CBSE) - A', sessionLabel: 'Daily', markedBy: '' },
      ],
    });
    expect(Buffer.isBuffer(buf)).toBe(true);
    expect(buf.slice(0, 4).toString('utf8')).toBe('%PDF');
  });

  test('normalizeIndianMobile strips country code, spaces, and leading zeros safely', () => {
    expect(normalizeIndianMobile('9876543210')).toBe('9876543210');
    expect(normalizeIndianMobile('+91 98765-43210')).toBe('9876543210');
    expect(normalizeIndianMobile('09876543210')).toBe('9876543210');
    expect(normalizeIndianMobile('919876543210')).toBe('9876543210');
    expect(normalizeIndianMobile('12345')).toBeNull();
  });

  test('isEnrollmentExpired and evaluateStudentAcademicStatus handle explicit expiry, closures, and legacy years', () => {
    const now = new Date('2026-12-20T06:00:00Z');

    expect(
      isEnrollmentExpired({
        enrollmentStatus: 'ONGOING',
        academicYear: '2026-27',
        isActive: true,
        expiresAt: new Date('2027-05-31T18:29:59Z'),
        now,
      }).expired
    ).toBe(false);

    expect(
      isEnrollmentExpired({
        enrollmentStatus: 'ONGOING',
        academicYear: '2025-26',
        isActive: true,
        expiresAt: new Date('2026-05-31T18:29:59Z'),
        now,
      }).expired
    ).toBe(true);

    expect(
      isEnrollmentExpired({
        enrollmentStatus: 'ONGOING',
        academicYear: '2026-27',
        isActive: true,
        accountsClosure: { closedAt: new Date('2026-12-01T00:00:00Z') },
        now,
      }).expired
    ).toBe(true);

    expect(
      isEnrollmentExpired({
        enrollmentStatus: 'ONGOING',
        academicYear: '2024-25',
        expiresAt: null,
        now,
      }).expired
    ).toBe(true);

    expect(
      isEnrollmentExpired({
        enrollmentStatus: 'ONGOING',
        academicYear: '2026-27',
        expiresAt: null,
        now,
      }).expired
    ).toBe(false);

    const archivedStudent = evaluateStudentAcademicStatus({
      studentStatus: 'ACTIVE',
      enrollments: [
        {
          className: '10 (CBSE) - A',
          academicYear: '2024-25',
          status: 'COMPLETED',
          isExpired: true,
          expiredReason: 'Academic year completed',
          expiresAt: null,
        },
      ],
    });
    expect(archivedStudent.isExpired).toBe(true);
    expect(archivedStudent.academicStatus).toBe('EXPIRED');
    expect(archivedStudent.academicLabel).toContain('2024-25');
  });

  test('verifyParentLookup matches father or mother phone, lists all siblings, and separates expired vs active', async () => {
    const activeId = new Types.ObjectId();
    const expiredId = new Types.ObjectId();
    const pausedId = new Types.ObjectId();

    const stuSpy = jest.spyOn(FinanceStudent, 'find').mockReturnValue({
      select: () => ({
        lean: async () => [
          {
            _id: expiredId,
            admissionNumber: 'CP20240011',
            firstName: 'Rohan',
            lastName: 'Patil',
            phone: '9876543210',
            motherPhone: '9123456789',
            status: 'PASSED_OUT',
          },
          {
            _id: activeId,
            admissionNumber: 'CP20260001',
            firstName: 'Aarav',
            lastName: 'Patil',
            phone: '9876543210',
            motherPhone: '9123456789',
            status: 'ACTIVE',
          },
          {
            _id: pausedId,
            admissionNumber: 'CP20260002',
            firstName: 'Meera',
            lastName: 'Patil',
            phone: '9876543210',
            motherPhone: '9123456789',
            status: 'ACTIVE',
          },
        ],
      }),
    } as never);

    const accessSpy = jest.spyOn(ParentAccess, 'find').mockReturnValue({
      lean: async () => [
        { studentId: activeId, enabled: true, version: 2 },
        { studentId: pausedId, enabled: false, version: 1 },
      ],
    } as never);

    const enrollSpy = jest.spyOn(Enrollment, 'find').mockReturnValue({
      populate: () => ({
        lean: async () => [
          {
            studentId: activeId,
            academicYear: '2026-27',
            status: 'ONGOING',
            academicClassId: {
              academicYear: '2026-27',
              section: 'A',
              isActive: true,
              expiresAt: new Date('2027-05-31T18:29:59Z'),
              templateId: { grade: '10', board: 'CBSE' },
            },
          },
          {
            studentId: expiredId,
            academicYear: '2024-25',
            status: 'COMPLETED',
            academicClassId: {
              academicYear: '2024-25',
              section: 'A',
              isActive: false,
              expiresAt: new Date('2025-05-31T18:29:59Z'),
              templateId: { grade: '12', board: 'STATE' },
            },
          },
        ],
      }),
    } as never);

    const aggSpy = jest.spyOn(AttendanceRecord, 'aggregate').mockResolvedValueOnce([
      { _id: activeId, total: 10, absent: 1 },
      { _id: expiredId, total: 20, absent: 4 },
    ] as never);

    const makeRes = () => ({
      statusCode: 200,
      body: undefined as unknown,
      setHeader: jest.fn(),
      status(code: number) {
        this.statusCode = code;
        return this;
      },
      json(payload: unknown) {
        this.body = payload;
        return this;
      },
    });

    // Mother's phone with +91 formatting matches all 3 siblings
    const okRes = makeRes();
    await parentController.verifyParentLookup(
      { body: { mobile: '+91 91234 56789' } } as never,
      okRes as never
    );

    expect(okRes.statusCode).toBe(200);
    const payload = okRes.body as {
      totalMatched: number;
      activeCount: number;
      expiredCount: number;
      students: Array<{
        admissionNumber: string;
        token: string | null;
        accessPaused: boolean;
        isExpired: boolean;
        matchedVia: string[];
        stats: { attendanceRate: number };
      }>;
    };

    expect(payload.totalMatched).toBe(3);
    expect(payload.activeCount).toBe(2);
    expect(payload.expiredCount).toBe(1);
    // Active first (Aarav, Meera), expired last (Rohan)
    expect(payload.students.map((s) => s.admissionNumber)).toEqual([
      'CP20260001',
      'CP20260002',
      'CP20240011',
    ]);
    expect(payload.students[0].matchedVia).toContain('MOTHER');
    expect(verifyParentLinkToken(payload.students[0].token as string, 2)).toBe(activeId.toString());
    expect(payload.students[0].stats.attendanceRate).toBe(90);
    expect(payload.students[1].accessPaused).toBe(true);
    expect(payload.students[1].token).toBeNull();
    expect(payload.students[2].isExpired).toBe(true);
    expect(payload.students[2].stats.attendanceRate).toBe(80);

    // Unknown phone returns uniform 404
    stuSpy.mockReturnValueOnce({ select: () => ({ lean: async () => [] }) } as never);
    const missRes = makeRes();
    await parentController.verifyParentLookup(
      { body: { mobile: '9000000000' } } as never,
      missRes as never
    );
    expect(missRes.statusCode).toBe(404);

    stuSpy.mockRestore();
    accessSpy.mockRestore();
    enrollSpy.mockRestore();
    aggSpy.mockRestore();
  });

  test('Sundays default to WEEKLY_OFF holiday unless overridden as working day', async () => {
    // 2026-12-20 and 2026-12-27 are Sundays; 2026-12-21 is Monday
    expect(isSundayDate('2026-12-20')).toBe(true);
    expect(isSundayDate('2026-12-21')).toBe(false);

    const decSundays = getSundaysInMonth('2026-12');
    expect(decSundays).toEqual(['2026-12-06', '2026-12-13', '2026-12-20', '2026-12-27']);

    // Default Sunday without DB record
    expect(resolveEffectiveHoliday('2026-12-20', null)).toMatchObject({
      date: '2026-12-20',
      kind: 'WEEKLY_OFF',
      title: 'Sunday Weekly Off',
      isDefault: true,
    });

    // Normal weekday without DB record stays null
    expect(resolveEffectiveHoliday('2026-12-21', null)).toBeNull();

    // Working-day override suppresses default Sunday
    expect(
      resolveEffectiveHoliday('2026-12-27', {
        date: '2026-12-27',
        kind: 'OTHER',
        title: 'Working Sunday',
        isWorkingDayOverride: true,
      })
    ).toBeNull();

    // Month merge includes Sundays, custom festival holiday, custom Sunday title, and omits overridden Sunday
    const merged = mergeHolidaysForMonth('2026-12', [
      { date: '2026-12-25', kind: 'PUBLIC_FESTIVAL', title: 'Christmas' },
      { date: '2026-12-20', kind: 'INSTITUTE_BREAK', title: 'Winter Break' },
      { date: '2026-12-27', kind: 'OTHER', title: 'Working Sunday', isWorkingDayOverride: true },
    ]);
    expect(merged.map((h) => h.date)).toEqual([
      '2026-12-06',
      '2026-12-13',
      '2026-12-20',
      '2026-12-25',
    ]);
    expect(merged.find((h) => h.date === '2026-12-20')?.title).toBe('Winter Break');

    // deleteHoliday on a Sunday writes an override instead of deleting
    const upsertSpy = jest.spyOn(AttendanceHoliday, 'findOneAndUpdate').mockResolvedValueOnce({} as never);
    const deleteSpy = jest.spyOn(AttendanceHoliday, 'deleteOne').mockResolvedValueOnce({} as never);
    const auditSpy = jest.spyOn(AttendanceAuditLog, 'create').mockResolvedValue({} as never);

    const makeRes = () => ({
      statusCode: 200,
      body: undefined as unknown,
      status(code: number) {
        this.statusCode = code;
        return this;
      },
      json(payload: unknown) {
        this.body = payload;
        return this;
      },
    });

    await attendanceController.deleteHoliday(
      { params: { date: '2026-12-27' }, user: { cpId: 'CPC00001', role: 'COORDINATOR' }, ip: '127.0.0.1' } as never,
      makeRes() as never
    );
    expect(upsertSpy).toHaveBeenCalledTimes(1);
    expect(deleteSpy).not.toHaveBeenCalled();

    await attendanceController.deleteHoliday(
      { params: { date: '2026-12-25' }, user: { cpId: 'CPC00001', role: 'COORDINATOR' }, ip: '127.0.0.1' } as never,
      makeRes() as never
    );
    expect(deleteSpy).toHaveBeenCalledTimes(1);

    upsertSpy.mockRestore();
    deleteSpy.mockRestore();
    auditSpy.mockRestore();
  });
});
