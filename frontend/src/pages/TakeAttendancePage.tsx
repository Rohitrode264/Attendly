import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { format, parseISO } from 'date-fns';
import {
  ArrowLeft,
  CalendarDays,
  CalendarOff,
  Check,
  CheckCircle2,
  MailCheck,
  Search,
  Send,
  Trash2,
  UserX,
} from 'lucide-react';
import { ClassMonthCard } from '../components/m3/ClassMonthCard';
import { M3BottomSheet, M3Button, M3Card, M3Chip, M3TextField } from '../components/m3/M3Components';
import { M3DatePicker } from '../components/m3/M3DatePicker';
import { api } from '../lib/api';
import {
  CLASS_REASON_KINDS,
  CLASS_REASON_PRESETS,
  ClassReasonKind,
  getClassReasonKindMeta,
  getHolidayKindMeta,
  HolidayKind,
} from '../lib/attendanceMeta';

type AttendanceStatus = 'PRESENT' | 'ABSENT';

interface StudentRow {
  studentId: string;
  admissionNumber: string;
  name: string;
  phone: string;
  whatsappNumber: string;
  fatherName: string;
  program: string;
}

interface ClassInfo {
  id: string;
  name: string;
  academicYear: string;
}

const SESSION_PRESETS = ['Daily', 'Morning', 'Afternoon'];

export const TakeAttendancePage: React.FC = () => {
  const { classId } = useParams<{ classId: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const initialDate =
    searchParams.get('date') ||
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
  const initialSession = searchParams.get('session') || 'Daily';

  const [date, setDate] = useState(initialDate);
  const [sessionLabel, setSessionLabel] = useState(initialSession);
  const [classInfo, setClassInfo] = useState<ClassInfo | null>(null);
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [statusMap, setStatusMap] = useState<Record<string, AttendanceStatus>>({});
  const [existingRecordId, setExistingRecordId] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [viewFilter, setViewFilter] = useState<'ALL' | 'ABSENT' | 'PRESENT'>('ALL');
  const [monthCardOpen, setMonthCardOpen] = useState(false);

  const [dayHoliday, setDayHoliday] = useState<{
    date: string;
    kind?: HolidayKind;
    title: string;
    note?: string;
  } | null>(null);
  const [classReason, setClassReason] = useState<{
    kind: ClassReasonKind;
    reason: string;
    markedBy?: { name: string; cpId: string; role: string };
  } | null>(null);
  const [reasonSheetOpen, setReasonSheetOpen] = useState(false);
  const [reasonKind, setReasonKind] = useState<ClassReasonKind>('CLASS_HOLIDAY');
  const [reasonText, setReasonText] = useState('');
  const [savingReason, setSavingReason] = useState(false);

  const [reviewOpen, setReviewOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [resultSheet, setResultSheet] = useState<{
    recordId: string;
    emailStatus: string;
    recipients: string[];
    emailError?: string;
    absentCount: number;
  } | null>(null);

  const draftKey = `att_draft_${classId}_${date}_${sessionLabel}`;

  const loadClassAndCheck = useCallback(
    (isCancelled?: () => boolean) => {
      if (!classId) return;
      setLoading(true);
      setError('');

      Promise.all([
        api.get(`/classes/${classId}/students`),
        api.get('/attendance/check', { params: { classId, date, sessionLabel } }),
      ])
        .then(([stuRes, checkRes]) => {
          if (isCancelled?.()) return;
          const list: StudentRow[] = stuRes.data.students || [];
          setClassInfo(stuRes.data.classInfo);
          setStudents(list);
          setDayHoliday(checkRes.data.holiday || null);
          setClassReason(checkRes.data.classReason || null);

          const existing = checkRes.data.record;
          const initial: Record<string, AttendanceStatus> = {};

          // Default-to-present paradigm for speed
          for (const s of list) {
            initial[s.studentId] = 'PRESENT';
          }

          if (existing) {
            setExistingRecordId(existing._id);
            for (const entry of existing.entries || []) {
              const sid = String(entry.studentId);
              initial[sid] = entry.status === 'ABSENT' ? 'ABSENT' : 'PRESENT';
            }
          } else {
            setExistingRecordId(null);
            // Restore local offline draft if present
            try {
              const rawDraft = localStorage.getItem(draftKey);
              if (rawDraft) {
                const parsed = JSON.parse(rawDraft) as {
                  statuses?: Record<string, string>;
                  [key: string]: unknown;
                };
                const savedStatuses: Record<string, string> =
                  parsed.statuses && typeof parsed.statuses === 'object'
                    ? parsed.statuses
                    : (parsed as Record<string, string>);
                for (const s of list) {
                  if (savedStatuses[s.studentId]) {
                    initial[s.studentId] =
                      savedStatuses[s.studentId] === 'ABSENT' ? 'ABSENT' : 'PRESENT';
                  }
                }
              }
            } catch {
              // Ignore malformed draft
            }
          }

          setStatusMap(initial);
        })
        .catch((err: unknown) => {
          if (isCancelled?.()) return;
          setError(
            (err as { response?: { data?: { error?: string } } })?.response?.data?.error ||
              'Failed to load students'
          );
        })
        .finally(() => {
          if (!isCancelled?.()) setLoading(false);
        });
    },
    [classId, date, sessionLabel, draftKey]
  );

  // Load students + check if attendance already exists for date+session
  useEffect(() => {
    let active = true;
    loadClassAndCheck(() => !active);
    return () => {
      active = false;
    };
  }, [loadClassAndCheck]);

  const openSingleReasonSheet = () => {
    setReasonKind(classReason?.kind || 'CLASS_HOLIDAY');
    setReasonText(classReason?.reason || '');
    setReasonSheetOpen(true);
  };

  const handleSaveSingleClassReason = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!classId || !reasonText.trim()) return;
    setSavingReason(true);
    setError('');
    try {
      await api.post('/attendance/class-reasons/bulk', {
        date,
        academicClassIds: [classId],
        kind: reasonKind,
        reason: reasonText.trim(),
      });
      setReasonSheetOpen(false);
      loadClassAndCheck();
    } catch (err: unknown) {
      setError(
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error ||
          'Failed to save class off reason'
      );
    } finally {
      setSavingReason(false);
    }
  };

  const handleClearSingleClassReason = async () => {
    if (!classId) return;
    setSavingReason(true);
    setError('');
    try {
      await api.post('/attendance/class-reasons/clear', {
        date,
        academicClassIds: [classId],
      });
      setReasonSheetOpen(false);
      setClassReason(null);
      loadClassAndCheck();
    } catch (err: unknown) {
      setError(
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error ||
          'Failed to clear class reason'
      );
    } finally {
      setSavingReason(false);
    }
  };

  const persistDraft = (statuses: Record<string, AttendanceStatus>) => {
    if (existingRecordId) return;
    try {
      localStorage.setItem(draftKey, JSON.stringify({ statuses }));
    } catch {
      // Ignore storage quota errors
    }
  };

  const updateStudentStatus = (studentId: string, next: AttendanceStatus) => {
    setStatusMap((prev) => {
      const updated = { ...prev, [studentId]: next };
      persistDraft(updated);
      return updated;
    });
  };

  const togglePresentAbsent = (studentId: string) => {
    const current = statusMap[studentId] || 'PRESENT';
    updateStudentStatus(studentId, current === 'ABSENT' ? 'PRESENT' : 'ABSENT');
  };

  const markAll = (status: AttendanceStatus) => {
    const next: Record<string, AttendanceStatus> = {};
    for (const s of students) next[s.studentId] = status;
    setStatusMap(next);
    persistDraft(next);
  };

  const counts = useMemo(() => {
    let present = 0;
    let absent = 0;
    for (const s of students) {
      const st = statusMap[s.studentId] || 'PRESENT';
      if (st === 'ABSENT') absent++;
      else present++;
    }
    return { present, absent, total: students.length };
  }, [students, statusMap]);

  const absenteesList = useMemo(
    () => students.filter((s) => (statusMap[s.studentId] || 'PRESENT') === 'ABSENT'),
    [students, statusMap]
  );

  const visibleStudents = useMemo(() => {
    return students.filter((s) => {
      const st = statusMap[s.studentId] || 'PRESENT';
      if (viewFilter !== 'ALL' && st !== viewFilter) return false;
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        s.name.toLowerCase().includes(q) ||
        s.admissionNumber.toLowerCase().includes(q) ||
        s.phone.includes(q)
      );
    });
  }, [students, statusMap, viewFilter, search]);

  const handleSubmitAttendance = async () => {
    if (!classId || students.length === 0) return;
    setSubmitting(true);
    setError('');
    try {
      const entries = students.map((s) => ({
        studentId: s.studentId,
        status: statusMap[s.studentId] || 'PRESENT',
      }));

      const res = await api.post('/attendance/submit', {
        academicClassId: classId,
        date,
        sessionLabel,
        entries,
      });

      localStorage.removeItem(draftKey);
      setReviewOpen(false);
      setExistingRecordId(res.data.record._id);
      setClassReason(null);
      setResultSheet({
        recordId: res.data.record._id,
        emailStatus: res.data.emailDelivery?.status || 'PENDING',
        recipients: res.data.emailDelivery?.recipients || [],
        emailError: res.data.emailDelivery?.error,
        absentCount: counts.absent,
      });
    } catch (err: unknown) {
      setError(
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error ||
          'Failed to submit attendance'
      );
      setReviewOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5 sm:space-y-6 pb-28 md:pb-24">
      {/* Top Bar */}
      <div className="flex items-center gap-3.5">
        <button
          type="button"
          onClick={() => navigate(`/?date=${date}`)}
          aria-label="Back to classes"
          className="w-11 h-11 rounded-full bg-surface-container hover:bg-surface-container-high flex items-center justify-center text-on-surface cursor-pointer transition-colors shrink-0"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="text-lg sm:text-xl font-bold tracking-tight truncate">
            {classInfo?.name || 'Loading class...'}
          </h1>
          <div className="flex items-center gap-2 text-xs sm:text-[13px] text-on-surface-variant flex-wrap mt-1">
            <span>
              {(() => {
                try {
                  return format(parseISO(date), 'EEE, d MMM yyyy');
                } catch {
                  return date;
                }
              })()}
            </span>
            <span>•</span>
            <span>{sessionLabel}</span>
            {existingRecordId && (
              <span className="px-2.5 py-0.5 rounded-full bg-primary-container text-on-primary-container text-xs font-semibold">
                Editing Saved Sheet
              </span>
            )}
          </div>
        </div>

        <M3Button
          type="button"
          variant={monthCardOpen ? 'filled' : 'tonal'}
          size="sm"
          onClick={() => setMonthCardOpen((prev) => !prev)}
          className="shrink-0"
        >
          <CalendarDays className="w-4 h-4" />
          <span className="hidden sm:inline">Month Card</span>
          <span className="sm:hidden">Month</span>
        </M3Button>
      </div>

      {/* Expandable Month Card showing Present count per date */}
      {monthCardOpen && classId && (
        <ClassMonthCard
          classId={classId}
          selectedDate={date}
          onSelectDate={(pickedDate) => {
            setDate(pickedDate);
            setMonthCardOpen(false);
          }}
          onClose={() => setMonthCardOpen(false)}
        />
      )}

      {/* Date & Session Selector */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-2.5 overflow-x-auto no-scrollbar pb-1">
          <M3DatePicker value={date} onChange={setDate} compact />
          {SESSION_PRESETS.map((preset) => (
            <M3Chip
              key={preset}
              selected={sessionLabel === preset}
              onClick={() => setSessionLabel(preset)}
            >
              {preset}
            </M3Chip>
          ))}
        </div>

        {!existingRecordId && (
          <M3Button
            type="button"
            variant={classReason ? 'tonal' : 'outlined'}
            size="sm"
            onClick={openSingleReasonSheet}
            className="shrink-0 self-start sm:self-auto"
          >
            <CalendarOff className="w-4 h-4" />
            {classReason ? 'Edit Class Off Reason' : 'Class Off / Holiday'}
          </M3Button>
        )}
      </div>

      {dayHoliday && (
        <div className="p-4 rounded-2xl bg-secondary-container text-on-secondary-container flex items-center gap-3 text-xs sm:text-sm font-medium">
          <CalendarOff className="w-4.5 h-4.5 shrink-0" />
          <span>
            {getHolidayKindMeta(dayHoliday.kind).label} on {dayHoliday.date}:{' '}
            <strong>{dayHoliday.title}</strong>
          </span>
        </div>
      )}

      {!existingRecordId && classReason && (
        <div className="p-4 rounded-2xl bg-secondary-container text-on-secondary-container flex items-center justify-between gap-3 flex-wrap text-xs sm:text-sm">
          <div className="flex items-center gap-2.5 font-medium min-w-0">
            <CalendarOff className="w-4.5 h-4.5 shrink-0" />
            <span className="truncate">
              Class Marked Off ({getClassReasonKindMeta(classReason.kind).label}):{' '}
              <strong>{classReason.reason}</strong>
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={openSingleReasonSheet}
              className="px-3.5 py-1.5 rounded-full bg-surface text-on-surface text-xs font-semibold cursor-pointer hover:bg-surface-container"
            >
              Edit
            </button>
            <button
              type="button"
              onClick={handleClearSingleClassReason}
              disabled={savingReason}
              className="px-3.5 py-1.5 rounded-full bg-error-container text-on-error-container text-xs font-semibold cursor-pointer"
            >
              Clear
            </button>
          </div>
        </div>
      )}

      {/* Search & Status Filter */}
      <div className="space-y-3.5">
        <div className="relative">
          <Search className="w-4 h-4 text-on-surface-variant absolute left-4.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search student name or CP ID..."
            className="w-full min-h-[48px] pl-11 pr-4 rounded-full bg-surface-container-low border border-outline-variant/40 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
          />
        </div>

        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
            <M3Chip selected={viewFilter === 'ALL'} onClick={() => setViewFilter('ALL')}>
              All ({counts.total})
            </M3Chip>
            <M3Chip selected={viewFilter === 'PRESENT'} onClick={() => setViewFilter('PRESENT')}>
              Present ({counts.present})
            </M3Chip>
            <M3Chip selected={viewFilter === 'ABSENT'} onClick={() => setViewFilter('ABSENT')}>
              Absent ({counts.absent})
            </M3Chip>
          </div>

          <button
            type="button"
            onClick={() => markAll('PRESENT')}
            className="text-xs font-semibold text-primary px-3 py-2 rounded-full hover:bg-primary/10 cursor-pointer whitespace-nowrap"
          >
            Reset All Present
          </button>
        </div>
      </div>

      {error && (
        <M3Card variant="outlined" className="p-4 border-error text-error text-xs font-semibold">
          {error}
        </M3Card>
      )}

      {/* Roll Call Student List — Full Name Visible + Present / Absent Only */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3, 4, 5].map((n) => (
            <div key={n} className="h-18 rounded-[24px] bg-surface-container animate-pulse" />
          ))}
        </div>
      ) : students.length === 0 ? (
        <M3Card className="p-10 text-center">
          <p className="text-sm font-semibold">No active students enrolled in this class</p>
        </M3Card>
      ) : (
        <M3Card variant="outlined" className="overflow-hidden divide-y divide-outline-variant/30 bg-surface-container-low/75 border-outline-variant/35">
          {visibleStudents.map((stu, idx) => {
            const st = statusMap[stu.studentId] || 'PRESENT';
            const isAbsent = st === 'ABSENT';

            return (
              <div
                key={stu.studentId}
                className={`px-3.5 sm:px-6 py-3.5 sm:py-4 transition-colors flex items-center justify-between gap-2.5 sm:gap-4 ${
                  isAbsent
                    ? 'bg-error-container/45 text-on-error-container'
                    : 'text-on-surface hover:bg-surface-container/60'
                }`}
              >
                {/* Full-Width Student Name Tap Target */}
                <button
                  type="button"
                  onClick={() => togglePresentAbsent(stu.studentId)}
                  className="flex-1 flex items-center gap-2.5 sm:gap-3.5 text-left min-h-[44px] min-w-0 cursor-pointer"
                >
                  <div
                    className={`w-8 h-8 sm:w-10 sm:h-10 rounded-full flex items-center justify-center font-bold text-xs shrink-0 ${
                      isAbsent
                        ? 'bg-error text-on-error'
                        : 'bg-primary-container text-on-primary-container'
                    }`}
                  >
                    {isAbsent ? <UserX className="w-4 h-4" /> : idx + 1}
                  </div>
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="text-sm sm:text-[15px] font-semibold leading-snug break-words">
                      {stu.name}
                    </div>
                    <div className="text-[11px] sm:text-xs opacity-75 font-mono">
                      {stu.admissionNumber}
                    </div>
                  </div>
                </button>

                {/* Two Clean Options Only: Present & Absent */}
                <div
                  role="group"
                  aria-label={`Attendance status for ${stu.name}`}
                  className="inline-flex items-center gap-1 p-1 rounded-full bg-surface-container/90 border border-outline-variant/40 shrink-0"
                >
                  <button
                    type="button"
                    aria-label={`Mark ${stu.name} Present`}
                    onClick={() => updateStudentStatus(stu.studentId, 'PRESENT')}
                    className={`min-h-[38px] min-w-[40px] sm:px-3.5 rounded-full text-xs font-bold cursor-pointer transition-all ${
                      st === 'PRESENT'
                        ? 'bg-primary text-on-primary shadow-xs'
                        : 'text-on-surface-variant hover:bg-surface'
                    }`}
                  >
                    <span className="sm:hidden">P</span>
                    <span className="hidden sm:inline">Present</span>
                  </button>
                  <button
                    type="button"
                    aria-label={`Mark ${stu.name} Absent`}
                    onClick={() => updateStudentStatus(stu.studentId, 'ABSENT')}
                    className={`min-h-[38px] min-w-[40px] sm:px-3.5 rounded-full text-xs font-bold cursor-pointer transition-all ${
                      st === 'ABSENT'
                        ? 'bg-error text-on-error shadow-xs'
                        : 'text-on-surface-variant hover:bg-surface'
                    }`}
                  >
                    <span className="sm:hidden">A</span>
                    <span className="hidden sm:inline">Absent</span>
                  </button>
                </div>
              </div>
            );
          })}
        </M3Card>
      )}

      {/* Thumb-Zone Sticky Action Bar — Clean clearance above bottom nav */}
      {students.length > 0 && (
        <div className="fixed bottom-[86px] md:bottom-6 inset-x-4 md:left-auto md:right-8 md:w-[460px] z-20 m3-bar-enter">
          <div className="bg-surface-container-highest/95 backdrop-blur-md border border-outline-variant/45 rounded-[28px] px-4 py-3.5 shadow-xl flex items-center justify-between gap-4">
            <div className="px-1.5 space-y-0.5">
              <div className="text-xs sm:text-sm font-bold text-on-surface">
                {counts.present} Present • <span className="text-error">{counts.absent} Absent</span>
              </div>
              <div className="text-xs text-on-surface-variant">
                {counts.absent > 0
                  ? 'Tap Submit to email Coordinator'
                  : 'No absentees • Saves without email'}
              </div>
            </div>

            <M3Button size="md" onClick={() => setReviewOpen(true)}>
              <Send className="w-4 h-4" />
              Review & Submit
            </M3Button>
          </div>
        </div>
      )}

      {/* Review & Confirm Bottom Sheet */}
      <M3BottomSheet
        open={reviewOpen}
        onClose={() => setReviewOpen(false)}
        title="Confirm Attendance"
        subtitle={`${classInfo?.name || ''} • ${date} (${sessionLabel})`}
      >
        <div className="space-y-5">
          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="p-4 rounded-2xl bg-surface-container">
              <div className="text-xs font-medium text-on-surface-variant">Total</div>
              <div className="text-xl font-bold mt-1">{counts.total}</div>
            </div>
            <div className="p-4 rounded-2xl bg-primary-container text-on-primary-container">
              <div className="text-xs font-medium opacity-90">Present</div>
              <div className="text-xl font-bold mt-1">{counts.present}</div>
            </div>
            <div className="p-4 rounded-2xl bg-error-container text-on-error-container">
              <div className="text-xs font-medium opacity-90">Absent</div>
              <div className="text-xl font-bold mt-1">{counts.absent}</div>
            </div>
          </div>

          <div>
            <div className="text-xs font-semibold text-on-surface-variant mb-2.5">
              Absent Students ({absenteesList.length})
            </div>
            {absenteesList.length === 0 ? (
              <div className="p-3 rounded-2xl bg-primary-container/50 text-on-primary-container text-xs font-semibold flex items-center gap-2">
                <Check className="w-4 h-4" /> 100% Present! No students marked absent.
              </div>
            ) : (
              <div className="max-h-52 overflow-y-auto space-y-1.5">
                {absenteesList.map((s) => (
                  <div
                    key={s.studentId}
                    className="flex items-center justify-between px-3 py-2 rounded-xl bg-error-container/50 text-on-error-container text-xs"
                  >
                    <span className="font-bold">{s.name}</span>
                    <span className="font-mono opacity-80">{s.admissionNumber}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <p className="text-[11px] text-on-surface-variant">
            {counts.absent > 0
              ? 'Submitting saves this sheet and emails the PDF absentee report exclusively to the designated Coordinator(s).'
              : 'No students are marked absent, so this attendance will be saved without sending an email.'}
          </p>

          <M3Button
            fullWidth
            size="lg"
            onClick={handleSubmitAttendance}
            disabled={submitting}
          >
            <CheckCircle2 className="w-4 h-4" />
            {submitting
              ? counts.absent > 0
                ? 'Saving & Sending Report...'
                : 'Saving Attendance...'
              : existingRecordId
              ? counts.absent > 0
                ? 'Update & Email Coordinator'
                : 'Update Attendance'
              : counts.absent > 0
              ? 'Submit & Email Coordinator'
              : 'Submit Attendance'}
          </M3Button>
        </div>
      </M3BottomSheet>

      {/* Post-Submit Confirmation Sheet */}
      <M3BottomSheet
        open={Boolean(resultSheet)}
        onClose={() => setResultSheet(null)}
        title="Attendance Recorded"
        subtitle="Absentee summary processed"
      >
        {resultSheet && (
          <div className="space-y-4">
            <div className="p-4 rounded-2xl bg-primary-container text-on-primary-container space-y-1.5">
              <div className="flex items-center gap-2 font-bold text-sm">
                <MailCheck className="w-5 h-5" />
                {resultSheet.absentCount === 0
                  ? 'Saved — No Email Sent (0 Absent)'
                  : resultSheet.emailStatus === 'SENT'
                  ? 'Coordinator Emailed Successfully'
                  : `Email Status: ${resultSheet.emailStatus}`}
              </div>
              {resultSheet.recipients.length > 0 && (
                <div className="text-xs opacity-90">
                  Sent to: {resultSheet.recipients.join(', ')}
                </div>
              )}
              {resultSheet.emailError && resultSheet.absentCount > 0 && (
                <div className="text-xs text-error font-semibold">{resultSheet.emailError}</div>
              )}
            </div>

            <div className="flex gap-2">
              <M3Button
                variant="tonal"
                fullWidth
                onClick={() => navigate(`/history/${resultSheet.recordId}`)}
              >
                View Report
              </M3Button>
              <M3Button fullWidth onClick={() => navigate(`/?date=${date}`)}>
                Back to Classes
              </M3Button>
            </div>
          </div>
        )}
      </M3BottomSheet>
      {/* Single-Class Off / Holiday Reason Sheet */}
      <M3BottomSheet
        open={reasonSheetOpen}
        onClose={() => setReasonSheetOpen(false)}
        title="Class Off / Holiday Reason"
        subtitle={`${classInfo?.name || 'Class'} • ${date}`}
        maxWidth="xl"
      >
        <form onSubmit={handleSaveSingleClassReason} className="space-y-4">
          <div className="space-y-2">
            <div className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">
              Category
            </div>
            <div className="flex flex-wrap gap-1.5">
              {CLASS_REASON_KINDS.map((item) => (
                <M3Chip
                  key={item.key}
                  selected={reasonKind === item.key}
                  onClick={() => {
                    const prevMeta = getClassReasonKindMeta(reasonKind);
                    setReasonKind(item.key);
                    if (!reasonText.trim() || reasonText.trim() === prevMeta.defaultReason) {
                      setReasonText(item.defaultReason);
                    }
                  }}
                >
                  {reasonKind === item.key && <Check className="w-3.5 h-3.5" />}
                  {item.label}
                </M3Chip>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {CLASS_REASON_PRESETS.map((preset) => (
              <M3Chip
                key={preset}
                selected={reasonText === preset}
                onClick={() => setReasonText(preset)}
              >
                {preset}
              </M3Chip>
            ))}
          </div>

          <M3TextField
            label="Reason"
            placeholder="e.g. Holiday for this class, Teacher unavailable"
            value={reasonText}
            onChange={(e) => setReasonText(e.target.value)}
            maxLength={200}
            required
          />

          <div className="flex gap-2">
            {classReason && (
              <M3Button
                type="button"
                variant="outlined"
                onClick={handleClearSingleClassReason}
                disabled={savingReason}
                className="text-error border-error/50"
              >
                <Trash2 className="w-4 h-4" /> Clear
              </M3Button>
            )}
            <M3Button type="submit" fullWidth size="lg" disabled={savingReason}>
              {savingReason ? 'Saving...' : 'Save Class Off Reason'}
            </M3Button>
          </div>
        </form>
      </M3BottomSheet>
    </div>
  );
};
