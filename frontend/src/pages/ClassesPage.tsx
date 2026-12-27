import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowUpDown,
  CalendarDays,
  CalendarOff,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  GraduationCap,
  Layers,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Star,
  Users,
  X,
} from 'lucide-react';
import { M3BottomSheet, M3Button, M3Card, M3Chip } from '../components/m3/M3Components';
import { M3DatePicker } from '../components/m3/M3DatePicker';
import { CalendarDayClassItem, MultiClassReasonSheet } from '../components/m3/MultiClassReasonSheet';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import {
  ClassReasonKind,
  getClassReasonKindMeta,
  getHolidayKindMeta,
  getStandardCategory,
  getTodayIST,
  HolidayKind,
} from '../lib/attendanceMeta';

interface TodaySession {
  recordId: string;
  sessionLabel: string;
  summary: {
    total: number;
    present: number;
    absent: number;
    late: number;
    attendanceRate: number;
  };
  emailStatus?: string;
}

interface ClassItem {
  id: string;
  name: string;
  grade: string;
  stream: string | null;
  board: string;
  section: string;
  academicYear: string;
  studentCount: number;
  todaySessions: TodaySession[];
  dayReason?: {
    kind: ClassReasonKind;
    reason: string;
    markedBy?: { name: string; cpId: string; role: string };
  } | null;
}

type StatusFilter = 'ALL' | 'PENDING' | 'MARKED';
type SortOption = 'AY_ASC' | 'AY_DESC' | 'NAME_ASC' | 'PENDING_FIRST';
type MobileSheetMode = null | 'ALL' | 'YEAR' | 'STD' | 'SORT';

const SORT_LABELS: Record<SortOption, string> = {
  AY_ASC: 'Year: Oldest → Newest',
  AY_DESC: 'Year: Newest → Oldest',
  NAME_ASC: 'Class Name (A → Z)',
  PENDING_FIRST: 'Pending First',
};

export const ClassesPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();
  const isCoordinator = user?.role === 'COORDINATOR';

  const paramDate = searchParams.get('date');
  const [date, setDateState] = useState<string>(() =>
    paramDate && /^\d{4}-\d{2}-\d{2}$/.test(paramDate) ? paramDate : getTodayIST()
  );

  const setDate = useCallback(
    (nextDate: string) => {
      setDateState(nextDate);
      setSearchParams({ date: nextDate }, { replace: true });
    },
    [setSearchParams]
  );

  useEffect(() => {
    if (paramDate && /^\d{4}-\d{2}-\d{2}$/.test(paramDate)) {
      setDateState((prev) => (prev === paramDate ? prev : paramDate));
    }
  }, [paramDate]);

  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [holiday, setHoliday] = useState<{
    date: string;
    kind?: HolidayKind;
    title: string;
    note?: string;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [multiReasonOpen, setMultiReasonOpen] = useState(false);

  const pinStorageKey = `att_pinned_classes_${user?.cpId || 'default'}`;
  const [pinnedIds, setPinnedIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(pinStorageKey);
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });

  const togglePin = (classId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setPinnedIds((prev) => {
      const next = prev.includes(classId)
        ? prev.filter((id) => id !== classId)
        : [...prev, classId];
      try {
        localStorage.setItem(pinStorageKey, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [yearFilter, setYearFilter] = useState<string>('ALL');
  const [standardFilter, setStandardFilter] = useState<string>('ALL');
  const [sortBy, setSortBy] = useState<SortOption>('AY_ASC');

  // Desktop animated M3 popover menus
  const [openDesktopMenu, setOpenDesktopMenu] = useState<'STD' | 'SORT' | null>(null);
  const desktopMenuRef = useRef<HTMLDivElement>(null);

  // Mobile focused rubber-band bottom sheet
  const [mobileSheet, setMobileSheet] = useState<MobileSheetMode>(null);

  const fetchClasses = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/classes', { params: { date } });
      setClasses(res.data.classes || []);
      setHoliday(res.data.holiday || null);
    } catch (err: unknown) {
      setError(
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error ||
          'Failed to load classes from Finance DB'
      );
    } finally {
      setLoading(false);
    }
  }, [date]);

  useEffect(() => {
    fetchClasses();
  }, [fetchClasses]);

  useEffect(() => {
    if (!openDesktopMenu) return;
    const onPointerDown = (e: PointerEvent) => {
      if (desktopMenuRef.current && !desktopMenuRef.current.contains(e.target as Node)) {
        setOpenDesktopMenu(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenDesktopMenu(null);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [openDesktopMenu]);

  const academicYears = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of classes) {
      const yr = c.academicYear || 'Unknown';
      counts.set(yr, (counts.get(yr) || 0) + 1);
    }
    return Array.from(counts.entries())
      .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))
      .map(([year, count]) => ({ year, count }));
  }, [classes]);

  const standardCategories = useMemo(() => {
    const base = yearFilter === 'ALL' ? classes : classes.filter((c) => c.academicYear === yearFilter);
    const counts = new Map<string, number>();
    for (const c of base) {
      const std = getStandardCategory(c.grade);
      counts.set(std, (counts.get(std) || 0) + 1);
    }
    return Array.from(counts.entries())
      .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))
      .map(([standard, count]) => ({ standard, count }));
  }, [classes, yearFilter]);

  useEffect(() => {
    if (
      standardFilter !== 'ALL' &&
      !standardCategories.some((item) => item.standard === standardFilter)
    ) {
      setStandardFilter('ALL');
    }
  }, [standardCategories, standardFilter]);

  const categoryScoped = useMemo(() => {
    return classes.filter((cls) => {
      if (yearFilter !== 'ALL' && cls.academicYear !== yearFilter) return false;
      if (standardFilter !== 'ALL' && getStandardCategory(cls.grade) !== standardFilter) return false;
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        cls.name.toLowerCase().includes(q) ||
        cls.academicYear.toLowerCase().includes(q) ||
        cls.grade.toLowerCase().includes(q) ||
        cls.board.toLowerCase().includes(q)
      );
    });
  }, [classes, yearFilter, standardFilter, search]);

  const statusCounts = useMemo(() => {
    const marked = categoryScoped.filter((c) => c.todaySessions.length > 0).length;
    const off = categoryScoped.filter(
      (c) => c.todaySessions.length === 0 && Boolean(c.dayReason)
    ).length;
    return {
      all: categoryScoped.length,
      marked,
      off,
      pending: categoryScoped.length - marked - off,
    };
  }, [categoryScoped]);

  const filteredAndSorted = useMemo(() => {
    const filtered = categoryScoped.filter((cls) => {
      const isMarked = cls.todaySessions.length > 0;
      const hasReason = !isMarked && Boolean(cls.dayReason);
      if (statusFilter === 'PENDING' && (isMarked || hasReason)) return false;
      if (statusFilter === 'MARKED' && !isMarked) return false;
      return true;
    });

    const sorted = [...filtered];
    sorted.sort((a, b) => {
      if (sortBy === 'AY_ASC') {
        const yCmp = a.academicYear.localeCompare(b.academicYear, undefined, { numeric: true });
        return yCmp !== 0 ? yCmp : a.name.localeCompare(b.name, undefined, { numeric: true });
      }
      if (sortBy === 'AY_DESC') {
        const yCmp = b.academicYear.localeCompare(a.academicYear, undefined, { numeric: true });
        return yCmp !== 0 ? yCmp : a.name.localeCompare(b.name, undefined, { numeric: true });
      }
      if (sortBy === 'PENDING_FIRST') {
        const aRank = a.todaySessions.length > 0 ? 2 : a.dayReason ? 1 : 0;
        const bRank = b.todaySessions.length > 0 ? 2 : b.dayReason ? 1 : 0;
        if (aRank !== bRank) return aRank - bRank;
        const yCmp = a.academicYear.localeCompare(b.academicYear, undefined, { numeric: true });
        return yCmp !== 0 ? yCmp : a.name.localeCompare(b.name, undefined, { numeric: true });
      }
      return a.name.localeCompare(b.name, undefined, { numeric: true });
    });

    return sorted;
  }, [categoryScoped, statusFilter, sortBy]);

  const groupedByYear = useMemo(() => {
    if ((sortBy !== 'AY_ASC' && sortBy !== 'AY_DESC') || yearFilter !== 'ALL') {
      return null;
    }
    const groups = new Map<string, ClassItem[]>();
    for (const cls of filteredAndSorted) {
      const yr = cls.academicYear || 'Unknown';
      const list = groups.get(yr);
      if (list) list.push(cls);
      else groups.set(yr, [cls]);
    }
    return Array.from(groups.entries());
  }, [filteredAndSorted, sortBy, yearFilter]);

  const globalMarkedCount = classes.filter((c) => c.todaySessions.length > 0).length;
  const globalOffCount = classes.filter(
    (c) => c.todaySessions.length === 0 && Boolean(c.dayReason)
  ).length;
  const multiReasonClasses: CalendarDayClassItem[] = useMemo(
    () =>
      classes.map((c) => ({
        id: c.id,
        name: c.name,
        grade: c.grade,
        stream: c.stream,
        board: c.board,
        section: c.section,
        academicYear: c.academicYear,
        studentCount: c.studentCount,
        status:
          c.todaySessions.length > 0
            ? 'MARKED'
            : c.dayReason
            ? 'REASON_ASSIGNED'
            : 'UNMARKED',
        sessions: c.todaySessions,
        dayReason: c.dayReason || null,
      })),
    [classes]
  );
  const activeFilterCount =
    (yearFilter !== 'ALL' ? 1 : 0) +
    (standardFilter !== 'ALL' ? 1 : 0) +
    (sortBy !== 'AY_ASC' ? 1 : 0);
  const hasAnyFilter =
    activeFilterCount > 0 || statusFilter !== 'ALL' || Boolean(search.trim());

  const clearAllFilters = () => {
    setYearFilter('ALL');
    setStandardFilter('ALL');
    setStatusFilter('ALL');
    setSortBy('AY_ASC');
    setSearch('');
  };

  const pinnedClasses = useMemo(
    () => filteredAndSorted.filter((c) => pinnedIds.includes(c.id)),
    [filteredAndSorted, pinnedIds]
  );

  const renderClassCard = (cls: ClassItem) => {
    const latest = cls.todaySessions[0];
    const isMarked = cls.todaySessions.length > 0;
    const dayReason = !isMarked ? cls.dayReason : null;
    const reasonMeta = dayReason ? getClassReasonKindMeta(dayReason.kind) : null;
    const isPinned = pinnedIds.includes(cls.id);
    const rate = latest ? Math.min(100, Math.max(0, latest.summary.attendanceRate)) : 0;

    return (
      <div
        key={cls.id}
        role="button"
        tabIndex={0}
        onClick={() => navigate(`/classes/${cls.id}/take?date=${date}`)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            navigate(`/classes/${cls.id}/take?date=${date}`);
          }
        }}
        className="text-left group cursor-pointer active:scale-[0.985] transition-transform duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-[24px]"
      >
        <div className="h-full rounded-[24px] bg-surface-container-low border border-outline-variant/30 p-5 sm:p-6 flex flex-col justify-between gap-5 transition-all duration-200 group-hover:bg-surface-container group-hover:border-primary/35 group-hover:shadow-md">
          {/* Top Overline + Status Pill + Pin */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2.5">
              <span className="text-xs font-medium text-on-surface-variant truncate">
                AY {cls.academicYear} • {getStandardCategory(cls.grade)}
                {cls.board ? ` • ${cls.board}` : ''}
              </span>

              <div className="flex items-center gap-2 shrink-0">
                {isMarked && latest ? (
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1 rounded-full bg-primary-container text-on-primary-container">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {latest.summary.attendanceRate}%
                  </span>
                ) : dayReason && reasonMeta ? (
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1 rounded-full bg-secondary-container text-on-secondary-container">
                    <CalendarOff className="w-3.5 h-3.5" />
                    {reasonMeta.shortLabel}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1 rounded-full bg-tertiary-container/80 text-on-tertiary-container">
                    <Clock className="w-3.5 h-3.5" />
                    Pending
                  </span>
                )}

                <button
                  type="button"
                  onClick={(e) => togglePin(cls.id, e)}
                  aria-label={isPinned ? 'Unpin class' : 'Pin class'}
                  title={isPinned ? 'Unpin class' : 'Pin class to top'}
                  className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                    isPinned
                      ? 'text-amber-500 bg-amber-500/15'
                      : 'text-on-surface-variant/60 hover:text-on-surface hover:bg-surface-container-highest'
                  }`}
                >
                  <Star className={`w-4 h-4 ${isPinned ? 'fill-current' : ''}`} />
                </button>
              </div>
            </div>

            {/* Primary Headline + Trailing Arrow */}
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-base sm:text-lg font-bold tracking-tight text-on-surface truncate">
                {cls.name}
              </h3>
              <ChevronRight className="w-4.5 h-4.5 text-on-surface-variant shrink-0 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-primary" />
            </div>
          </div>

          {/* Bottom Supporting Info & M3 Progress Bar */}
          {isMarked && latest ? (
            <div className="space-y-2.5">
              <div className="h-1.5 w-full rounded-full bg-surface-container-highest overflow-hidden">
                <div
                  className="h-full rounded-full bg-primary transition-all duration-300"
                  style={{ width: `${rate}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-xs pt-0.5">
                <span className="inline-flex items-center gap-1.5 font-medium text-on-surface-variant">
                  <Users className="w-3.5 h-3.5" />
                  {latest.summary.present}/{latest.summary.total} Present
                </span>
                <span
                  className={`font-semibold ${
                    latest.summary.absent > 0 ? 'text-error' : 'text-on-surface-variant'
                  }`}
                >
                  {latest.summary.absent} Absent
                </span>
              </div>
            </div>
          ) : dayReason ? (
            <div className="flex items-center justify-between gap-2 text-xs pt-1">
              <span className="font-semibold text-on-secondary-container truncate">
                {dayReason.reason}
              </span>
              <span className="font-semibold text-primary/85 shrink-0">Edit / Mark</span>
            </div>
          ) : (
            <div className="flex items-center justify-between text-xs pt-1">
              <span className="inline-flex items-center gap-1.5 font-medium text-on-surface-variant">
                <Users className="w-3.5 h-3.5" />
                {cls.studentCount} Students
              </span>
              <span className="font-semibold text-primary/85 group-hover:text-primary transition-colors">
                Mark roll call
              </span>
            </div>
          )}
        </div>
      </div>
    );
  };

  const sheetTitle =
    mobileSheet === 'YEAR'
      ? 'Select Academic Year'
      : mobileSheet === 'STD'
      ? 'Select Standard'
      : mobileSheet === 'SORT'
      ? 'Sort Classes'
      : 'Filter & Sort Classes';

  return (
    <div className="space-y-6 sm:space-y-7">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">Take Attendance</h1>
          <p className="text-xs sm:text-sm text-on-surface-variant mt-1 leading-relaxed">
            {loading
              ? 'Syncing classes from Finance...'
              : `${globalMarkedCount} of ${classes.length} classes marked${
                  globalOffCount > 0 ? ` • ${globalOffCount} holiday/off` : ''
                } for ${date}`}
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <M3DatePicker value={date} onChange={setDate} />
          <M3Button
            type="button"
            variant="tonal"
            size="sm"
            onClick={() => navigate(`/calendar?date=${date}`)}
            className="min-h-[44px]"
          >
            <CalendarDays className="w-4 h-4" />
            Calendar
          </M3Button>
          {isCoordinator && !loading && classes.some((c) => c.todaySessions.length === 0) && (
            <M3Button
              type="button"
              variant="outlined"
              size="sm"
              onClick={() => setMultiReasonOpen(true)}
              className="min-h-[44px]"
            >
              <Layers className="w-4 h-4" />
              Multi-Class Off
            </M3Button>
          )}
        </div>
      </div>

      {/* Unified M3 Control Bar */}
      <div className="bg-surface-container-low/80 border border-outline-variant/30 rounded-[28px] p-4 sm:p-5 space-y-4">
        {/* Row 1: Search + Segmented Status Control */}
        <div className="flex flex-col md:flex-row md:items-center gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-on-surface-variant absolute left-4 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search class, standard, board, or year..."
              className="w-full min-h-[48px] pl-11 pr-10 rounded-full bg-surface border border-outline-variant/45 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Clear search"
                className="absolute right-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* M3 Segmented Button Group */}
          <div
            role="group"
            aria-label="Filter by attendance status"
            className="grid grid-cols-3 md:inline-flex rounded-2xl border border-outline-variant/45 bg-surface p-1 gap-1 shrink-0"
          >
            {(
              [
                { key: 'ALL', label: `All (${statusCounts.all})` },
                { key: 'PENDING', label: `Pending (${statusCounts.pending})` },
                { key: 'MARKED', label: `Marked (${statusCounts.marked})` },
              ] as const
            ).map((seg) => {
              const active = statusFilter === seg.key;
              return (
                <button
                  key={seg.key}
                  type="button"
                  onClick={() => setStatusFilter(seg.key)}
                  className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-secondary-container text-on-secondary-container shadow-2xs'
                      : 'text-on-surface-variant hover:bg-surface-container'
                  }`}
                >
                  {seg.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Row 2 (Desktop): 1-tap Academic Year Pills + Animated M3 Popover Menus for Standard & Sort */}
        <div
          ref={desktopMenuRef}
          className="hidden md:flex items-center justify-between gap-3 pt-1 flex-wrap"
        >
          {/* Direct 1-click Academic Year Pills */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[11px] font-bold text-on-surface-variant uppercase tracking-wider mr-1">
              Academic Year:
            </span>
            <M3Chip selected={yearFilter === 'ALL'} onClick={() => setYearFilter('ALL')}>
              All ({classes.length})
            </M3Chip>
            {academicYears.map(({ year, count }) => (
              <M3Chip
                key={year}
                selected={yearFilter === year}
                onClick={() => setYearFilter(year)}
              >
                {year} ({count})
              </M3Chip>
            ))}
          </div>

          {/* Distinct Custom M3 Popover Menus for Standard & Sort */}
          <div className="flex items-center gap-2 relative">
            {/* Standard Menu */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setOpenDesktopMenu((prev) => (prev === 'STD' ? null : 'STD'))}
                className={`inline-flex items-center gap-2 min-h-[38px] px-3.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                  standardFilter !== 'ALL'
                    ? 'bg-secondary-container text-on-secondary-container border-transparent'
                    : 'bg-surface border-outline-variant/70 text-on-surface hover:bg-surface-container'
                }`}
              >
                <GraduationCap className="w-3.5 h-3.5 text-primary" />
                <span>Std: {standardFilter === 'ALL' ? 'All' : standardFilter}</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform duration-200 ${
                    openDesktopMenu === 'STD' ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {openDesktopMenu === 'STD' && (
                <div className="absolute right-0 mt-2 w-52 z-40 rounded-2xl bg-surface-container-high border border-outline-variant/60 shadow-xl p-1.5 m3-menu-enter">
                  <button
                    type="button"
                    onClick={() => {
                      setStandardFilter('ALL');
                      setOpenDesktopMenu(null);
                    }}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer transition-colors ${
                      standardFilter === 'ALL'
                        ? 'bg-secondary-container text-on-secondary-container'
                        : 'text-on-surface hover:bg-surface-container-highest'
                    }`}
                  >
                    <span>All Standards</span>
                    {standardFilter === 'ALL' && <Check className="w-3.5 h-3.5" />}
                  </button>
                  {standardCategories.map(({ standard, count }) => (
                    <button
                      key={standard}
                      type="button"
                      onClick={() => {
                        setStandardFilter(standard);
                        setOpenDesktopMenu(null);
                      }}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer transition-colors ${
                        standardFilter === standard
                          ? 'bg-secondary-container text-on-secondary-container'
                          : 'text-on-surface hover:bg-surface-container-highest'
                      }`}
                    >
                      <span>
                        {standard} <span className="opacity-70">({count})</span>
                      </span>
                      {standardFilter === standard && <Check className="w-3.5 h-3.5" />}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Sort Menu */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setOpenDesktopMenu((prev) => (prev === 'SORT' ? null : 'SORT'))}
                className={`inline-flex items-center gap-2 min-h-[38px] px-3.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                  sortBy !== 'AY_ASC'
                    ? 'bg-secondary-container text-on-secondary-container border-transparent'
                    : 'bg-surface border-outline-variant/70 text-on-surface hover:bg-surface-container'
                }`}
              >
                <ArrowUpDown className="w-3.5 h-3.5 text-primary" />
                <span>{SORT_LABELS[sortBy]}</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform duration-200 ${
                    openDesktopMenu === 'SORT' ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {openDesktopMenu === 'SORT' && (
                <div className="absolute right-0 mt-2 w-56 z-40 rounded-2xl bg-surface-container-high border border-outline-variant/60 shadow-xl p-1.5 m3-menu-enter">
                  {(Object.entries(SORT_LABELS) as [SortOption, string][]).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => {
                        setSortBy(val);
                        setOpenDesktopMenu(null);
                      }}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer transition-colors ${
                        sortBy === val
                          ? 'bg-secondary-container text-on-secondary-container'
                          : 'text-on-surface hover:bg-surface-container-highest'
                      }`}
                    >
                      <span>{label}</span>
                      {sortBy === val && <Check className="w-3.5 h-3.5" />}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {hasAnyFilter && (
              <button
                type="button"
                onClick={clearAllFilters}
                className="inline-flex items-center gap-1 text-xs font-bold text-primary hover:bg-primary/10 px-2.5 py-1.5 rounded-full cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Reset
              </button>
            )}
          </div>
        </div>

        {/* Row 2 (Mobile): Dedicated trigger chips opening focused rubber-band Bottom Sheets */}
        <div className="flex md:hidden items-center gap-2.5 overflow-x-auto no-scrollbar pt-1 pb-0.5">
          <M3Chip
            selected={activeFilterCount > 0}
            onClick={() => setMobileSheet('ALL')}
            className="shrink-0"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            All Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
          </M3Chip>

          <M3Chip
            selected={yearFilter !== 'ALL'}
            onClick={() => setMobileSheet('YEAR')}
            className="shrink-0"
          >
            Year: {yearFilter === 'ALL' ? 'All' : yearFilter}
            <ChevronDown className="w-3 h-3 opacity-75" />
          </M3Chip>

          <M3Chip
            selected={standardFilter !== 'ALL'}
            onClick={() => setMobileSheet('STD')}
            className="shrink-0"
          >
            Std: {standardFilter === 'ALL' ? 'All' : standardFilter}
            <ChevronDown className="w-3 h-3 opacity-75" />
          </M3Chip>

          <M3Chip
            selected={sortBy !== 'AY_ASC'}
            onClick={() => setMobileSheet('SORT')}
            className="shrink-0"
          >
            <ArrowUpDown className="w-3 h-3" />
            Sort
          </M3Chip>

          {hasAnyFilter && (
            <M3Chip onClick={clearAllFilters} className="shrink-0 text-primary">
              <RotateCcw className="w-3 h-3" /> Reset
            </M3Chip>
          )}
        </div>
      </div>

      {holiday && (
        <div className="p-4 rounded-2xl bg-secondary-container text-on-secondary-container flex items-center gap-3 text-xs sm:text-sm font-medium">
          <CalendarOff className="w-4.5 h-4.5 shrink-0" />
          <span>
            {getHolidayKindMeta(holiday.kind).label} on {holiday.date}:{' '}
            <strong>{holiday.title}</strong> (Attendance optional)
          </span>
        </div>
      )}

      {error && (
        <M3Card variant="outlined" className="p-5 border-error text-error text-sm font-medium">
          {error}
        </M3Card>
      )}

      {!loading && pinnedClasses.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center gap-2 px-1">
            <Star className="w-4 h-4 text-amber-500 fill-current" />
            <h2 className="text-sm font-semibold text-on-surface-variant">
              Pinned Classes
            </h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
            {pinnedClasses.map(renderClassCard)}
          </div>
        </section>
      )}

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div key={n} className="h-36 rounded-[24px] bg-surface-container animate-pulse" />
          ))}
        </div>
      ) : filteredAndSorted.length === 0 ? (
        <M3Card className="p-10 text-center space-y-3">
          <p className="text-base font-semibold text-on-surface">No classes match your filters</p>
          <p className="text-xs sm:text-sm text-on-surface-variant">
            Try resetting the academic year, standard, or status filters.
          </p>
          {hasAnyFilter && (
            <div className="pt-2">
              <M3Button variant="tonal" size="sm" onClick={clearAllFilters}>
                <RotateCcw className="w-3.5 h-3.5" /> Reset all filters
              </M3Button>
            </div>
          )}
        </M3Card>
      ) : groupedByYear ? (
        <div className="space-y-8">
          {groupedByYear.map(([year, items]) => (
            <section key={year} className="space-y-4">
              <div className="flex items-center gap-3 px-1">
                <h2 className="text-sm font-semibold text-primary shrink-0">
                  Academic Year {year}
                </h2>
                <div className="h-px bg-outline-variant/40 flex-1" />
                <span className="text-xs font-medium px-3 py-1 rounded-full bg-surface-container text-on-surface-variant shrink-0">
                  {items.length} {items.length === 1 ? 'Class' : 'Classes'}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
                {items.map(renderClassCard)}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
          {filteredAndSorted.map(renderClassCard)}
        </div>
      )}

      {/* Mobile Focused Rubber-Band Bottom Sheet */}
      <M3BottomSheet
        open={mobileSheet !== null}
        onClose={() => setMobileSheet(null)}
        title={sheetTitle}
        subtitle="Tap an option below"
      >
        <div className="space-y-5">
          {(mobileSheet === 'ALL' || mobileSheet === 'YEAR') && (
            <div className="space-y-2">
              {mobileSheet === 'ALL' && (
                <div className="text-xs font-bold text-on-surface-variant uppercase tracking-wider">
                  Academic Year
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                <M3Chip
                  selected={yearFilter === 'ALL'}
                  onClick={() => {
                    setYearFilter('ALL');
                    if (mobileSheet === 'YEAR') setMobileSheet(null);
                  }}
                >
                  {yearFilter === 'ALL' && <Check className="w-3.5 h-3.5" />}
                  All Years ({classes.length})
                </M3Chip>
                {academicYears.map(({ year, count }) => (
                  <M3Chip
                    key={year}
                    selected={yearFilter === year}
                    onClick={() => {
                      setYearFilter(year);
                      if (mobileSheet === 'YEAR') setMobileSheet(null);
                    }}
                  >
                    {yearFilter === year && <Check className="w-3.5 h-3.5" />}
                    {year} ({count})
                  </M3Chip>
                ))}
              </div>
            </div>
          )}

          {(mobileSheet === 'ALL' || mobileSheet === 'STD') && (
            <div className="space-y-2">
              {mobileSheet === 'ALL' && (
                <div className="text-xs font-bold text-on-surface-variant uppercase tracking-wider">
                  Standard
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                <M3Chip
                  selected={standardFilter === 'ALL'}
                  onClick={() => {
                    setStandardFilter('ALL');
                    if (mobileSheet === 'STD') setMobileSheet(null);
                  }}
                >
                  {standardFilter === 'ALL' && <Check className="w-3.5 h-3.5" />}
                  All Standards
                </M3Chip>
                {standardCategories.map(({ standard, count }) => (
                  <M3Chip
                    key={standard}
                    selected={standardFilter === standard}
                    onClick={() => {
                      setStandardFilter(standard);
                      if (mobileSheet === 'STD') setMobileSheet(null);
                    }}
                  >
                    {standardFilter === standard && <Check className="w-3.5 h-3.5" />}
                    {standard} ({count})
                  </M3Chip>
                ))}
              </div>
            </div>
          )}

          {(mobileSheet === 'ALL' || mobileSheet === 'SORT') && (
            <div className="space-y-2">
              {mobileSheet === 'ALL' && (
                <div className="text-xs font-bold text-on-surface-variant uppercase tracking-wider">
                  Sort Order
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                {(Object.entries(SORT_LABELS) as [SortOption, string][]).map(([val, label]) => (
                  <M3Chip
                    key={val}
                    selected={sortBy === val}
                    onClick={() => {
                      setSortBy(val);
                      if (mobileSheet === 'SORT') setMobileSheet(null);
                    }}
                  >
                    {sortBy === val && <Check className="w-3.5 h-3.5" />}
                    {label}
                  </M3Chip>
                ))}
              </div>
            </div>
          )}

          <div className="flex gap-2 pt-2">
            {hasAnyFilter && (
              <M3Button variant="outlined" onClick={clearAllFilters} className="flex-1">
                Reset
              </M3Button>
            )}
            <M3Button onClick={() => setMobileSheet(null)} className="flex-1">
              Show {filteredAndSorted.length} Classes
            </M3Button>
          </div>
        </div>
      </M3BottomSheet>

      {isCoordinator && (
        <MultiClassReasonSheet
          open={multiReasonOpen}
          onClose={() => setMultiReasonOpen(false)}
          date={date}
          classes={multiReasonClasses}
          onSaved={fetchClasses}
        />
      )}
    </div>
  );
};
