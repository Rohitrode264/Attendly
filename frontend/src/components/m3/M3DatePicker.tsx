import React, { useEffect, useRef, useState } from 'react';
import { format, isValid, parseISO } from 'date-fns';
import { Calendar, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { DayPicker } from 'react-day-picker';
import { M3BottomSheet, M3Button } from './M3Components';

interface M3DatePickerProps {
  value: string; // YYYY-MM-DD or ''
  onChange: (value: string) => void;
  allowClear?: boolean;
  placeholder?: string;
  compact?: boolean;
}

function getTodayIST(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export const M3DatePicker: React.FC<M3DatePickerProps> = ({
  value,
  onChange,
  allowClear = false,
  placeholder = 'Select date',
  compact = false,
}) => {
  const [open, setOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  const containerRef = useRef<HTMLDivElement>(null);

  const selectedDate = value ? parseISO(value) : undefined;
  const validSelected = selectedDate && isValid(selectedDate) ? selectedDate : undefined;
  const [month, setMonth] = useState<Date>(() => validSelected || new Date());

  useEffect(() => {
    if (validSelected) setMonth(validSelected);
  }, [value]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const update = () => setIsMobile(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    if (!open || isMobile) return;
    const onPointerDown = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, isMobile]);

  const formattedLabel = validSelected
    ? format(validSelected, compact ? 'd MMM yyyy' : 'EEE, d MMM yyyy')
    : placeholder;

  const handleSelect = (day: Date | undefined) => {
    if (!day) return;
    onChange(format(day, 'yyyy-MM-dd'));
    setOpen(false);
  };

  const calendarContent = (
    <div className="space-y-3">
      <DayPicker
        mode="single"
        month={month}
        onMonthChange={setMonth}
        selected={validSelected}
        onSelect={handleSelect}
        showOutsideDays
        classNames={{
          root: 'w-full select-none',
          months: 'w-full',
          month: 'w-full space-y-2',
          month_caption: 'flex items-center justify-between px-1 pb-2',
          caption_label: 'text-sm font-extrabold text-on-surface',
          nav: 'flex items-center gap-1',
          button_previous:
            'w-8 h-8 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container-highest cursor-pointer',
          button_next:
            'w-8 h-8 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container-highest cursor-pointer',
          month_grid: 'w-full border-collapse',
          weekdays: 'grid grid-cols-7 mb-1',
          weekday: 'text-center text-[11px] font-bold text-on-surface-variant py-1',
          weeks: 'space-y-1',
          week: 'grid grid-cols-7',
          day: 'flex items-center justify-center p-0.5',
          day_button:
            'w-9 h-9 rounded-full text-xs font-semibold flex items-center justify-center transition-colors cursor-pointer hover:bg-primary/15 text-on-surface',
          selected:
            '[&>button]:bg-primary [&>button]:text-on-primary [&>button]:font-extrabold [&>button]:hover:bg-primary',
          today: '[&>button]:ring-1 [&>button]:ring-primary [&>button]:text-primary',
          outside: '[&>button]:opacity-35',
        }}
        components={{
          Chevron: ({ orientation }) =>
            orientation === 'left' ? (
              <ChevronLeft className="w-4 h-4" />
            ) : (
              <ChevronRight className="w-4 h-4" />
            ),
        }}
      />

      <div className="flex items-center justify-between gap-2 pt-2 border-t border-outline-variant/40">
        <M3Button
          type="button"
          variant="text"
          size="sm"
          onClick={() => {
            const todayStr = getTodayIST();
            onChange(todayStr);
            setOpen(false);
          }}
        >
          Today
        </M3Button>

        {allowClear && value && (
          <M3Button
            type="button"
            variant="text"
            size="sm"
            onClick={() => {
              onChange('');
              setOpen(false);
            }}
          >
            Clear
          </M3Button>
        )}
      </div>
    </div>
  );

  return (
    <div ref={containerRef} className="relative inline-flex items-center gap-1.5">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className={`inline-flex items-center gap-2 bg-surface-container-low border border-outline-variant/55 hover:border-primary/45 rounded-full px-4 text-sm font-medium text-on-surface transition-all cursor-pointer ${
          compact ? 'min-h-[40px] text-xs px-3.5' : 'min-h-[44px]'
        }`}
      >
        <Calendar className="w-4 h-4 text-primary shrink-0" />
        <span className="whitespace-nowrap">{formattedLabel}</span>
      </button>

      {allowClear && value && (
        <button
          type="button"
          onClick={() => onChange('')}
          aria-label="Clear date"
          className="w-8 h-8 rounded-full bg-surface-container flex items-center justify-center text-on-surface-variant hover:text-on-surface cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      )}

      {!isMobile && open && (
        <div className="absolute right-0 top-full mt-2 w-[310px] z-40 rounded-3xl bg-surface-container-high border border-outline-variant/60 shadow-2xl p-4 m3-menu-enter">
          {calendarContent}
        </div>
      )}

      {isMobile && (
        <M3BottomSheet
          open={open}
          onClose={() => setOpen(false)}
          title="Pick Date"
          subtitle="Tap a day to jump to that register"
        >
          {calendarContent}
        </M3BottomSheet>
      )}
    </div>
  );
};
