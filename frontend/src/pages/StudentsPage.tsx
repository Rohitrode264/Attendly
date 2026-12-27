import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  addDays,
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  getDay,
  parseISO,
  startOfMonth,
  startOfWeek,
  subMonths,
  subWeeks,
} from 'date-fns';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Download,
  Flame,
  GraduationCap,
  MessageCircle,
  PauseCircle,
  Phone,
  PlayCircle,
  RefreshCw,
  Search,
  ShieldCheck,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import { M3BottomSheet, M3Button, M3Card, M3Chip } from '../components/m3/M3Components';
import { api } from '../lib/api';
import { buildParentWhatsAppUrl } from '../lib/whatsapp';

type AttendanceStatus = 'PRESENT' | 'ABSENT' | 'LATE' | 'EXCUSED';

interface StudentSearchItem {
  studentId: string;
  admissionNumber: string;
  name: string;
  phone: string;
  whatsappNumber: string;
  fatherName: string;
  classes: string[];
  stats: {
    total: number;
    present: number;
    absent: number;
    attendanceRate: number;
  };
}

interface StudentHistoryEntry {
  recordId: string;
  date: string;
  className: string;
  sessionLabel: string;
  status: AttendanceStatus;
  note: string;
  markedBy: string;
}

interface StudentDetailResponse {
  student: {
    studentId: string;
    admissionNumber: string;
    name: string;
    phone: string;
    whatsappNumber?: string;
    fatherName?: string;
    status: string;
    classes: string[];
  };
  summary: {
    total: number;
    present: number;
    absent: number;
    late: number;
    excused: number;
    attendanceRate: number;
  };
  history: StudentHistoryEntry[];
}

interface ParentLinkState {
  studentId: string;
  enabled: boolean;
  version: number;
  token: string;
  viewCount: number;
  lastViewedAt: string | null;
}

interface ClassOption {
  id: string;
  name: string;
  academicYear: string;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function getStatusCellStyle(status?: AttendanceStatus): string {
  switch (status) {
    case 'PRESENT':
      return 'bg-emerald-500/85 text-white border-emerald-600/40';
    case 'LATE':
      return 'bg-amber-500/85 text-white border-amber-600/40';
    case 'ABSENT':
      return 'bg-error text-on-error border-error/60';
    case 'EXCUSED':
      return 'bg-secondary-container text-on-secondary-container border-outline-variant';
    default:
      return 'bg-surface-container text-on-surface-variant border-outline-variant/30';
  }
}

export const StudentsPage: React.FC = () => {
  const [query, setQuery] = useState('');
  const [classIdFilter, setClassIdFilter] = useState('');
  const [classOptions, setClassOptions] = useState<ClassOption[]>([]);
  const [students, setStudents] = useState<StudentSearchItem[]>([]);
  const [loadingList, setLoadingList] = useState(true);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<StudentDetailResponse | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const [heatmapMode, setHeatmapMode] = useState<'MONTH' | 'QUARTER'>('MONTH');
  const [cursorMonth, setCursorMonth] = useState<Date>(() => startOfMonth(new Date()));
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [logFilter, setLogFilter] = useState<'ALL' | 'ABSENT'>('ABSENT');
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  const [parentLink, setParentLink] = useState<ParentLinkState | null>(null);
  const [parentLinkBusy, setParentLinkBusy] = useState(false);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);

  useEffect(() => {
    api
      .get('/classes')
      .then((res) => setClassOptions(res.data.classes || []))
      .catch(() => {});
  }, []);

  const fetchStudents = useCallback(async (qStr: string, clsId: string) => {
    setLoadingList(true);
    try {
      const res = await api.get('/attendance/students/search', {
        params: {
          q: qStr || undefined,
          classId: clsId || undefined,
          limit: 40,
        },
      });
      setStudents(res.data.students || []);
    } catch {
      setStudents([]);
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      fetchStudents(query, classIdFilter);
    }, 220);
    return () => window.clearTimeout(timer);
  }, [query, classIdFilter, fetchStudents]);

  const loadStudentDetail = useCallback(async (studentId: string) => {
    setSelectedId(studentId);
    setSelectedDay(null);
    setParentLink(null);
    setLoadingDetail(true);
    try {
      const [historyRes, linkRes] = await Promise.all([
        api.get(`/attendance/students/${studentId}/history`),
        api.get(`/attendance/students/${studentId}/parent-link`).catch(() => null),
      ]);
      setDetail(historyRes.data);
      setParentLink(linkRes?.data || null);
      // Jump month heatmap to the student's latest attendance month if available
      const latestDate = historyRes.data.history?.[0]?.date;
      if (latestDate) {
        try {
          setCursorMonth(startOfMonth(parseISO(latestDate)));
        } catch {
          // keep default
        }
      }
    } catch {
      setDetail(null);
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  const handleUpdateParentLink = async (payload: { enabled?: boolean; regenerate?: boolean }) => {
    if (!parentLink) return;
    setParentLinkBusy(true);
    try {
      const res = await api.patch(
        `/attendance/students/${parentLink.studentId}/parent-link`,
        payload
      );
      setParentLink(res.data);
      if (payload.regenerate) setResetConfirmOpen(false);
    } finally {
      setParentLinkBusy(false);
    }
  };

  const historyByDate = useMemo(() => {
    const map = new Map<string, StudentHistoryEntry[]>();
    for (const item of detail?.history || []) {
      const list = map.get(item.date) || [];
      list.push(item);
      map.set(item.date, list);
    }
    return map;
  }, [detail]);

  const getPrimaryStatusForDate = (dateStr: string): AttendanceStatus | undefined => {
    const entries = historyByDate.get(dateStr);
    if (!entries || entries.length === 0) return undefined;
    if (entries.some((e) => e.status === 'ABSENT')) return 'ABSENT';
    if (entries.some((e) => e.status === 'LATE')) return 'LATE';
    if (entries.some((e) => e.status === 'PRESENT')) return 'PRESENT';
    return entries[0].status;
  };

  const monthDays = useMemo(() => {
    return eachDayOfInterval({
      start: startOfMonth(cursorMonth),
      end: endOfMonth(cursorMonth),
    });
  }, [cursorMonth]);

  const monthLeadingBlanks = getDay(startOfMonth(cursorMonth));

  // 12-week quarter heatmap grid (columns = weeks, rows = Sun..Sat)
  const quarterWeeks = useMemo(() => {
    const end = endOfWeek(new Date(), { weekStartsOn: 0 });
    const start = startOfWeek(subWeeks(end, 11), { weekStartsOn: 0 });
    const days = eachDayOfInterval({ start, end });
    const weeks: Date[][] = [];
    for (let i = 0; i < days.length; i += 7) {
      weeks.push(days.slice(i, i + 7));
    }
    // Ensure 7 rows per column
    return weeks.map((w) =>
      w.length === 7 ? w : Array.from({ length: 7 }, (_, i) => addDays(w[0], i))
    );
  }, []);

  const handleDownloadA5Pdf = async () => {
    if (!detail) return;
    setDownloadingPdf(true);
    try {
      const res = await api.get(`/attendance/students/${detail.student.studentId}/absent-pdf`, {
        responseType: 'blob',
      });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Absences_${detail.student.admissionNumber}_A5.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setDownloadingPdf(false);
    }
  };

  const filteredLogs = useMemo(() => {
    const list = detail?.history || [];
    if (logFilter === 'ABSENT') return list.filter((h) => h.status === 'ABSENT');
    return list;
  }, [detail, logFilter]);

  const selectedDayEntries = selectedDay ? historyByDate.get(selectedDay) || [] : [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight">Student Attendance Explorer</h1>
        <p className="text-xs sm:text-sm text-on-surface-variant mt-1">
          Browse any student&apos;s attendance heatmap and download their A5 absences-only PDF
        </p>
      </div>

      {/* Master-Detail Responsive Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-start">
        {/* Left List Pane (hidden on mobile when a student is selected) */}
        <div className={`lg:col-span-5 space-y-4 ${selectedId ? 'hidden lg:block' : 'block'}`}>
          <div className="bg-surface-container-low border border-outline-variant/30 rounded-[28px] p-4 space-y-3">
            <div className="relative">
              <Search className="w-4 h-4 text-on-surface-variant absolute left-4 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search student name, CP ID, or phone..."
                className="w-full min-h-[48px] pl-11 pr-10 rounded-full bg-surface border border-outline-variant/45 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Clear search"
                  className="absolute right-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <label className="flex items-center gap-2.5 bg-surface border border-outline-variant/45 rounded-2xl px-3.5 min-h-[44px] text-xs font-semibold">
              <GraduationCap className="w-4 h-4 text-primary shrink-0" />
              <select
                aria-label="Filter students by class"
                value={classIdFilter}
                onChange={(e) => setClassIdFilter(e.target.value)}
                className="w-full bg-transparent focus:outline-none font-semibold text-on-surface cursor-pointer"
              >
                <option value="">All Classes</option>
                {classOptions.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.academicYear})
                  </option>
                ))}
              </select>
            </label>
          </div>

          {loadingList ? (
            <div className="space-y-3">
              {[1, 2, 3, 4, 5].map((n) => (
                <div key={n} className="h-20 rounded-[24px] bg-surface-container animate-pulse" />
              ))}
            </div>
          ) : students.length === 0 ? (
            <M3Card className="p-8 text-center text-sm text-on-surface-variant">
              No matching students found.
            </M3Card>
          ) : (
            <M3Card
              variant="outlined"
              className="overflow-hidden divide-y divide-outline-variant/30 bg-surface-container-low/75 border-outline-variant/35 max-h-[70vh] overflow-y-auto"
            >
              {students.map((stu) => {
                const isSelected = selectedId === stu.studentId;
                return (
                  <button
                    key={stu.studentId}
                    type="button"
                    onClick={() => loadStudentDetail(stu.studentId)}
                    className={`w-full text-left px-5 py-4 transition-colors cursor-pointer flex items-center justify-between gap-3.5 ${
                      isSelected
                        ? 'bg-primary-container/60 text-on-surface'
                        : 'hover:bg-surface-container/60 text-on-surface'
                    }`}
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="text-sm sm:text-[15px] font-semibold truncate">{stu.name}</div>
                      <div className="text-xs text-on-surface-variant font-mono truncate">
                        {stu.admissionNumber}
                        {stu.classes.length > 0 ? ` • ${stu.classes[0]}` : ''}
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      {stu.stats.total > 0 ? (
                        <>
                          <span
                            className={`text-xs font-semibold px-3 py-1 rounded-full ${
                              stu.stats.attendanceRate >= 75
                                ? 'bg-primary-container text-on-primary-container'
                                : 'bg-error-container text-on-error-container'
                            }`}
                          >
                            {stu.stats.attendanceRate}%
                          </span>
                          <div className="text-[11px] text-on-surface-variant mt-1">
                            {stu.stats.absent} absent
                          </div>
                        </>
                      ) : (
                        <span className="text-xs text-on-surface-variant font-medium">
                          No logs
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </M3Card>
          )}
        </div>

        {/* Right Detail + Heatmap Pane */}
        <div className={`lg:col-span-7 ${selectedId ? 'block' : 'hidden lg:block'}`}>
          {!selectedId ? (
            <M3Card variant="outlined" className="p-12 text-center space-y-3">
              <Flame className="w-9 h-9 text-primary mx-auto opacity-80" />
              <div className="text-base font-bold">Select a student</div>
              <p className="text-xs sm:text-sm text-on-surface-variant max-w-sm mx-auto leading-relaxed">
                Tap any student on the left to inspect their attendance heatmap, absent history, and
                download an A5 absences-only PDF report.
              </p>
            </M3Card>
          ) : loadingDetail ? (
            <div className="space-y-4">
              <div className="h-36 rounded-[28px] bg-surface-container animate-pulse" />
              <div className="h-64 rounded-[28px] bg-surface-container animate-pulse" />
            </div>
          ) : !detail ? (
            <M3Card className="p-8 text-center text-sm text-error">
              Failed to load student attendance profile.
            </M3Card>
          ) : (
            <div className="space-y-5">
              {/* Mobile Back Button */}
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                className="lg:hidden inline-flex items-center gap-2 text-xs sm:text-sm font-semibold text-primary py-1 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" /> Back to Student List
              </button>

              {/* Student Profile + A5 PDF CTA */}
              <M3Card variant="elevated" className="p-5 sm:p-6 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
                  <div className="min-w-0 space-y-1.5">
                    <h2 className="text-lg sm:text-xl font-bold tracking-tight truncate">{detail.student.name}</h2>
                    <div className="text-xs sm:text-sm text-on-surface-variant flex items-center gap-2 flex-wrap">
                      <span className="font-mono font-semibold text-on-surface">
                        {detail.student.admissionNumber}
                      </span>
                      {detail.student.fatherName && <span>• Father: {detail.student.fatherName}</span>}
                    </div>
                    {detail.student.classes.length > 0 && (
                      <div className="text-xs font-semibold text-primary pt-0.5">
                        {detail.student.classes.join(' • ')}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0 flex-wrap">
                    {(() => {
                      const dial = detail.student.whatsappNumber || detail.student.phone;
                      const waUrl = buildParentWhatsAppUrl({
                        phone: dial,
                        studentName: detail.student.name,
                        className: detail.student.classes[0],
                      });
                      return (
                        <>
                          {waUrl && (
                            <a
                              href={waUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 min-h-[42px] px-4 rounded-full bg-emerald-600 text-white text-xs font-semibold hover:brightness-110 transition-all"
                            >
                              <MessageCircle className="w-4 h-4" /> WhatsApp
                            </a>
                          )}
                          {dial && (
                            <a
                              href={`tel:${dial}`}
                              className="inline-flex items-center gap-1.5 min-h-[42px] px-4 rounded-full border border-outline-variant/75 text-xs font-semibold text-on-surface hover:bg-surface-container"
                            >
                              <Phone className="w-4 h-4 text-primary" /> Call
                            </a>
                          )}
                        </>
                      );
                    })()}

                    <M3Button
                      size="sm"
                      onClick={handleDownloadA5Pdf}
                      disabled={downloadingPdf}
                    >
                      <Download className="w-4 h-4" />
                      {downloadingPdf ? 'Generating...' : 'A5 Absences PDF'}
                    </M3Button>
                  </div>
                </div>

                {/* KPI Strip — 2x2 on mobile for generous spaciousness */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="p-4 rounded-2xl bg-surface-container">
                    <div className="text-xs font-medium text-on-surface-variant">Sessions</div>
                    <div className="text-xl font-bold mt-1 tabular-nums">{detail.summary.total}</div>
                  </div>
                  <div className="p-4 rounded-2xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                    <div className="text-xs font-medium">Present</div>
                    <div className="text-xl font-bold mt-1 tabular-nums">
                      {detail.summary.present + detail.summary.late}
                    </div>
                  </div>
                  <div className="p-4 rounded-2xl bg-error-container text-on-error-container">
                    <div className="text-xs font-medium opacity-90">Absent</div>
                    <div className="text-xl font-bold mt-1 tabular-nums">{detail.summary.absent}</div>
                  </div>
                  <div className="p-4 rounded-2xl bg-primary-container text-on-primary-container">
                    <div className="text-xs font-medium opacity-90">Rate</div>
                    <div className="text-xl font-bold mt-1 tabular-nums">{detail.summary.attendanceRate}%</div>
                  </div>
                </div>
              </M3Card>

              {/* Parent Home Access — Self-Service via Student ID + Parent Mobile */}
              {parentLink && (
                <M3Card variant="outlined" className="p-5 sm:p-6 space-y-4">
                  <div className="flex items-start justify-between gap-3 flex-wrap">
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-2xl bg-secondary-container text-on-secondary-container flex items-center justify-center shrink-0">
                        <ShieldCheck className="w-5 h-5" />
                      </div>
                      <div className="space-y-0.5 min-w-0">
                        <h3 className="text-base font-bold">Parent Portal Access</h3>
                        <p className="text-xs text-on-surface-variant leading-relaxed">
                          Parents sign in on <span className="font-mono">/parent</span> with
                          father&apos;s or mother&apos;s registered mobile number.
                          {parentLink.viewCount > 0
                            ? ` Viewed ${parentLink.viewCount} ${parentLink.viewCount === 1 ? 'time' : 'times'}.`
                            : ' Not viewed yet.'}
                        </p>
                      </div>
                    </div>

                    <span
                      className={`text-xs font-semibold px-3 py-1 rounded-full shrink-0 ${
                        parentLink.enabled
                          ? 'bg-primary-container text-on-primary-container'
                          : 'bg-error-container text-on-error-container'
                      }`}
                    >
                      {parentLink.enabled ? 'Active' : 'Paused'}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <M3Button
                      size="sm"
                      variant="outlined"
                      disabled={parentLinkBusy}
                      onClick={() => handleUpdateParentLink({ enabled: !parentLink.enabled })}
                    >
                      {parentLink.enabled ? (
                        <>
                          <PauseCircle className="w-4 h-4" /> Pause Access
                        </>
                      ) : (
                        <>
                          <PlayCircle className="w-4 h-4" /> Resume Access
                        </>
                      )}
                    </M3Button>

                    <M3Button
                      size="sm"
                      variant="text"
                      disabled={parentLinkBusy}
                      onClick={() => setResetConfirmOpen(true)}
                    >
                      <RefreshCw className="w-4 h-4" /> Sign Out Saved Devices
                    </M3Button>
                  </div>
                </M3Card>
              )}

              {/* Attendance Heatmap Card */}
              <M3Card variant="elevated" className="p-5 sm:p-6 space-y-4">
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <div>
                    <h3 className="text-base font-bold flex items-center gap-2">
                      <Flame className="w-4.5 h-4.5 text-primary" /> Attendance Heatmap
                    </h3>
                    <p className="text-xs text-on-surface-variant mt-0.5">
                      Tap any colored day to inspect class &amp; status
                    </p>
                  </div>

                  <div className="inline-flex rounded-xl bg-surface border border-outline-variant/50 p-1 gap-1">
                    <button
                      type="button"
                      onClick={() => setHeatmapMode('MONTH')}
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                        heatmapMode === 'MONTH'
                          ? 'bg-secondary-container text-on-secondary-container'
                          : 'text-on-surface-variant'
                      }`}
                    >
                      Month
                    </button>
                    <button
                      type="button"
                      onClick={() => setHeatmapMode('QUARTER')}
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                        heatmapMode === 'QUARTER'
                          ? 'bg-secondary-container text-on-secondary-container'
                          : 'text-on-surface-variant'
                      }`}
                    >
                      12 Weeks
                    </button>
                  </div>
                </div>

                {heatmapMode === 'MONTH' ? (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-bold text-on-surface">
                        {format(cursorMonth, 'MMMM yyyy')}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setCursorMonth((m) => subMonths(m, 1))}
                          aria-label="Previous month"
                          className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-surface-container-high cursor-pointer"
                        >
                          <ChevronLeft className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setCursorMonth((m) => addMonths(m, 1))}
                          aria-label="Next month"
                          className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-surface-container-high cursor-pointer"
                        >
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-7 gap-2 text-center">
                      {WEEKDAYS.map((w) => (
                        <div key={w} className="text-[11px] font-semibold text-on-surface-variant py-1">
                          {w}
                        </div>
                      ))}
                      {Array.from({ length: monthLeadingBlanks }).map((_, i) => (
                        <div key={`b-${i}`} className="h-10 sm:h-11" />
                      ))}
                      {monthDays.map((dayObj) => {
                        const dateStr = format(dayObj, 'yyyy-MM-dd');
                        const st = getPrimaryStatusForDate(dateStr);
                        const isPicked = selectedDay === dateStr;
                        return (
                          <button
                            key={dateStr}
                            type="button"
                            onClick={() => setSelectedDay(dateStr)}
                            title={`${dateStr}${st ? ` • ${st}` : ''}`}
                            className={`h-10 sm:h-11 rounded-2xl border text-xs font-bold flex items-center justify-center transition-all cursor-pointer active:scale-95 ${getStatusCellStyle(
                              st
                            )} ${isPicked ? 'ring-2 ring-primary ring-offset-2 ring-offset-surface' : ''}`}
                          >
                            {format(dayObj, 'd')}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div className="overflow-x-auto pb-1">
                    <div className="inline-flex gap-2 min-w-full justify-between">
                      {quarterWeeks.map((week, wIdx) => (
                        <div key={wIdx} className="flex flex-col gap-2">
                          {week.map((dayObj) => {
                            const dateStr = format(dayObj, 'yyyy-MM-dd');
                            const st = getPrimaryStatusForDate(dateStr);
                            const isPicked = selectedDay === dateStr;
                            return (
                              <button
                                key={dateStr}
                                type="button"
                                onClick={() => setSelectedDay(dateStr)}
                                title={`${dateStr}${st ? ` • ${st}` : ' • No class'}`}
                                className={`w-7 h-7 sm:w-8 sm:h-8 rounded-lg border text-[10px] font-bold flex items-center justify-center cursor-pointer transition-transform active:scale-90 ${getStatusCellStyle(
                                  st
                                )} ${
                                  isPicked
                                    ? 'ring-2 ring-primary ring-offset-2 ring-offset-surface'
                                    : ''
                                }`}
                              >
                                {st ? st[0] : ''}
                              </button>
                            );
                          })}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Legend */}
                <div className="flex items-center gap-4 text-xs text-on-surface-variant flex-wrap pt-1">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded bg-emerald-500/85 inline-block" /> Present
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded bg-error inline-block" /> Absent
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded bg-amber-500/85 inline-block" /> Late
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded bg-surface-container border border-outline-variant/50 inline-block" />{' '}
                    No Record
                  </span>
                </div>

                {/* Selected Day Inspection Banner */}
                {selectedDay && (
                  <div className="p-4 rounded-2xl bg-surface-container border border-outline-variant/40 text-xs space-y-1.5">
                    <div className="font-bold text-sm text-on-surface">
                      {format(parseISO(selectedDay), 'EEE, d MMM yyyy')}
                    </div>
                    {selectedDayEntries.length === 0 ? (
                      <div className="text-on-surface-variant">
                        No attendance recorded on this date.
                      </div>
                    ) : (
                      selectedDayEntries.map((entry) => (
                        <div
                          key={entry.recordId}
                          className="flex items-center justify-between gap-2 pt-0.5"
                        >
                          <span className="text-on-surface-variant truncate">
                            {entry.className} ({entry.sessionLabel})
                          </span>
                          <span
                            className={`font-semibold px-2.5 py-0.5 rounded-full text-[11px] ${
                              entry.status === 'ABSENT'
                                ? 'bg-error-container text-on-error-container'
                                : 'bg-primary-container text-on-primary-container'
                            }`}
                          >
                            {entry.status}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </M3Card>

              {/* Session Log (Absences Only vs All) */}
              <M3Card variant="elevated" className="p-5 sm:p-6 space-y-4">
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <h3 className="text-base font-bold">
                    {logFilter === 'ABSENT'
                      ? `Absent Dates (${detail.summary.absent})`
                      : `All Recorded Dates (${detail.history.length})`}
                  </h3>
                  <div className="flex gap-2">
                    <M3Chip
                      selected={logFilter === 'ABSENT'}
                      onClick={() => setLogFilter('ABSENT')}
                    >
                      <UserX className="w-3.5 h-3.5" /> Absences Only
                    </M3Chip>
                    <M3Chip selected={logFilter === 'ALL'} onClick={() => setLogFilter('ALL')}>
                      <UserCheck className="w-3.5 h-3.5" /> All
                    </M3Chip>
                  </div>
                </div>

                {filteredLogs.length === 0 ? (
                  <p className="text-sm text-on-surface-variant py-2">
                    {logFilter === 'ABSENT'
                      ? 'No absences recorded for this student.'
                      : 'No attendance history recorded yet.'}
                  </p>
                ) : (
                  <div className="divide-y divide-outline-variant/30 -mx-5 sm:-mx-6 max-h-72 overflow-y-auto">
                    {filteredLogs.map((row) => (
                      <div
                        key={row.recordId}
                        className="flex items-center justify-between gap-3 px-5 sm:px-6 py-3.5 text-xs sm:text-sm"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="font-semibold text-on-surface">
                            {row.date} • {row.sessionLabel}
                          </div>
                          <div className="text-xs text-on-surface-variant truncate">
                            {row.className} • By {row.markedBy}
                          </div>
                        </div>
                        <span
                          className={`px-3 py-1 rounded-full text-xs font-semibold shrink-0 ${
                            row.status === 'ABSENT'
                              ? 'bg-error-container text-on-error-container'
                              : row.status === 'LATE'
                              ? 'bg-tertiary-container text-on-tertiary-container'
                              : 'bg-primary-container text-on-primary-container'
                          }`}
                        >
                          {row.status}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </M3Card>
            </div>
          )}
        </div>
      </div>

      {/* Confirm Sign Out Saved Devices Sheet */}
      <M3BottomSheet
        open={resetConfirmOpen}
        onClose={() => setResetConfirmOpen(false)}
        title="Sign Out All Saved Devices?"
        subtitle={detail ? `${detail.student.name} (${detail.student.admissionNumber})` : undefined}
      >
        <div className="space-y-5">
          <p className="text-sm text-on-surface-variant leading-relaxed">
            Any phone that previously saved this student will be signed out immediately. Parents can
            sign back in anytime with the registered father&apos;s or mother&apos;s mobile number.
          </p>
          <div className="flex flex-col-reverse sm:flex-row gap-2.5">
            <M3Button
              variant="outlined"
              fullWidth
              disabled={parentLinkBusy}
              onClick={() => setResetConfirmOpen(false)}
            >
              Cancel
            </M3Button>
            <M3Button
              variant="danger"
              fullWidth
              disabled={parentLinkBusy}
              onClick={() => handleUpdateParentLink({ regenerate: true })}
            >
              <RefreshCw className={`w-4 h-4 ${parentLinkBusy ? 'animate-spin' : ''}`} />
              {parentLinkBusy ? 'Signing out...' : 'Sign Out Saved Devices'}
            </M3Button>
          </div>
        </div>
      </M3BottomSheet>
    </div>
  );
};
