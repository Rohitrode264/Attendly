import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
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
import {
  ArrowRight,
  CalendarCheck2,
  CalendarDays,
  CalendarOff,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  Layers,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../lib/api';
import {
  getClassReasonKindMeta,
  getHolidayKindMeta,
  getTodayIST,
  HolidayKind,
} from '../../lib/attendanceMeta';
import { HolidayAssignSheet, HolidayPayload } from './HolidayAssignSheet';
import { M3BottomSheet, M3Button, M3Card, M3Chip } from './M3Components';
import { CalendarDayClassItem, MultiClassReasonSheet } from './MultiClassReasonSheet';

interface MonthDayAggregate {
  date: string;
  markedCount: number;
  totalClasses: number;
  reasonCount: number;
  unmarkedCount: number;
  holiday: HolidayPayload | null;
}

interface DayDetailResponse {
  date: string;
  today: string;
  academicYear: string;
  holiday: (HolidayPayload & { createdByCpId?: string }) | null;
  summary: {
    totalClasses: number;
    markedCount: number;
    reasonCount: number;
    unmarkedCount: number;
  };
  classes: CalendarDayClassItem[];
}

interface AttendanceCalendarBoardProps {
  initialDate?: string;
  onHolidayOrReasonUpdated?: () => void;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const AttendanceCalendarBoard: React.FC<AttendanceCalendarBoardProps> = ({
  initialDate,
  onHolidayOrReasonUpdated,
}) => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const isCoordinator = user?.role === 'COORDINATOR';

  const [today, setToday] = useState<string>(getTodayIST);
  const [selectedDate, setSelectedDate] = useState<string>(() => initialDate || getTodayIST());
  const [cursorMonth, setCursorMonth] = useState<Date>(() => {
    try {
      return startOfMonth(parseISO(initialDate || getTodayIST()));
    } catch {
      return startOfMonth(new Date());
    }
  });
  const [academicYear, setAcademicYear] = useState<string>('ALL');
  const [academicYears, setAcademicYears] = useState<string[]>([]);
  const [totalClasses, setTotalClasses] = useState<number>(0);
  const [monthDays, setMonthDays] = useState<MonthDayAggregate[]>([]);
  const [loadingMonth, setLoadingMonth] = useState<boolean>(true);

  const [dayDetail, setDayDetail] = useState<DayDetailResponse | null>(null);
  const [loadingDay, setLoadingDay] = useState<boolean>(true);
  const [classFilter, setClassFilter] = useState<'ALL' | 'UNMARKED' | 'MARKED' | 'REASON_ASSIGNED'>('ALL');

  const [isDesktop, setIsDesktop] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [mobileDaySheetOpen, setMobileDaySheetOpen] = useState<boolean>(false);
  const [holidaySheetOpen, setHolidaySheetOpen] = useState<boolean>(false);
  const [multiReasonSheetOpen, setMultiReasonSheetOpen] = useState<boolean>(false);
  const [clearingClassId, setClearingClassId] = useState<string | null>(null);
  const [removingHoliday, setRemovingHoliday] = useState<boolean>(false);

  const monthKey = format(cursorMonth, 'yyyy-MM');

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const update = () => setIsDesktop(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  const fetchMonth = useCallback(async () => {
    setLoadingMonth(true);
    try {
      const res = await api.get('/attendance/calendar', {
        params: { month: monthKey, academicYear },
      });
      setToday(res.data.today || getTodayIST());
      setAcademicYears(res.data.academicYears || []);
      setTotalClasses(res.data.totalClasses ?? 0);
      setMonthDays(res.data.days || []);
    } catch {
      setMonthDays([]);
    } finally {
      setLoadingMonth(false);
    }
  }, [monthKey, academicYear]);

  const fetchDayDetail = useCallback(async () => {
    setLoadingDay(true);
    try {
      const res = await api.get('/attendance/calendar/day', {
        params: { date: selectedDate, academicYear },
      });
      setDayDetail(res.data);
    } catch {
      setDayDetail(null);
    } finally {
      setLoadingDay(false);
    }
  }, [selectedDate, academicYear]);

  useEffect(() => {
    fetchMonth();
  }, [fetchMonth]);

  useEffect(() => {
    fetchDayDetail();
  }, [fetchDayDetail]);

  const handleDataUpdated = useCallback(() => {
    fetchMonth();
    fetchDayDetail();
    onHolidayOrReasonUpdated?.();
  }, [fetchMonth, fetchDayDetail, onHolidayOrReasonUpdated]);

  const dayMap = useMemo(() => {
    const map = new Map<string, MonthDayAggregate>();
    for (const d of monthDays) {
      map.set(d.date, d);
    }
    return map;
  }, [monthDays]);

  const calendarDates = useMemo(() => {
    const start = startOfMonth(cursorMonth);
    const end = endOfMonth(cursorMonth);
    return eachDayOfInterval({ start, end });
  }, [cursorMonth]);

  const leadingBlanks = getDay(startOfMonth(cursorMonth));

  const monthStats = useMemo(() => {
    let completeDays = 0;
    let partialDays = 0;
    let unmarkedPastDays = 0;
    let holidayDays = 0;
    let latestUnmarkedPast: string | null = null;

    for (const dObj of calendarDates) {
      const dateStr = format(dObj, 'yyyy-MM-dd');
      const info = dayMap.get(dateStr);
      const marked = info?.markedCount ?? 0;
      const reason = info?.reasonCount ?? 0;
      const holiday = info?.holiday ?? null;

      if (holiday) {
        holidayDays += 1;
        continue;
      }

      if (totalClasses > 0 && marked === totalClasses) {
        completeDays += 1;
      } else if (marked > 0 || reason > 0) {
        if (marked + reason >= totalClasses && totalClasses > 0) {
          completeDays += 1;
        } else {
          partialDays += 1;
        }
      } else if (dateStr <= today && totalClasses > 0) {
        if (dateStr < today) {
          unmarkedPastDays += 1;
          latestUnmarkedPast = dateStr;
        }
      }
    }

    return {
      completeDays,
      partialDays,
      unmarkedPastDays,
      holidayDays,
      latestUnmarkedPast,
    };
  }, [calendarDates, dayMap, totalClasses, today]);

  const handleSelectDate = (dateStr: string) => {
    setSelectedDate(dateStr);
    setClassFilter('ALL');
    if (!isDesktop) {
      setMobileDaySheetOpen(true);
    }
  };

  const handleJumpToday = () => {
    const todayStr = getTodayIST();
    setSelectedDate(todayStr);
    try {
      setCursorMonth(startOfMonth(parseISO(todayStr)));
    } catch {
      // ignore
    }
  };

  const handleRemoveHoliday = async () => {
    if (!dayDetail?.holiday) return;
    setRemovingHoliday(true);
    try {
      await api.delete(`/attendance/holidays/${dayDetail.holiday.date}`);
      handleDataUpdated();
    } finally {
      setRemovingHoliday(false);
    }
  };

  const handleClearSingleClassReason = async (classId: string) => {
    setClearingClassId(classId);
    try {
      await api.post('/attendance/class-reasons/clear', {
        date: selectedDate,
        academicClassIds: [classId],
      });
      handleDataUpdated();
    } finally {
      setClearingClassId(null);
    }
  };

  const filteredDayClasses = useMemo(() => {
    const list = dayDetail?.classes || [];
    if (classFilter === 'ALL') return list;
    return list.filter((c) => c.status === classFilter);
  }, [dayDetail, classFilter]);

  const formattedSelectedDate = useMemo(() => {
    try {
      return format(parseISO(selectedDate), 'EEEE, d MMM yyyy');
    } catch {
      return selectedDate;
    }
  }, [selectedDate]);

  const dateRelationLabel =
    selectedDate === today ? 'Today' : selectedDate < today ? 'Past Day' : 'Upcoming';

  const renderInspectorContent = () => {
    if (loadingDay && !dayDetail) {
      return (
        <div className="space-y-3">
          <div className="h-20 rounded-2xl bg-surface-container animate-pulse" />
          <div className="h-32 rounded-2xl bg-surface-container animate-pulse" />
        </div>
      );
    }

    if (!dayDetail) {
      return (
        <div className="p-6 text-center text-xs text-on-surface-variant">
          Could not load class breakdown for {selectedDate}.
        </div>
      );
    }

    const { holiday, summary, classes } = dayDetail;
    const holidayMeta = holiday ? getHolidayKindMeta(holiday.kind as HolidayKind) : null;
    const isUnmarkedZero = summary.markedCount === 0 && !holiday;
    const hasUnmarked = summary.unmarkedCount > 0;

    return (
      <div className="space-y-4">
        {/* Selected Day Summary Strip */}
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-base font-extrabold text-on-surface">{formattedSelectedDate}</span>
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wide ${
                  selectedDate === today
                    ? 'bg-primary text-on-primary'
                    : selectedDate < today
                    ? 'bg-surface-container-highest text-on-surface-variant'
                    : 'bg-secondary-container text-on-secondary-container'
                }`}
              >
                {dateRelationLabel}
              </span>
            </div>
            <div className="text-xs text-on-surface-variant mt-1 flex items-center gap-2 flex-wrap">
              <span className="font-bold text-on-surface">
                {summary.markedCount}/{summary.totalClasses} classes marked
              </span>
              {summary.reasonCount > 0 && (
                <span>• {summary.reasonCount} class off/reason</span>
              )}
              {summary.unmarkedCount > 0 && !holiday && (
                <span className="text-error font-semibold">• {summary.unmarkedCount} unmarked</span>
              )}
            </div>
          </div>

          <M3Button
            size="sm"
            variant="text"
            onClick={() => navigate(`/?date=${selectedDate}`)}
            className="shrink-0"
          >
            Open List <ArrowRight className="w-3.5 h-3.5" />
          </M3Button>
        </div>

        {/* Whole-Day Holiday Banner or Action */}
        {holiday && holidayMeta ? (
          <div className="p-3.5 rounded-2xl bg-secondary-container text-on-secondary-container space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-0.5 min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <CalendarOff className="w-4 h-4 shrink-0" />
                  <span className="text-xs font-extrabold uppercase tracking-wider">
                    {holidayMeta.label}
                  </span>
                </div>
                <div className="text-sm font-bold truncate">{holiday.title}</div>
                {holiday.note && (
                  <p className="text-xs opacity-85 leading-snug">{holiday.note}</p>
                )}
              </div>

              {isCoordinator && (
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => setHolidaySheetOpen(true)}
                    aria-label="Edit holiday"
                    className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-surface/40 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={handleRemoveHoliday}
                    disabled={removingHoliday}
                    aria-label="Remove holiday"
                    className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-error/15 text-error cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          </div>
        ) : null}

        {/* Coordinator Action Buttons for Whole-Day Holiday & Multi-Class Reason */}
        {isCoordinator && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {!holiday && (
              <M3Button
                variant={isUnmarkedZero ? 'filled' : 'outlined'}
                size="sm"
                fullWidth
                onClick={() => setHolidaySheetOpen(true)}
              >
                <CalendarOff className="w-4 h-4" />
                {isUnmarkedZero ? 'Mark Day as Holiday' : 'Whole-Day Holiday'}
              </M3Button>
            )}

            {(hasUnmarked || summary.reasonCount > 0) && (
              <M3Button
                variant={!isUnmarkedZero || holiday ? 'filled' : 'tonal'}
                size="sm"
                fullWidth
                className={holiday ? 'sm:col-span-2' : ''}
                onClick={() => setMultiReasonSheetOpen(true)}
              >
                <Layers className="w-4 h-4" />
                {summary.markedCount > 0 && hasUnmarked
                  ? `Assign Reason (${summary.unmarkedCount} Unmarked)`
                  : 'Multi-Class Reason'}
              </M3Button>
            )}
          </div>
        )}

        {/* Filter Chips for Class Breakdown */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          <M3Chip selected={classFilter === 'ALL'} onClick={() => setClassFilter('ALL')}>
            All ({summary.totalClasses})
          </M3Chip>
          <M3Chip selected={classFilter === 'UNMARKED'} onClick={() => setClassFilter('UNMARKED')}>
            Unmarked ({summary.unmarkedCount})
          </M3Chip>
          <M3Chip selected={classFilter === 'MARKED'} onClick={() => setClassFilter('MARKED')}>
            Marked ({summary.markedCount})
          </M3Chip>
          {summary.reasonCount > 0 && (
            <M3Chip
              selected={classFilter === 'REASON_ASSIGNED'}
              onClick={() => setClassFilter('REASON_ASSIGNED')}
            >
              Holiday/Off ({summary.reasonCount})
            </M3Chip>
          )}
        </div>

        {/* Per-Class Status List */}
        {classes.length === 0 ? (
          <div className="p-5 rounded-2xl bg-surface-container text-xs sm:text-sm text-on-surface-variant text-center">
            No active classes found.
          </div>
        ) : filteredDayClasses.length === 0 ? (
          <div className="p-5 rounded-2xl bg-surface-container text-xs sm:text-sm text-on-surface-variant text-center">
            No classes in this filter.
          </div>
        ) : (
          <div className="rounded-2xl bg-surface border border-outline-variant/35 divide-y divide-outline-variant/30 overflow-hidden max-h-[400px] overflow-y-auto">
            {filteredDayClasses.map((cls) => {
              const session = cls.sessions?.[0];
              const reasonMeta = cls.dayReason
                ? getClassReasonKindMeta(cls.dayReason.kind)
                : null;

              return (
                <div
                  key={cls.id}
                  className="px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-surface-container-low/60 transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => navigate(`/classes/${cls.id}/take?date=${selectedDate}`)}
                    className="flex-1 min-w-0 text-left cursor-pointer group"
                  >
                    <div className="text-sm font-semibold text-on-surface truncate group-hover:text-primary transition-colors">
                      {cls.name}
                    </div>
                    <div className="text-xs text-on-surface-variant truncate mt-0.5">
                      {cls.status === 'MARKED' && session ? (
                        <span className="text-primary font-semibold">
                          {session.summary.present}/{session.summary.total} Present (
                          {session.summary.attendanceRate}%)
                        </span>
                      ) : cls.dayReason && reasonMeta ? (
                        <span className="text-on-secondary-container font-semibold">
                          {reasonMeta.label}: {cls.dayReason.reason}
                        </span>
                      ) : holiday ? (
                        <span>Holiday ({holiday.title})</span>
                      ) : (
                        <span>Not marked • Tap to take roll call</span>
                      )}
                    </div>
                  </button>

                  <div className="flex items-center gap-2 shrink-0">
                    {cls.status === 'MARKED' ? (
                      <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-primary-container text-on-primary-container text-xs font-semibold">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Marked
                      </span>
                    ) : cls.status === 'REASON_ASSIGNED' ? (
                      <>
                        <span className="px-3 py-1 rounded-full bg-secondary-container text-on-secondary-container text-xs font-semibold">
                          {reasonMeta?.shortLabel || 'Off'}
                        </span>
                        {isCoordinator && (
                          <button
                            type="button"
                            onClick={() => handleClearSingleClassReason(cls.id)}
                            disabled={clearingClassId === cls.id}
                            aria-label={`Clear reason for ${cls.name}`}
                            title="Clear class reason"
                            className="w-8 h-8 rounded-full flex items-center justify-center text-on-surface-variant hover:text-error hover:bg-error/10 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => navigate(`/classes/${cls.id}/take?date=${selectedDate}`)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-tertiary-container/80 text-on-tertiary-container text-xs font-semibold hover:brightness-95 cursor-pointer"
                      >
                        <Clock className="w-3.5 h-3.5" /> Mark
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-start">
        {/* Left / Main Calendar Card */}
        <M3Card
          variant="elevated"
          className="lg:col-span-7 p-5 sm:p-6 border border-outline-variant/30 space-y-5"
        >
          {/* Calendar Header & Month Nav */}
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-11 h-11 rounded-2xl bg-primary-container text-on-primary-container flex items-center justify-center shrink-0">
                <CalendarDays className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2 className="text-base sm:text-xl font-bold text-on-surface truncate">
                  {format(cursorMonth, 'MMMM yyyy')}
                </h2>
                <p className="text-xs text-on-surface-variant mt-0.5">
                  {loadingMonth
                    ? 'Loading class counts...'
                    : `${totalClasses} active class${totalClasses === 1 ? '' : 'es'} tracked`}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <M3Button type="button" variant="tonal" size="sm" onClick={handleJumpToday}>
                Today
              </M3Button>
              <button
                type="button"
                onClick={() => setCursorMonth((m) => subMonths(m, 1))}
                aria-label="Previous month"
                className="w-9 h-9 rounded-full flex items-center justify-center text-on-surface hover:bg-surface-container-highest cursor-pointer transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setCursorMonth((m) => addMonths(m, 1))}
                aria-label="Next month"
                className="w-9 h-9 rounded-full flex items-center justify-center text-on-surface hover:bg-surface-container-highest cursor-pointer transition-colors"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Optional Academic Year Filter Chips */}
          {academicYears.length > 1 && (
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
              <M3Chip selected={academicYear === 'ALL'} onClick={() => setAcademicYear('ALL')}>
                All Years
              </M3Chip>
              {academicYears.map((yr) => (
                <M3Chip
                  key={yr}
                  selected={academicYear === yr}
                  onClick={() => setAcademicYear(yr)}
                >
                  AY {yr}
                </M3Chip>
              ))}
            </div>
          )}

          {/* Monthly Quick Stats Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="px-4 py-3 rounded-2xl bg-primary-container/60 text-on-primary-container">
              <div className="text-xs font-medium opacity-90">Complete</div>
              <div className="text-lg font-bold mt-0.5 tabular-nums">{monthStats.completeDays}d</div>
            </div>
            <div className="px-4 py-3 rounded-2xl bg-tertiary-container/75 text-on-tertiary-container">
              <div className="text-xs font-medium opacity-90">Partial</div>
              <div className="text-lg font-bold mt-0.5 tabular-nums">{monthStats.partialDays}d</div>
            </div>
            <button
              type="button"
              disabled={!monthStats.latestUnmarkedPast}
              onClick={() => {
                if (monthStats.latestUnmarkedPast) {
                  handleSelectDate(monthStats.latestUnmarkedPast);
                }
              }}
              className="text-left px-4 py-3 rounded-2xl bg-surface-container border border-outline-variant/40 hover:border-primary/40 transition-colors cursor-pointer disabled:cursor-default"
            >
              <div className="text-xs font-medium text-on-surface-variant">
                Past 0/{totalClasses}
              </div>
              <div className="text-lg font-bold text-error mt-0.5 tabular-nums">
                {monthStats.unmarkedPastDays}d
              </div>
            </button>
            <div className="px-4 py-3 rounded-2xl bg-secondary-container text-on-secondary-container">
              <div className="text-xs font-medium opacity-90">Holidays</div>
              <div className="text-lg font-bold mt-0.5 tabular-nums">{monthStats.holidayDays}d</div>
            </div>
          </div>

          {/* Weekday Row */}
          <div className="grid grid-cols-7 gap-1.5 sm:gap-2 text-center">
            {WEEKDAYS.map((w) => (
              <div key={w} className="text-xs font-semibold text-on-surface-variant py-1">
                {w}
              </div>
            ))}
          </div>

          {/* Calendar Grid */}
          <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
            {Array.from({ length: leadingBlanks }).map((_, idx) => (
              <div key={`blank-${idx}`} className="min-h-[70px] sm:min-h-[86px]" />
            ))}

            {calendarDates.map((dayObj) => {
              const dateStr = format(dayObj, 'yyyy-MM-dd');
              const dayNum = format(dayObj, 'd');
              const info = dayMap.get(dateStr);

              const marked = info?.markedCount ?? 0;
              const reason = info?.reasonCount ?? 0;
              const holiday = info?.holiday ?? null;
              const isToday = dateStr === today;
              const isPast = dateStr < today;
              const isFuture = dateStr > today;
              const isSelected = dateStr === selectedDate;

              const isComplete = totalClasses > 0 && marked === totalClasses;
              const isResolvedPartial =
                totalClasses > 0 && marked > 0 && reason > 0 && marked + reason >= totalClasses;
              const isPartial =
                (marked > 0 && !isComplete && !isResolvedPartial) ||
                (marked === 0 && reason > 0 && !holiday);

              const pct =
                totalClasses > 0 ? Math.min(100, Math.round((marked / totalClasses) * 100)) : 0;

              let cellTone = 'bg-surface border-outline-variant/50 text-on-surface hover:bg-surface-container-low';
              if (holiday) {
                cellTone =
                  'bg-secondary-container text-on-secondary-container border-secondary/35 hover:brightness-95';
              } else if (isComplete) {
                cellTone =
                  'bg-primary-container/80 text-on-primary-container border-primary/35 hover:brightness-95';
              } else if (isResolvedPartial) {
                cellTone =
                  'bg-primary-container/45 text-on-surface border-primary/30 hover:bg-primary-container/60';
              } else if (isPartial) {
                cellTone =
                  'bg-tertiary-container/75 text-on-tertiary-container border-tertiary/35 hover:brightness-95';
              } else if (isPast && totalClasses > 0) {
                cellTone =
                  'bg-surface-container-low border-outline-variant/75 text-on-surface hover:bg-surface-container';
              } else if (isFuture) {
                cellTone =
                  'bg-surface/60 border-outline-variant/35 text-on-surface-variant opacity-70 hover:opacity-100';
              }

              const holidayShort = holiday
                ? getHolidayKindMeta(holiday.kind as HolidayKind).shortLabel
                : '';

              return (
                <button
                  key={dateStr}
                  type="button"
                  onClick={() => handleSelectDate(dateStr)}
                  title={
                    holiday
                      ? `${dateStr}: Holiday (${holiday.title}) • ${marked}/${totalClasses} marked`
                      : `${dateStr}: ${marked}/${totalClasses} classes marked${
                          reason > 0 ? ` • ${reason} class off` : ''
                        }`
                  }
                  className={`min-h-[70px] sm:min-h-[86px] rounded-2xl border p-2 flex flex-col justify-between text-left transition-all cursor-pointer active:scale-[0.96] ${cellTone} ${
                    isSelected ? 'ring-2 ring-primary ring-offset-2 ring-offset-surface shadow-sm' : ''
                  }`}
                >
                  {/* Top row: Day Number & Status Icon */}
                  <div className="flex items-center justify-between gap-1 w-full">
                    <span
                      className={`w-6 h-6 rounded-full text-[11px] sm:text-xs font-extrabold flex items-center justify-center leading-none ${
                        isToday ? 'bg-primary text-on-primary' : ''
                      }`}
                    >
                      {dayNum}
                    </span>

                    {holiday ? (
                      <CalendarOff className="w-3.5 h-3.5 shrink-0 opacity-85" />
                    ) : isComplete ? (
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    ) : isResolvedPartial ? (
                      <CalendarCheck2 className="w-3.5 h-3.5 shrink-0 text-primary" />
                    ) : isPast && marked === 0 && reason === 0 && totalClasses > 0 ? (
                      <span className="w-2 h-2 rounded-full bg-error/80 shrink-0" />
                    ) : null}
                  </div>

                  {/* Bottom row: Marked / Total + Holiday or Off badge */}
                  <div className="w-full space-y-1">
                    <div
                      className={`text-[11px] sm:text-xs font-extrabold tabular-nums leading-none ${
                        isPast && marked === 0 && !holiday && reason === 0 ? 'text-error' : ''
                      }`}
                    >
                      {marked}/{totalClasses}
                    </div>

                    {holiday ? (
                      <div className="text-[9px] sm:text-[10px] font-bold leading-none truncate opacity-90">
                        {holidayShort}
                      </div>
                    ) : reason > 0 ? (
                      <div className="text-[9px] sm:text-[10px] font-bold leading-none truncate">
                        +{reason} Off
                      </div>
                    ) : marked > 0 && marked < totalClasses ? (
                      <div className="h-1 w-full rounded-full bg-surface/60 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-primary"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    ) : isPast && totalClasses > 0 ? (
                      <div className="text-[9px] font-semibold leading-none text-on-surface-variant hidden sm:block truncate">
                        Unmarked
                      </div>
                    ) : null}
                  </div>
                </button>
              );
            })}
          </div>

          {/* M3 Legend */}
          <div className="flex items-center justify-between gap-2 pt-1 text-[11px] text-on-surface-variant flex-wrap border-t border-outline-variant/40">
            <span>Tap any date to mark holidays or assign multi-class reasons</span>
            <div className="flex items-center gap-3 flex-wrap">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-primary-container inline-block" /> Full
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-tertiary-container inline-block" /> Partial
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-secondary-container inline-block" /> Holiday
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-error/80 inline-block" /> Past 0/{totalClasses}
              </span>
            </div>
          </div>

          {/* Mobile Selected Day Quick Card (so selected date actions are visible without tapping again too) */}
          <div className="lg:hidden pt-1">
            <div className="p-4 rounded-2xl bg-surface-container border border-outline-variant/35 flex items-center justify-between gap-3.5">
              <div className="min-w-0 space-y-0.5">
                <div className="text-sm font-bold text-on-surface truncate">
                  {formattedSelectedDate}
                </div>
                <div className="text-xs text-on-surface-variant truncate">
                  {dayDetail
                    ? `${dayDetail.summary.markedCount}/${dayDetail.summary.totalClasses} marked${
                        dayDetail.holiday
                          ? ` • Holiday: ${dayDetail.holiday.title}`
                          : dayDetail.summary.reasonCount > 0
                          ? ` • ${dayDetail.summary.reasonCount} class off`
                          : ''
                      }`
                    : 'Tap to inspect day'}
                </div>
              </div>
              <M3Button size="sm" variant="tonal" onClick={() => setMobileDaySheetOpen(true)}>
                Manage Day
              </M3Button>
            </div>
          </div>
        </M3Card>

        {/* Desktop Right-Hand Inspector Pane */}
        <M3Card
          variant="elevated"
          className="hidden lg:block lg:col-span-5 p-6 border border-outline-variant/30 sticky top-6"
        >
          {renderInspectorContent()}
        </M3Card>
      </div>

      {/* Mobile Day Inspector Bottom Sheet */}
      {!isDesktop && (
        <M3BottomSheet
          open={mobileDaySheetOpen}
          onClose={() => setMobileDaySheetOpen(false)}
          title="Day Attendance & Holidays"
          subtitle={formattedSelectedDate}
          maxWidth="xl"
        >
          {renderInspectorContent()}
        </M3BottomSheet>
      )}

      {/* Whole-Day Holiday Assign Sheet */}
      {isCoordinator && (
        <HolidayAssignSheet
          open={holidaySheetOpen}
          onClose={() => setHolidaySheetOpen(false)}
          date={selectedDate}
          existingHoliday={dayDetail?.holiday || null}
          markedCount={dayDetail?.summary.markedCount || 0}
          onSaved={handleDataUpdated}
          onSwitchToMultiClass={() => setMultiReasonSheetOpen(true)}
        />
      )}

      {/* Multi-Class Reason / Holiday Assign Sheet */}
      {isCoordinator && dayDetail && (
        <MultiClassReasonSheet
          open={multiReasonSheetOpen}
          onClose={() => setMultiReasonSheetOpen(false)}
          date={selectedDate}
          classes={dayDetail.classes}
          onSaved={handleDataUpdated}
        />
      )}
    </div>
  );
};
