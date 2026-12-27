import React, { useEffect, useState } from 'react';
import { format, parseISO } from 'date-fns';
import {
  AlertCircle,
  BookOpen,
  CalendarOff,
  Check,
  CloudRain,
  Landmark,
  Sparkles,
  Sun,
  Trash2,
} from 'lucide-react';
import { api } from '../../lib/api';
import { HOLIDAY_KINDS, HolidayKind } from '../../lib/attendanceMeta';
import { M3BottomSheet, M3Button, M3TextField } from './M3Components';

export interface HolidayPayload {
  date: string;
  kind: HolidayKind;
  title: string;
  note?: string;
}

interface HolidayAssignSheetProps {
  open: boolean;
  onClose: () => void;
  date: string;
  existingHoliday?: HolidayPayload | null;
  markedCount?: number;
  onSaved: () => void;
  onSwitchToMultiClass?: () => void;
}

function renderKindIcon(kind: HolidayKind) {
  switch (kind) {
    case 'WEEKLY_OFF':
      return <Sun className="w-4 h-4 shrink-0" />;
    case 'PUBLIC_FESTIVAL':
      return <Sparkles className="w-4 h-4 shrink-0" />;
    case 'INSTITUTE_BREAK':
      return <Landmark className="w-4 h-4 shrink-0" />;
    case 'EXAM_PREP':
      return <BookOpen className="w-4 h-4 shrink-0" />;
    case 'EMERGENCY_WEATHER':
      return <CloudRain className="w-4 h-4 shrink-0" />;
    default:
      return <CalendarOff className="w-4 h-4 shrink-0" />;
  }
}

export const HolidayAssignSheet: React.FC<HolidayAssignSheetProps> = ({
  open,
  onClose,
  date,
  existingHoliday,
  markedCount = 0,
  onSaved,
  onSwitchToMultiClass,
}) => {
  const [kind, setKind] = useState<HolidayKind>('PUBLIC_FESTIVAL');
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    if (existingHoliday) {
      setKind(existingHoliday.kind || 'OTHER');
      setTitle(existingHoliday.title || '');
      setNote(existingHoliday.note || '');
    } else {
      // Auto-suggest Weekly Off when the selected day is a Sunday
      let isSunday = false;
      try {
        isSunday = parseISO(date).getDay() === 0;
      } catch {
        isSunday = false;
      }
      if (isSunday) {
        setKind('WEEKLY_OFF');
        setTitle('Sunday Weekly Off');
      } else {
        setKind('PUBLIC_FESTIVAL');
        setTitle('');
      }
      setNote('');
    }
  }, [open, date, existingHoliday]);

  const handleSelectKind = (nextKind: HolidayKind) => {
    const prevMeta = HOLIDAY_KINDS.find((k) => k.key === kind);
    const nextMeta = HOLIDAY_KINDS.find((k) => k.key === nextKind);
    setKind(nextKind);
    if (!title.trim() || title.trim() === prevMeta?.defaultTitle) {
      setTitle(nextMeta?.defaultTitle || '');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Please enter a holiday name or reason.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await api.post('/attendance/holidays', {
        date,
        kind,
        title: title.trim(),
        note: note.trim() || undefined,
      });
      onSaved();
      onClose();
    } catch (err: unknown) {
      setError(
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error ||
          'Failed to save holiday'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!existingHoliday) return;
    setRemoving(true);
    setError('');
    try {
      await api.delete(`/attendance/holidays/${date}`);
      onSaved();
      onClose();
    } catch (err: unknown) {
      setError(
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error ||
          'Failed to remove holiday'
      );
    } finally {
      setRemoving(false);
    }
  };

  const formattedDate = (() => {
    try {
      return format(parseISO(date), 'EEEE, d MMM yyyy');
    } catch {
      return date;
    }
  })();

  return (
    <M3BottomSheet
      open={open}
      onClose={onClose}
      title={existingHoliday ? 'Edit Day Holiday' : 'Mark Day as Holiday'}
      subtitle={`${formattedDate} • Specify holiday type & details`}
      maxWidth="xl"
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        {markedCount > 0 && (
          <div className="p-4 rounded-2xl bg-tertiary-container/80 text-on-tertiary-container text-xs space-y-2.5">
            <div className="flex items-start gap-2 font-semibold">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                {markedCount} class{markedCount === 1 ? ' already has' : 'es already have'} attendance
                recorded on this day. Marking a whole-day holiday leaves those records intact. If
                only certain classes had a holiday, assign reasons to just those classes instead.
              </span>
            </div>
            {onSwitchToMultiClass && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onSwitchToMultiClass();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-surface text-on-surface font-bold text-xs shadow-2xs cursor-pointer hover:bg-surface-container"
              >
                Assign Holiday to Specific Classes Instead
              </button>
            )}
          </div>
        )}

        {error && (
          <div className="p-3 rounded-2xl bg-error-container text-on-error-container text-xs font-semibold">
            {error}
          </div>
        )}

        <div className="space-y-2.5">
          <div className="text-xs font-semibold text-on-surface-variant px-0.5">
            Kind of Holiday
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {HOLIDAY_KINDS.map((item) => {
              const selected = kind === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => handleSelectKind(item.key)}
                  className={`text-left p-3.5 rounded-2xl border transition-all cursor-pointer flex items-start gap-3 active:scale-[0.98] ${
                    selected
                      ? 'bg-secondary-container text-on-secondary-container border-primary/45 shadow-2xs'
                      : 'bg-surface border-outline-variant/45 text-on-surface hover:bg-surface-container'
                  }`}
                >
                  <div
                    className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                      selected
                        ? 'bg-primary text-on-primary'
                        : 'bg-surface-container-high text-on-surface-variant'
                    }`}
                  >
                    {renderKindIcon(item.key)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-xs font-bold truncate">{item.label}</span>
                      {selected && <Check className="w-3.5 h-3.5 text-primary shrink-0" />}
                    </div>
                    <p className="text-[11px] opacity-75 leading-snug mt-0.5">{item.description}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <M3TextField
          label="Holiday Name / Title"
          placeholder="e.g. Sunday Weekly Off, Diwali, Republic Day"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={100}
          required
        />

        <M3TextField
          label="Additional Note (optional)"
          placeholder="e.g. Institute closed for annual festival"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={300}
        />

        <div className="flex flex-col-reverse sm:flex-row gap-2 pt-1">
          {existingHoliday && (
            <M3Button
              type="button"
              variant="outlined"
              onClick={handleDelete}
              disabled={removing || saving}
              className="sm:w-auto text-error border-error/50 hover:bg-error/10"
            >
              <Trash2 className="w-4 h-4" />
              {removing ? 'Removing...' : 'Remove Holiday'}
            </M3Button>
          )}
          <M3Button type="submit" fullWidth size="lg" disabled={saving || removing}>
            <CalendarOff className="w-4 h-4" />
            {saving ? 'Saving Holiday...' : existingHoliday ? 'Update Holiday' : 'Save Day Holiday'}
          </M3Button>
        </div>
      </form>
    </M3BottomSheet>
  );
};
