import React, { useEffect, useMemo, useState } from 'react';
import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  format,
  getDay,
  parseISO,
  startOfMonth,
  subMonths,
} from 'date-fns';
import { CalendarDays, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { api } from '../../lib/api';
import { M3Card } from './M3Components';

interface MonthDaySummary {
  date: string;
  present: number;
  absent: number;
  late: number;
  total: number;
  attendanceRate: number;
  sessionCount: number;
}

interface ClassMonthCardProps {
  classId: string;
  selectedDate: string;
  onSelectDate: (date: string) => void;
  onClose?: () => void;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const ClassMonthCard: React.FC<ClassMonthCardProps> = ({
  classId,
  selectedDate,
  onSelectDate,
  onClose,
}) => {
  const [cursorMonth, setCursorMonth] = useState<Date>(() => {
    try {
      return startOfMonth(parseISO(selectedDate));
    } catch {
      return startOfMonth(new Date());
    }
  });
  const [daysData, setDaysData] = useState<MonthDaySummary[]>([]);
  const [holidays, setHolidays] = useState<Array<{ date: string; kind?: string; title: string }>>([]);
  const [classReasons, setClassReasons] = useState<Array<{ date: string; kind: string; reason: string }>>([]);
  const [loading, setLoading] = useState(true);

  const monthKey = format(cursorMonth, 'yyyy-MM');

  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .get(`/attendance/classes/${classId}/month-summary`, { params: { month: monthKey } })
      .then((res) => {
        if (!active) return;
        setDaysData(res.data.days || []);
        setHolidays(res.data.holidays || []);
        setClassReasons(res.data.classReasons || []);
      })
      .catch(() => {
        if (active) {
          setDaysData([]);
          setHolidays([]);
          setClassReasons([]);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [classId, monthKey]);

  const holidayMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const h of holidays) map.set(h.date, h.title);
    return map;
  }, [holidays]);

  const reasonMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of classReasons) map.set(r.date, r.reason);
    return map;
  }, [classReasons]);

  const dayMap = useMemo(() => {
    const map = new Map<string, MonthDaySummary>();
    for (const d of daysData) map.set(d.date, d);
    return map;
  }, [daysData]);

  const calendarDays = useMemo(() => {
    const start = startOfMonth(cursorMonth);
    const end = endOfMonth(cursorMonth);
    return eachDayOfInterval({ start, end });
  }, [cursorMonth]);

  const leadingBlanks = getDay(startOfMonth(cursorMonth));

  const avgRate = useMemo(() => {
    if (daysData.length === 0) return null;
    const sum = daysData.reduce((acc, d) => acc + d.attendanceRate, 0);
    return Math.round((sum / daysData.length) * 10) / 10;
  }, [daysData]);

  return (
    <M3Card variant="elevated" className="p-5 sm:p-6 border border-outline-variant/30 space-y-4 m3-menu-enter">
      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-2xl bg-primary-container text-on-primary-container flex items-center justify-center shrink-0">
            <CalendarDays className="w-4.5 h-4.5" />
          </div>
          <div className="min-w-0">
            <div className="text-sm sm:text-base font-bold text-on-surface truncate">
              {format(cursorMonth, 'MMMM yyyy')}
            </div>
            <div className="text-xs text-on-surface-variant mt-0.5">
              {loading
                ? 'Loading month...'
                : `${daysData.length} day${daysData.length === 1 ? '' : 's'} marked${
                    avgRate !== null ? ` • Avg ${avgRate}%` : ''
                  }`}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setCursorMonth((m) => subMonths(m, 1))}
            aria-label="Previous month"
            className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-surface-container-high cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setCursorMonth((m) => addMonths(m, 1))}
            aria-label="Next month"
            className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-surface-container-high cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close month card"
              className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-surface-container-high cursor-pointer ml-1"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Weekday Labels */}
      <div className="grid grid-cols-7 gap-1.5 sm:gap-2 text-center">
        {WEEKDAYS.map((w) => (
          <div key={w} className="text-[11px] font-semibold text-on-surface-variant py-1">
            {w}
          </div>
        ))}
      </div>

      {/* Calendar Cells Showing Present Count Per Date */}
      <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
        {Array.from({ length: leadingBlanks }).map((_, idx) => (
          <div key={`blank-${idx}`} className="h-13 sm:h-15" />
        ))}

        {calendarDays.map((dayObj) => {
          const dateStr = format(dayObj, 'yyyy-MM-dd');
          const dayNum = format(dayObj, 'd');
          const info = dayMap.get(dateStr);
          const holidayTitle = holidayMap.get(dateStr);
          const classReason = reasonMap.get(dateStr);
          const isSelected = dateStr === selectedDate;

          let toneClass = 'bg-surface border-outline-variant/40 text-on-surface';
          if (info) {
            if (info.attendanceRate >= 75) {
              toneClass =
                'bg-primary-container/75 border-primary/30 text-on-primary-container';
            } else if (info.attendanceRate >= 50) {
              toneClass =
                'bg-tertiary-container/80 border-tertiary/30 text-on-tertiary-container';
            } else {
              toneClass = 'bg-error-container/80 border-error/40 text-on-error-container';
            }
          } else if (holidayTitle || classReason) {
            toneClass = 'bg-secondary-container/70 border-outline-variant text-on-secondary-container';
          }

          return (
            <button
              key={dateStr}
              type="button"
              onClick={() => onSelectDate(dateStr)}
              title={
                info
                  ? `${dateStr}: ${info.present}/${info.total} Present (${info.absent} Absent)`
                  : holidayTitle
                  ? `${dateStr}: Holiday (${holidayTitle})`
                  : classReason
                  ? `${dateStr}: Class Off (${classReason})`
                  : `${dateStr}: Not marked`
              }
              className={`h-13 sm:h-15 rounded-2xl border p-1.5 flex flex-col items-center justify-between transition-all cursor-pointer active:scale-95 ${toneClass} ${
                isSelected ? 'ring-2 ring-primary ring-offset-2 ring-offset-surface' : ''
              }`}
            >
              <span className="text-[11px] font-bold leading-none">{dayNum}</span>
              {info ? (
                <span className="text-[10px] font-extrabold leading-none tracking-tight">
                  {info.present}P
                </span>
              ) : holidayTitle ? (
                <span className="text-[9px] font-bold leading-none uppercase">Hol</span>
              ) : classReason ? (
                <span className="text-[9px] font-bold leading-none uppercase">Off</span>
              ) : (
                <span className="text-[10px] opacity-30 leading-none">—</span>
              )}
            </button>
          );
        })}
      </div>

      {/* Legend */}
      <div className="flex items-center justify-between gap-2 pt-1 text-[10px] text-on-surface-variant flex-wrap">
        <span>Tap any date to open that day&apos;s roll call</span>
        <div className="flex items-center gap-2.5">
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-sm bg-primary-container inline-block" /> ≥75%
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-sm bg-tertiary-container inline-block" /> 50–74%
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-sm bg-error-container inline-block" /> &lt;50%
          </span>
        </div>
      </div>
    </M3Card>
  );
};
