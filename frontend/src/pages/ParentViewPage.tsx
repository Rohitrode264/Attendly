import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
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
  AlertCircle,
  Archive,
  CalendarOff,
  ChevronLeft,
  ChevronRight,
  Download,
  Flame,
  Moon,
  ShieldCheck,
  Smartphone,
  Sun,
  Trash2,
  UserCheck,
  UserX,
} from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { M3Button, M3Card, M3Chip } from '../components/m3/M3Components';
import { useTheme } from '../context/ThemeContext';
import { publicApi } from '../lib/api';
import {
  getSavedParentChildren,
  removeSavedParentChild,
  saveParentChildLink,
} from '../lib/parentLinks';

type SimpleStatus = 'PRESENT' | 'ABSENT';

interface ParentHistoryEntry {
  date: string;
  className: string;
  sessionLabel: string;
  status: SimpleStatus;
}

interface ParentHoliday {
  date: string;
  kind: string;
  title: string;
}

interface ParentEnrollmentInfo {
  className: string;
  academicYear: string;
  status: string;
  isExpired: boolean;
  expiredReason: string | null;
  expiresAt: string | null;
}

interface ParentViewData {
  student: {
    admissionNumber: string;
    name: string;
    status: string;
    classes: string[];
    activeClasses?: string[];
    expiredClasses?: string[];
    isExpired?: boolean;
    academicStatus?: 'ACTIVE' | 'EXPIRED' | 'DROPPED';
    academicLabel?: string;
    academicYear?: string;
    enrollments?: ParentEnrollmentInfo[];
  };
  summary: {
    total: number;
    present: number;
    absent: number;
    attendanceRate: number;
  };
  history: ParentHistoryEntry[];
  holidays: ParentHoliday[];
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function getCellStyle(status?: SimpleStatus, isHoliday?: boolean): string {
  if (status === 'ABSENT') return 'bg-error text-on-error border-error/60';
  if (status === 'PRESENT') return 'bg-emerald-500/85 text-white border-emerald-600/40';
  if (isHoliday) return 'bg-secondary-container text-on-secondary-container border-secondary/35';
  return 'bg-surface-container text-on-surface-variant border-outline-variant/30';
}

export const ParentViewPage: React.FC = () => {
  const { token } = useParams<{ token: string }>();
  const navigate = useNavigate();
  const { isDark, toggleDark } = useTheme();

  const [data, setData] = useState<ParentViewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [errorCode, setErrorCode] = useState('');

  const [heatmapMode, setHeatmapMode] = useState<'MONTH' | 'QUARTER'>('MONTH');
  const [cursorMonth, setCursorMonth] = useState<Date>(() => startOfMonth(new Date()));
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [logFilter, setLogFilter] = useState<'ABSENT' | 'ALL'>('ABSENT');
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  const otherSavedCount = useMemo(() => {
    if (!token) return 0;
    return getSavedParentChildren().filter((c) => c.token !== token).length;
  }, [token]);

  const loadData = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setErrorMsg('');
    setErrorCode('');
    try {
      const res = await publicApi.get<ParentViewData>(`/parent/students/${encodeURIComponent(token)}`);
      setData(res.data);

      // Remember this child on the parent's phone so returning visits are 1 tap
      saveParentChildLink({
        token,
        name: res.data.student.name,
        admissionNumber: res.data.student.admissionNumber,
        classes: res.data.student.classes,
        attendanceRate: res.data.summary.attendanceRate,
        isExpired: res.data.student.isExpired,
        academicLabel: res.data.student.academicLabel,
        academicStatus: res.data.student.academicStatus,
      });

      const latestDate = res.data.history?.[0]?.date;
      if (latestDate) {
        try {
          setCursorMonth(startOfMonth(parseISO(latestDate)));
        } catch {
          // keep current month
        }
      }
    } catch (err: unknown) {
      const response = (err as { response?: { data?: { error?: string; code?: string } } })?.response;
      setData(null);
      setErrorCode(response?.data?.code || '');
      setErrorMsg(
        response?.data?.error ||
          'Unable to load attendance right now. Please check your connection and try again.'
      );
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const historyByDate = useMemo(() => {
    const map = new Map<string, ParentHistoryEntry[]>();
    for (const item of data?.history || []) {
      const list = map.get(item.date) || [];
      list.push(item);
      map.set(item.date, list);
    }
    return map;
  }, [data]);

  const holidayByDate = useMemo(() => {
    const map = new Map<string, ParentHoliday>();
    for (const h of data?.holidays || []) map.set(h.date, h);
    return map;
  }, [data]);

  const getPrimaryStatus = (dateStr: string): SimpleStatus | undefined => {
    const entries = historyByDate.get(dateStr);
    if (!entries || entries.length === 0) return undefined;
    return entries.some((e) => e.status === 'ABSENT') ? 'ABSENT' : 'PRESENT';
  };

  const monthDays = useMemo(
    () =>
      eachDayOfInterval({
        start: startOfMonth(cursorMonth),
        end: endOfMonth(cursorMonth),
      }),
    [cursorMonth]
  );
  const monthLeadingBlanks = getDay(startOfMonth(cursorMonth));

  const quarterWeeks = useMemo(() => {
    const end = endOfWeek(new Date(), { weekStartsOn: 0 });
    const start = startOfWeek(subWeeks(end, 11), { weekStartsOn: 0 });
    const days = eachDayOfInterval({ start, end });
    const weeks: Date[][] = [];
    for (let i = 0; i < days.length; i += 7) weeks.push(days.slice(i, i + 7));
    return weeks.map((w) =>
      w.length === 7 ? w : Array.from({ length: 7 }, (_, i) => addDays(w[0], i))
    );
  }, []);

  const filteredLogs = useMemo(() => {
    const list = data?.history || [];
    return logFilter === 'ABSENT' ? list.filter((h) => h.status === 'ABSENT') : list;
  }, [data, logFilter]);

  const selectedDayEntries = selectedDay ? historyByDate.get(selectedDay) || [] : [];
  const selectedDayHoliday = selectedDay ? holidayByDate.get(selectedDay) : undefined;

  const handleDownloadPdf = async () => {
    if (!token || !data) return;
    setDownloadingPdf(true);
    try {
      const res = await publicApi.get(
        `/parent/students/${encodeURIComponent(token)}/absent-pdf`,
        { responseType: 'blob' }
      );
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Absences_${data.student.admissionNumber}_A5.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setDownloadingPdf(false);
    }
  };

  const handleForgetDevice = () => {
    if (!token) return;
    removeSavedParentChild(token);
    navigate('/parent', { replace: true });
  };

  return (
    <div className="min-h-dvh bg-surface text-on-surface flex flex-col">
      <header className="sticky top-0 z-20 bg-surface/95 backdrop-blur-md border-b border-outline-variant/30">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 py-3.5 flex items-center justify-between gap-3">
          <BrandLogo size="sm" />
          <div className="flex items-center gap-2 shrink-0">
            <Link
              to="/parent"
              className="text-xs font-semibold text-primary px-3 py-2 rounded-full bg-primary-container/50 hover:bg-primary-container transition-colors whitespace-nowrap"
            >
              {otherSavedCount > 0 ? 'Switch Child' : 'Family Home'}
            </Link>
            <button
              type="button"
              onClick={toggleDark}
              aria-label="Toggle theme"
              className="w-10 h-10 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container transition-colors cursor-pointer"
            >
              {isDark ? <Sun className="w-4.5 h-4.5" /> : <Moon className="w-4.5 h-4.5" />}
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-3xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
        {loading ? (
          <div className="space-y-4">
            <div className="h-44 rounded-[28px] bg-surface-container animate-pulse" />
            <div className="h-72 rounded-[28px] bg-surface-container animate-pulse" />
          </div>
        ) : errorMsg || !data ? (
          <M3Card variant="elevated" className="p-7 sm:p-8 text-center space-y-4">
            <div className="w-12 h-12 rounded-full bg-error-container text-on-error-container flex items-center justify-center mx-auto">
              <AlertCircle className="w-6 h-6" />
            </div>
            <div className="space-y-1.5 max-w-md mx-auto">
              <h1 className="text-xl font-bold">
                {errorCode === 'LINK_REVOKED'
                  ? 'Please Sign In Again'
                  : errorCode === 'ACCESS_PAUSED'
                  ? 'Access Paused'
                  : 'Unable to Load Attendance'}
              </h1>
              <p className="text-sm text-on-surface-variant leading-relaxed">
                {errorCode === 'LINK_REVOKED'
                  ? 'Access on saved devices was reset by New Career Point. Enter father’s or mother’s registered mobile number to view attendance again.'
                  : errorMsg}
              </p>
            </div>
            <div className="flex items-center justify-center gap-2.5 flex-wrap pt-2">
              {errorCode === 'LINK_REVOKED' && token && (
                <M3Button variant="outlined" size="sm" onClick={handleForgetDevice}>
                  <Trash2 className="w-4 h-4" /> Remove From Phone
                </M3Button>
              )}
              <M3Button size="sm" onClick={() => navigate('/parent')}>
                Go to Parent Portal
              </M3Button>
            </div>
          </M3Card>
        ) : (
          <>
            {/* Archived Banner when Academic Year has Expired / Completed */}
            {data.student.isExpired && (
              <div className="p-4 rounded-2xl bg-secondary-container text-on-secondary-container flex items-start gap-3 text-xs sm:text-sm leading-relaxed">
                <Archive className="w-5 h-5 shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold">
                    {data.student.academicLabel || 'Academic Year Ended'} — Read-Only Archive
                  </div>
                  <p className="opacity-85 mt-0.5">
                    This academic session has concluded. Past attendance records and the A5
                    absences PDF remain available for reference.
                  </p>
                </div>
              </div>
            )}

            {/* Child Summary + PDF Download */}
            <M3Card variant="elevated" className="p-5 sm:p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
                <div className="space-y-1.5 min-w-0">
                  <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-primary bg-primary-container/60 px-2.5 py-1 rounded-full">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    {data.student.isExpired ? 'Archived Family View' : 'Read-only Family View'}
                  </div>
                  <h1 className="text-xl sm:text-2xl font-bold tracking-tight pt-1 break-words">
                    {data.student.name}
                  </h1>
                  <div className="text-xs sm:text-sm text-on-surface-variant flex items-center gap-2 flex-wrap">
                    <span className="font-mono font-semibold text-on-surface">
                      {data.student.admissionNumber}
                    </span>
                    {data.student.classes.length > 0 && (
                      <span className={data.student.isExpired ? 'font-medium' : 'text-primary font-semibold'}>
                        • {data.student.classes.join(', ')}
                      </span>
                    )}
                  </div>
                  {!data.student.isExpired &&
                    data.student.expiredClasses &&
                    data.student.expiredClasses.length > 0 && (
                      <div className="text-xs text-on-surface-variant pt-0.5">
                        Previous completed: {data.student.expiredClasses.join(', ')}
                      </div>
                    )}
                </div>

                <M3Button
                  size="sm"
                  onClick={handleDownloadPdf}
                  disabled={downloadingPdf}
                  className="self-start sm:self-auto"
                >
                  <Download className="w-4 h-4" />
                  {downloadingPdf ? 'Generating...' : 'A5 Absences PDF'}
                </M3Button>
              </div>

              {/* Calm 2x2 Mobile KPI Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-4 rounded-2xl bg-surface-container">
                  <div className="text-xs font-medium text-on-surface-variant">Total Days</div>
                  <div className="text-2xl font-bold mt-1 tabular-nums">{data.summary.total}</div>
                </div>
                <div className="p-4 rounded-2xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                  <div className="text-xs font-medium">Present</div>
                  <div className="text-2xl font-bold mt-1 tabular-nums">{data.summary.present}</div>
                </div>
                <div className="p-4 rounded-2xl bg-error-container text-on-error-container">
                  <div className="text-xs font-medium opacity-90">Absent</div>
                  <div className="text-2xl font-bold mt-1 tabular-nums">{data.summary.absent}</div>
                </div>
                <div className="p-4 rounded-2xl bg-primary-container text-on-primary-container">
                  <div className="text-xs font-medium opacity-90">Rate</div>
                  <div className="text-2xl font-bold mt-1 tabular-nums">
                    {data.summary.attendanceRate}%
                  </div>
                </div>
              </div>
            </M3Card>

            {/* Attendance Heatmap */}
            <M3Card variant="elevated" className="p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div>
                  <h2 className="text-base font-bold flex items-center gap-2">
                    <Flame className="w-4.5 h-4.5 text-primary" /> Attendance Calendar
                  </h2>
                  <p className="text-xs text-on-surface-variant mt-0.5">
                    Tap any date to check status or holiday info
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
                      const st = getPrimaryStatus(dateStr);
                      const isHol = holidayByDate.has(dateStr);
                      const isPicked = selectedDay === dateStr;
                      return (
                        <button
                          key={dateStr}
                          type="button"
                          onClick={() => setSelectedDay(dateStr)}
                          className={`h-10 sm:h-11 rounded-2xl border text-xs font-bold flex items-center justify-center transition-all cursor-pointer active:scale-95 ${getCellStyle(
                            st,
                            isHol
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
                          const st = getPrimaryStatus(dateStr);
                          const isHol = holidayByDate.has(dateStr);
                          const isPicked = selectedDay === dateStr;
                          return (
                            <button
                              key={dateStr}
                              type="button"
                              onClick={() => setSelectedDay(dateStr)}
                              title={dateStr}
                              className={`w-7 h-7 sm:w-8 sm:h-8 rounded-lg border text-[10px] font-bold flex items-center justify-center cursor-pointer transition-transform active:scale-90 ${getCellStyle(
                                st,
                                isHol
                              )} ${
                                isPicked ? 'ring-2 ring-primary ring-offset-2 ring-offset-surface' : ''
                              }`}
                            >
                              {st ? st[0] : isHol ? 'H' : ''}
                            </button>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex items-center gap-4 text-xs text-on-surface-variant flex-wrap pt-1">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded bg-emerald-500/85 inline-block" /> Present
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded bg-error inline-block" /> Absent
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded bg-secondary-container inline-block" /> Holiday
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded bg-surface-container border border-outline-variant/50 inline-block" />{' '}
                  No Class
                </span>
              </div>

              {selectedDay && (
                <div className="p-4 rounded-2xl bg-surface-container border border-outline-variant/35 text-xs space-y-2">
                  <div className="font-bold text-sm text-on-surface">
                    {format(parseISO(selectedDay), 'EEE, d MMM yyyy')}
                  </div>
                  {selectedDayHoliday && (
                    <div className="flex items-center gap-1.5 text-on-secondary-container bg-secondary-container px-3 py-1.5 rounded-xl font-medium">
                      <CalendarOff className="w-3.5 h-3.5 shrink-0" />
                      <span>Holiday: {selectedDayHoliday.title}</span>
                    </div>
                  )}
                  {selectedDayEntries.length === 0 ? (
                    <div className="text-on-surface-variant">
                      No attendance recorded on this date.
                    </div>
                  ) : (
                    selectedDayEntries.map((entry, idx) => (
                      <div
                        key={`${entry.date}-${entry.className}-${idx}`}
                        className="flex items-center justify-between gap-2"
                      >
                        <span className="text-on-surface-variant truncate">
                          {entry.className} ({entry.sessionLabel})
                        </span>
                        <span
                          className={`font-semibold px-2.5 py-0.5 rounded-full text-[11px] shrink-0 ${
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

            {/* Attendance History Log */}
            <M3Card variant="elevated" className="p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <h2 className="text-base font-bold">
                  {logFilter === 'ABSENT'
                    ? `Absent Dates (${data.summary.absent})`
                    : `All Recorded Days (${data.history.length})`}
                </h2>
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
                    ? 'Great! No absences recorded.'
                    : 'No attendance history recorded yet.'}
                </p>
              ) : (
                <div className="divide-y divide-outline-variant/30 -mx-5 sm:-mx-6 max-h-80 overflow-y-auto">
                  {filteredLogs.map((row, idx) => (
                    <div
                      key={`${row.date}-${row.className}-${row.sessionLabel}-${idx}`}
                      className="flex items-center justify-between gap-3 px-5 sm:px-6 py-3.5 text-xs sm:text-sm"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="font-semibold text-on-surface">
                          {row.date} • {row.sessionLabel}
                        </div>
                        <div className="text-xs text-on-surface-variant truncate">
                          {row.className}
                        </div>
                      </div>
                      <span
                        className={`px-3 py-1 rounded-full text-xs font-semibold shrink-0 ${
                          row.status === 'ABSENT'
                            ? 'bg-error-container text-on-error-container'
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

            {/* Saved on Phone Tip */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-4 rounded-2xl bg-surface-container-low border border-outline-variant/30 text-xs text-on-surface-variant">
              <div className="flex items-start gap-2.5 leading-relaxed">
                <Smartphone className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                <span>
                  Saved on this device for 1-tap access. Add this page to your phone&apos;s Home
                  Screen to check anytime.
                </span>
              </div>
              <button
                type="button"
                onClick={handleForgetDevice}
                className="text-xs font-semibold text-error hover:bg-error/10 px-3 py-1.5 rounded-full cursor-pointer whitespace-nowrap self-start sm:self-auto"
              >
                Remove from phone
              </button>
            </div>
          </>
        )}
      </main>

      <footer className="py-6 text-center text-xs text-on-surface-variant">
        Attendly • By New Career Point
      </footer>
    </div>
  );
};
