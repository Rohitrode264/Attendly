import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  CalendarOff,
  ChevronRight,
  Clock,
  MessageCircle,
  Phone,
  Trash2,
  UserCheck,
  UserX,
} from 'lucide-react';
import { AttendanceCalendarBoard } from '../components/m3/AttendanceCalendarBoard';
import { HolidayAssignSheet } from '../components/m3/HolidayAssignSheet';
import { M3Button, M3Card } from '../components/m3/M3Components';
import { api } from '../lib/api';
import { ClassReasonKind, getClassReasonKindMeta, getHolidayKindMeta, HolidayKind } from '../lib/attendanceMeta';
import { buildParentWhatsAppUrl } from '../lib/whatsapp';

interface SummaryData {
  date: string;
  holiday: { date: string; kind?: HolidayKind; title: string; note?: string } | null;
  totalActiveClasses: number;
  classesMarkedToday: number;
  classesOffToday?: number;
  classesPendingToday: number;
  pendingClasses: Array<{ id: string; name: string; academicYear: string }>;
  reasonClasses?: Array<{
    id: string;
    name: string;
    academicYear: string;
    kind: ClassReasonKind;
    reason: string;
  }>;
  totalStudentsMarked: number;
  totalPresent: number;
  totalAbsent: number;
  overallRate: number;
  absenteesToday: Array<{
    recordId: string;
    className: string;
    studentName: string;
    admissionNumber: string;
    phone: string;
    whatsappNumber?: string;
    fatherName?: string;
    note?: string;
  }>;
  lowAttendanceAlerts: Array<{
    studentId: string;
    admissionNumber: string;
    studentName: string;
    className: string;
    phone: string;
    whatsappNumber?: string;
    total: number;
    absent: number;
    consecutiveAbsent: number;
    attendanceRate: number;
  }>;
}

export const CoordinatorDashboardPage: React.FC = () => {
  const navigate = useNavigate();
  const [data, setData] = useState<SummaryData | null>(null);
  const [loading, setLoading] = useState(true);
  const [holidayOpen, setHolidayOpen] = useState(false);

  const loadSummary = useCallback(() => {
    setLoading(true);
    api
      .get('/attendance/analytics/summary')
      .then((res) => setData(res.data))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  const handleClearHoliday = async () => {
    if (!data?.holiday) return;
    await api.delete(`/attendance/holidays/${data.holiday.date}`);
    loadSummary();
  };

  if (loading && !data) {
    return <div className="h-44 rounded-3xl bg-surface-container animate-pulse" />;
  }

  if (!data) {
    return <div className="text-sm text-on-surface-variant">Could not load overview.</div>;
  }

  const holidayMeta = data.holiday ? getHolidayKindMeta(data.holiday.kind) : null;

  return (
    <div className="space-y-6 sm:space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">Coordinator Overview</h1>
          <p className="text-xs sm:text-sm text-on-surface-variant mt-1">
            Daily pulse &amp; monthly attendance calendar
          </p>
        </div>

        {data.holiday ? (
          <M3Button variant="outlined" size="sm" onClick={handleClearHoliday} className="self-start sm:self-auto">
            <Trash2 className="w-4 h-4" /> Remove Holiday ({data.holiday.title})
          </M3Button>
        ) : (
          <M3Button variant="tonal" size="sm" onClick={() => setHolidayOpen(true)} className="self-start sm:self-auto">
            <CalendarOff className="w-4 h-4" /> Mark Today Holiday
          </M3Button>
        )}
      </div>

      {data.holiday && holidayMeta && (
        <div className="p-4 rounded-2xl bg-secondary-container text-on-secondary-container flex items-center gap-3 text-xs sm:text-sm font-medium">
          <CalendarOff className="w-4.5 h-4.5 shrink-0" />
          <span>
            Today is marked as <strong>{holidayMeta.label}</strong>: {data.holiday.title}
            {data.holiday.note ? ` — ${data.holiday.note}` : ''}
          </span>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5 sm:gap-4">
        <M3Card variant="elevated" className="p-4 sm:p-5 space-y-1">
          <div className="text-xs font-medium text-on-surface-variant">Classes Marked</div>
          <div className="text-2xl font-bold tracking-tight tabular-nums">
            {data.classesMarkedToday}/{data.totalActiveClasses}
          </div>
          <div className="text-xs text-on-surface-variant">
            {data.classesPendingToday} pending
            {data.classesOffToday ? ` • ${data.classesOffToday} off` : ''}
          </div>
        </M3Card>

        <M3Card variant="elevated" className="p-4 sm:p-5 space-y-1 bg-primary-container text-on-primary-container">
          <div className="text-xs font-medium opacity-90">Attendance Rate</div>
          <div className="text-2xl font-bold tracking-tight tabular-nums">{data.overallRate}%</div>
          <div className="text-xs opacity-85">{data.totalPresent} present</div>
        </M3Card>

        <M3Card variant="elevated" className="p-4 sm:p-5 space-y-1 bg-error-container text-on-error-container">
          <div className="text-xs font-medium opacity-90">Absent Today</div>
          <div className="text-2xl font-bold tracking-tight tabular-nums">{data.totalAbsent}</div>
          <div className="text-xs opacity-85">Across marked classes</div>
        </M3Card>

        <M3Card variant="elevated" className="p-4 sm:p-5 space-y-1">
          <div className="text-xs font-medium text-on-surface-variant">Students Marked</div>
          <div className="text-2xl font-bold tracking-tight tabular-nums">{data.totalStudentsMarked}</div>
          <div className="text-xs text-on-surface-variant">Total checked</div>
        </M3Card>
      </div>

      {/* Interactive Monthly Attendance Calendar & Multi-Class Holiday/Reason Management */}
      <section className="space-y-4">
        <div className="px-1">
          <h2 className="text-base sm:text-lg font-bold tracking-tight">
            Monthly Calendar &amp; Holiday Manager
          </h2>
          <p className="text-xs sm:text-sm text-on-surface-variant mt-0.5 leading-relaxed">
            View marked/total classes per day, mark past unmarked days as holiday, or assign reasons to multiple classes at once
          </p>
        </div>
        <AttendanceCalendarBoard onHolidayOrReasonUpdated={loadSummary} />
      </section>

      {/* Pending Classes Quick Jump */}
      {data.pendingClasses.length > 0 && !data.holiday && (
        <M3Card variant="elevated" className="p-5 sm:p-6 space-y-3.5">
          <h2 className="text-base font-bold flex items-center gap-2.5">
            <Clock className="w-4.5 h-4.5 text-primary" /> Pending Roll Call Today ({data.pendingClasses.length})
          </h2>
          <div className="flex flex-wrap gap-2.5">
            {data.pendingClasses.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => navigate(`/classes/${c.id}/take?date=${data.date}`)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-surface-container hover:bg-primary-container hover:text-on-primary-container text-xs font-semibold transition-colors cursor-pointer"
              >
                <span>{c.name}</span>
                <ChevronRight className="w-3.5 h-3.5 opacity-70" />
              </button>
            ))}
          </div>
        </M3Card>
      )}

      {/* Classes Marked Off / Holiday Today */}
      {data.reasonClasses && data.reasonClasses.length > 0 && !data.holiday && (
        <M3Card variant="elevated" className="p-5 sm:p-6 space-y-3.5">
          <h2 className="text-base font-bold flex items-center gap-2.5">
            <CalendarOff className="w-4.5 h-4.5 text-secondary" /> Classes Off / Holiday Today ({data.reasonClasses.length})
          </h2>
          <div className="flex flex-wrap gap-2.5">
            {data.reasonClasses.map((c) => {
              const meta = getClassReasonKindMeta(c.kind);
              return (
                <div
                  key={c.id}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-secondary-container text-on-secondary-container text-xs font-semibold"
                >
                  <span>{c.name}</span>
                  <span className="opacity-75">• {meta.shortLabel}: {c.reason}</span>
                </div>
              );
            })}
          </div>
        </M3Card>
      )}

      {/* Low Attendance & Consecutive Absence Alerts */}
      {data.lowAttendanceAlerts.length > 0 && (
        <M3Card variant="elevated" className="p-5 sm:p-6 space-y-4 border border-error/25">
          <h2 className="text-base font-bold flex items-center gap-2.5 text-error">
            <AlertTriangle className="w-4.5 h-4.5" /> Needs Attention — Last 30 Days ({data.lowAttendanceAlerts.length})
          </h2>
          <div className="divide-y divide-outline-variant/35 -mx-5 sm:-mx-6">
            {data.lowAttendanceAlerts.map((stu) => {
              const dial = stu.whatsappNumber || stu.phone;
              const waUrl = buildParentWhatsAppUrl({
                phone: dial,
                studentName: stu.studentName,
                className: stu.className,
              });
              return (
                <div
                  key={stu.studentId}
                  className="px-5 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="text-sm sm:text-base font-semibold truncate">
                      {stu.studentName}{' '}
                      <span className="font-mono text-xs text-on-surface-variant font-normal">
                        ({stu.admissionNumber})
                      </span>
                    </div>
                    <div className="text-xs text-on-surface-variant flex items-center gap-2 flex-wrap">
                      <span>
                        {stu.className} •{' '}
                        <strong className="text-error">{stu.attendanceRate}%</strong> ({stu.absent} absent in {stu.total})
                      </span>
                      {stu.consecutiveAbsent >= 2 && (
                        <span className="px-2.5 py-0.5 rounded-full bg-error text-on-error text-[11px] font-semibold">
                          {stu.consecutiveAbsent} days streak
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0">
                    {waUrl && (
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-emerald-600 text-white text-xs font-semibold hover:brightness-110 transition-all"
                      >
                        <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
                      </a>
                    )}
                    {dial && (
                      <a
                        href={`tel:${dial}`}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-surface text-primary border border-outline-variant/75 text-xs font-semibold hover:bg-surface-container transition-colors"
                      >
                        <Phone className="w-3.5 h-3.5" /> Call
                      </a>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </M3Card>
      )}

      {/* Today's Absentees Call & WhatsApp List */}
      <M3Card variant="elevated" className="p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold flex items-center gap-2.5">
            <UserX className="w-4.5 h-4.5 text-error" /> Today&apos;s Absentees ({data.absenteesToday.length})
          </h2>
        </div>

        {data.absenteesToday.length === 0 ? (
          <div className="p-4 rounded-2xl bg-primary-container/50 text-on-primary-container text-xs sm:text-sm font-medium flex items-center gap-2.5">
            <UserCheck className="w-4.5 h-4.5" /> No absentees recorded today so far.
          </div>
        ) : (
          <div className="divide-y divide-outline-variant/35 -mx-5 sm:-mx-6">
            {data.absenteesToday.map((item, i) => {
              const dial = item.whatsappNumber || item.phone;
              const waUrl = buildParentWhatsAppUrl({
                phone: dial,
                studentName: item.studentName,
                className: item.className,
                date: data.date,
              });
              return (
                <div
                  key={`${item.recordId}-${item.admissionNumber}-${i}`}
                  className="px-5 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-sm sm:text-base font-semibold truncate">{item.studentName}</div>
                    <div className="text-xs text-on-surface-variant truncate">
                      {item.className} • {item.admissionNumber}
                    </div>
                    {item.note && (
                      <div className="text-xs font-medium text-primary pt-0.5">
                        Note: {item.note}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0">
                    {waUrl && (
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-emerald-600 text-white text-xs font-semibold shrink-0 hover:brightness-110 transition-all"
                      >
                        <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
                      </a>
                    )}
                    {dial && (
                      <a
                        href={`tel:${dial}`}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-primary text-on-primary text-xs font-semibold shrink-0 hover:brightness-110 transition-all"
                      >
                        <Phone className="w-3.5 h-3.5" /> Call
                      </a>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </M3Card>

      <HolidayAssignSheet
        open={holidayOpen}
        onClose={() => setHolidayOpen(false)}
        date={data.date}
        existingHoliday={
          data.holiday
            ? {
                date: data.holiday.date,
                kind: data.holiday.kind || 'OTHER',
                title: data.holiday.title,
                note: data.holiday.note,
              }
            : null
        }
        markedCount={data.classesMarkedToday}
        onSaved={loadSummary}
      />
    </div>
  );
};
