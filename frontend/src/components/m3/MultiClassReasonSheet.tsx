import React, { useEffect, useMemo, useState } from 'react';
import { format, parseISO } from 'date-fns';
import {
  Check,
  CheckCircle2,
  Layers,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../../lib/api';
import {
  CLASS_REASON_KINDS,
  CLASS_REASON_PRESETS,
  ClassReasonKind,
  extractGradeNumber,
  getClassReasonKindMeta,
  getStandardCategory,
} from '../../lib/attendanceMeta';
import { M3BottomSheet, M3Button, M3Chip, M3TextField } from './M3Components';

export interface CalendarDayClassItem {
  id: string;
  name: string;
  grade: string;
  stream: string | null;
  board: string;
  section: string;
  academicYear: string;
  studentCount: number;
  status: 'MARKED' | 'REASON_ASSIGNED' | 'UNMARKED';
  sessions?: Array<{
    recordId: string;
    sessionLabel: string;
    summary: {
      total: number;
      present: number;
      absent: number;
      late: number;
      attendanceRate: number;
    };
  }>;
  dayReason?: {
    kind: ClassReasonKind;
    reason: string;
    markedBy?: { name: string; cpId: string; role: string };
  } | null;
}

interface MultiClassReasonSheetProps {
  open: boolean;
  onClose: () => void;
  date: string;
  classes: CalendarDayClassItem[];
  initialSelectedIds?: string[];
  onSaved: () => void;
}

export const MultiClassReasonSheet: React.FC<MultiClassReasonSheetProps> = ({
  open,
  onClose,
  date,
  classes,
  initialSelectedIds,
  onSaved,
}) => {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [kind, setKind] = useState<ClassReasonKind>('CLASS_HOLIDAY');
  const [reason, setReason] = useState('');
  const [search, setSearch] = useState('');
  const [listFilter, setListFilter] = useState<'ALL' | 'UNMARKED' | 'REASON_ASSIGNED'>('ALL');
  const [saving, setSaving] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [error, setError] = useState('');

  const selectableClasses = useMemo(
    () => classes.filter((c) => c.status !== 'MARKED'),
    [classes]
  );

  useEffect(() => {
    if (!open) return;
    setError('');
    setSearch('');
    setListFilter('ALL');
    setKind('CLASS_HOLIDAY');
    setReason('');

    if (initialSelectedIds && initialSelectedIds.length > 0) {
      const selectableSet = new Set(selectableClasses.map((c) => c.id));
      setSelectedIds(initialSelectedIds.filter((id) => selectableSet.has(id)));
    } else {
      setSelectedIds([]);
    }
  }, [open, date, initialSelectedIds, selectableClasses]);

  const standardGroups = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const cls of selectableClasses) {
      const std = getStandardCategory(cls.grade);
      const list = map.get(std) || [];
      list.push(cls.id);
      map.set(std, list);
    }
    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))
      .map(([standard, ids]) => ({ standard, ids }));
  }, [selectableClasses]);

  const lowerAndHigherGroups = useMemo(() => {
    const lowerIds: string[] = [];
    const higherIds: string[] = [];
    for (const cls of selectableClasses) {
      const num = extractGradeNumber(cls.grade);
      if (num === null) continue;
      if (num <= 10) lowerIds.push(cls.id);
      else higherIds.push(cls.id);
    }
    return {
      hasSplit: lowerIds.length > 0 && higherIds.length > 0,
      lowerIds,
      higherIds,
    };
  }, [selectableClasses]);

  const unmarkedIds = useMemo(
    () => classes.filter((c) => c.status === 'UNMARKED').map((c) => c.id),
    [classes]
  );

  const visibleClasses = useMemo(() => {
    return classes.filter((cls) => {
      if (listFilter === 'UNMARKED' && cls.status !== 'UNMARKED') return false;
      if (listFilter === 'REASON_ASSIGNED' && cls.status !== 'REASON_ASSIGNED') return false;
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        cls.name.toLowerCase().includes(q) ||
        cls.academicYear.toLowerCase().includes(q) ||
        cls.grade.toLowerCase().includes(q)
      );
    });
  }, [classes, listFilter, search]);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  const toggleClass = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleGroupSelection = (groupIds: string[]) => {
    if (groupIds.length === 0) return;
    const allAlreadySelected = groupIds.every((id) => selectedSet.has(id));
    if (allAlreadySelected) {
      const removeSet = new Set(groupIds);
      setSelectedIds((prev) => prev.filter((id) => !removeSet.has(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...groupIds])));
    }
  };

  const selectedWithExistingReason = useMemo(
    () =>
      classes
        .filter((c) => selectedSet.has(c.id) && c.status === 'REASON_ASSIGNED')
        .map((c) => c.id),
    [classes, selectedSet]
  );

  const handleSelectKind = (nextKind: ClassReasonKind) => {
    const prevMeta = getClassReasonKindMeta(kind);
    const nextMeta = getClassReasonKindMeta(nextKind);
    setKind(nextKind);
    if (!reason.trim() || reason.trim() === prevMeta.defaultReason) {
      setReason(nextMeta.defaultReason);
    }
  };

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedIds.length === 0) {
      setError('Select at least one unmarked or off class.');
      return;
    }
    if (reason.trim().length < 2) {
      setError('Please enter a reason (minimum 2 characters).');
      return;
    }

    setSaving(true);
    setError('');
    try {
      await api.post('/attendance/class-reasons/bulk', {
        date,
        academicClassIds: selectedIds,
        kind,
        reason: reason.trim(),
      });
      onSaved();
      onClose();
    } catch (err: unknown) {
      setError(
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error ||
          'Failed to assign reason to classes'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleBulkClear = async () => {
    if (selectedWithExistingReason.length === 0) return;
    setClearing(true);
    setError('');
    try {
      await api.post('/attendance/class-reasons/clear', {
        date,
        academicClassIds: selectedWithExistingReason,
      });
      onSaved();
      onClose();
    } catch (err: unknown) {
      setError(
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error ||
          'Failed to clear selected reasons'
      );
    } finally {
      setClearing(false);
    }
  };

  const formattedDate = (() => {
    try {
      return format(parseISO(date), 'EEE, d MMM yyyy');
    } catch {
      return date;
    }
  })();

  return (
    <M3BottomSheet
      open={open}
      onClose={onClose}
      title="Multi-Class Holiday / Reason"
      subtitle={`${formattedDate} • ${selectedIds.length} selected (${selectableClasses.length} eligible)`}
      maxWidth="2xl"
    >
      <form onSubmit={handleAssign} className="space-y-5">
        {error && (
          <div className="p-3.5 rounded-2xl bg-error-container text-on-error-container text-xs font-semibold">
            {error}
          </div>
        )}

        {/* Quick-Select Standard / Group Chips */}
        <div className="space-y-2.5 p-4 rounded-2xl bg-surface-container border border-outline-variant/30">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-on-surface-variant inline-flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-primary" /> Quick Select by Standard
            </span>
            {selectedIds.length > 0 && (
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="text-[11px] font-bold text-primary hover:underline cursor-pointer"
              >
                Clear ({selectedIds.length})
              </button>
            )}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {unmarkedIds.length > 0 && (
              <M3Chip
                selected={
                  unmarkedIds.length > 0 && unmarkedIds.every((id) => selectedSet.has(id))
                }
                onClick={() => toggleGroupSelection(unmarkedIds)}
              >
                {unmarkedIds.every((id) => selectedSet.has(id)) && (
                  <Check className="w-3.5 h-3.5" />
                )}
                All Unmarked ({unmarkedIds.length})
              </M3Chip>
            )}

            {lowerAndHigherGroups.hasSplit && (
              <M3Chip
                selected={lowerAndHigherGroups.lowerIds.every((id) => selectedSet.has(id))}
                onClick={() => toggleGroupSelection(lowerAndHigherGroups.lowerIds)}
              >
                {lowerAndHigherGroups.lowerIds.every((id) => selectedSet.has(id)) && (
                  <Check className="w-3.5 h-3.5" />
                )}
                ≤ 10th Classes ({lowerAndHigherGroups.lowerIds.length})
              </M3Chip>
            )}

            {standardGroups.map(({ standard, ids }) => {
              const allSelected = ids.every((id) => selectedSet.has(id));
              return (
                <M3Chip
                  key={standard}
                  selected={allSelected}
                  onClick={() => toggleGroupSelection(ids)}
                >
                  {allSelected && <Check className="w-3.5 h-3.5" />}
                  {standard} ({ids.length})
                </M3Chip>
              );
            })}
          </div>
        </div>

        {/* Search & Filter Class List */}
        <div className="space-y-2">
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-on-surface-variant absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter classes..."
                className="w-full min-h-[40px] pl-10 pr-8 rounded-xl bg-surface border border-outline-variant/60 text-xs focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="Clear class search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="inline-flex rounded-xl bg-surface border border-outline-variant/60 p-0.5 gap-0.5 shrink-0">
              {(
                [
                  { key: 'ALL', label: 'All' },
                  { key: 'UNMARKED', label: 'Unmarked' },
                  { key: 'REASON_ASSIGNED', label: 'Off' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setListFilter(tab.key)}
                  className={`px-3 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                    listFilter === tab.key
                      ? 'bg-secondary-container text-on-secondary-container'
                      : 'text-on-surface-variant hover:bg-surface-container'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-2xl bg-surface border border-outline-variant/40 divide-y divide-outline-variant/30 overflow-hidden max-h-60 overflow-y-auto">
            {visibleClasses.length === 0 ? (
              <div className="p-5 text-center text-xs text-on-surface-variant">
                No classes match your filter.
              </div>
            ) : (
              visibleClasses.map((cls) => {
                const isMarked = cls.status === 'MARKED';
                const isSelected = selectedSet.has(cls.id);
                const session = cls.sessions?.[0];
                const reasonMeta = cls.dayReason
                  ? getClassReasonKindMeta(cls.dayReason.kind)
                  : null;

                return (
                  <button
                    key={cls.id}
                    type="button"
                    disabled={isMarked}
                    onClick={() => toggleClass(cls.id)}
                    className={`w-full text-left px-4 py-3 transition-colors flex items-center justify-between gap-3 ${
                      isMarked
                        ? 'bg-surface-container/60 opacity-65 cursor-not-allowed'
                        : isSelected
                        ? 'bg-primary-container/60 text-on-surface cursor-pointer'
                        : 'hover:bg-surface-container cursor-pointer'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                          isMarked
                            ? 'bg-primary-container border-primary/40 text-on-primary-container'
                            : isSelected
                            ? 'bg-primary border-primary text-on-primary'
                            : 'border-outline bg-surface-container-lowest'
                        }`}
                      >
                        {isMarked ? (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        ) : isSelected ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : null}
                      </div>

                      <div className="min-w-0">
                        <div className="text-xs sm:text-sm font-bold truncate">{cls.name}</div>
                        <div className="text-[11px] text-on-surface-variant truncate">
                          AY {cls.academicYear} • {cls.studentCount} Students
                        </div>
                      </div>
                    </div>

                    <div className="shrink-0 text-right">
                      {isMarked && session ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-primary-container text-on-primary-container text-[10px] font-bold">
                          Marked ({session.summary.present}/{session.summary.total})
                        </span>
                      ) : cls.dayReason && reasonMeta ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-secondary-container text-on-secondary-container text-[10px] font-bold max-w-[160px] truncate">
                          {reasonMeta.shortLabel}: {cls.dayReason.reason}
                        </span>
                      ) : (
                        <span className="px-2.5 py-0.5 rounded-full bg-tertiary-container/75 text-on-tertiary-container text-[10px] font-bold">
                          Unmarked
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Reason Category Chips */}
        <div className="space-y-2">
          <div className="text-xs font-bold uppercase tracking-wider text-on-surface-variant px-0.5">
            Reason / Holiday Category
          </div>
          <div className="flex flex-wrap gap-1.5">
            {CLASS_REASON_KINDS.map((item) => (
              <M3Chip
                key={item.key}
                selected={kind === item.key}
                onClick={() => handleSelectKind(item.key)}
              >
                {kind === item.key && <Check className="w-3.5 h-3.5" />}
                {item.label}
              </M3Chip>
            ))}
          </div>
        </div>

        {/* Reason Preset Chips & Text Input */}
        <div className="space-y-2">
          <div className="flex flex-wrap gap-1.5">
            {CLASS_REASON_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setReason(preset)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer ${
                  reason === preset
                    ? 'bg-primary-container text-on-primary-container border-primary/40'
                    : 'bg-surface-container text-on-surface-variant border-outline-variant/50 hover:bg-surface-container-high'
                }`}
              >
                <Sparkles className="w-3 h-3" /> {preset}
              </button>
            ))}
          </div>

          <M3TextField
            label="Reason / Holiday Description"
            placeholder="e.g. Holiday for 8th, 9th & 10th classes; 11th/12th regular"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={200}
            required
          />
        </div>

        <div className="flex flex-col-reverse sm:flex-row gap-2 pt-1">
          {selectedWithExistingReason.length > 0 && (
            <M3Button
              type="button"
              variant="outlined"
              onClick={handleBulkClear}
              disabled={clearing || saving}
              className="text-error border-error/50 hover:bg-error/10"
            >
              <Trash2 className="w-4 h-4" />
              {clearing ? 'Clearing...' : `Clear (${selectedWithExistingReason.length})`}
            </M3Button>
          )}

          <M3Button
            type="submit"
            fullWidth
            size="lg"
            disabled={saving || clearing || selectedIds.length === 0}
          >
            <Check className="w-4 h-4" />
            {saving
              ? 'Assigning...'
              : `Assign to ${selectedIds.length} Class${selectedIds.length === 1 ? '' : 'es'}`}
          </M3Button>
        </div>
      </form>
    </M3BottomSheet>
  );
};
