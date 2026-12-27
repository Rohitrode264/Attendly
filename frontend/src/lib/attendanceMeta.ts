export type HolidayKind =
  | 'WEEKLY_OFF'
  | 'PUBLIC_FESTIVAL'
  | 'INSTITUTE_BREAK'
  | 'EXAM_PREP'
  | 'EMERGENCY_WEATHER'
  | 'OTHER';

export type ClassReasonKind =
  | 'CLASS_HOLIDAY'
  | 'EXAM_PREP'
  | 'EVENT_ACTIVITY'
  | 'TEACHER_UNAVAILABLE'
  | 'WEEKLY_OFF'
  | 'OTHER';

export interface HolidayKindMeta {
  key: HolidayKind;
  label: string;
  shortLabel: string;
  defaultTitle: string;
  description: string;
}

export interface ClassReasonKindMeta {
  key: ClassReasonKind;
  label: string;
  shortLabel: string;
  defaultReason: string;
}

export const HOLIDAY_KINDS: HolidayKindMeta[] = [
  {
    key: 'WEEKLY_OFF',
    label: 'Sunday / Weekly Off',
    shortLabel: 'Weekly Off',
    defaultTitle: 'Sunday Weekly Off',
    description: 'Scheduled weekend or regular weekly off',
  },
  {
    key: 'PUBLIC_FESTIVAL',
    label: 'Festival / Public Holiday',
    shortLabel: 'Festival',
    defaultTitle: '',
    description: 'National, state, or cultural festival holiday',
  },
  {
    key: 'INSTITUTE_BREAK',
    label: 'Institute / Academic Break',
    shortLabel: 'Break',
    defaultTitle: 'Institute Holiday',
    description: 'Declared vacation, term break, or founder day',
  },
  {
    key: 'EXAM_PREP',
    label: 'Exam / Study Leave',
    shortLabel: 'Exam Leave',
    defaultTitle: 'Exam Preparation Leave',
    description: 'Preparatory leave or board exam off day',
  },
  {
    key: 'EMERGENCY_WEATHER',
    label: 'Weather / Unscheduled Closure',
    shortLabel: 'Unscheduled',
    defaultTitle: 'Unscheduled Closure',
    description: 'Heavy rain, transport strike, or emergency off',
  },
  {
    key: 'OTHER',
    label: 'Other Holiday',
    shortLabel: 'Holiday',
    defaultTitle: '',
    description: 'Any other non-instructional day',
  },
];

export const CLASS_REASON_KINDS: ClassReasonKindMeta[] = [
  {
    key: 'CLASS_HOLIDAY',
    label: 'Class Holiday',
    shortLabel: 'Holiday',
    defaultReason: 'Class holiday declared',
  },
  {
    key: 'EXAM_PREP',
    label: 'Exam / Prep Off',
    shortLabel: 'Exam Off',
    defaultReason: 'Exam / preparatory off',
  },
  {
    key: 'EVENT_ACTIVITY',
    label: 'Event / PTM / Activity',
    shortLabel: 'Event',
    defaultReason: 'PTM / school event activity',
  },
  {
    key: 'TEACHER_UNAVAILABLE',
    label: 'Faculty Unavailable',
    shortLabel: 'No Faculty',
    defaultReason: 'Lecture cancelled / faculty unavailable',
  },
  {
    key: 'WEEKLY_OFF',
    label: 'Batch Weekly Off',
    shortLabel: 'Batch Off',
    defaultReason: 'Batch weekly off',
  },
  {
    key: 'OTHER',
    label: 'Other Reason',
    shortLabel: 'Other',
    defaultReason: '',
  },
];

export const CLASS_REASON_PRESETS = [
  'Holiday for lower classes',
  'Exam preparation leave',
  'PTM / Academic event',
  'Faculty unavailable',
  'Half-day / Early dispersal',
];

export function getHolidayKindMeta(kind?: string): HolidayKindMeta {
  return HOLIDAY_KINDS.find((k) => k.key === kind) || HOLIDAY_KINDS[HOLIDAY_KINDS.length - 1];
}

export function getClassReasonKindMeta(kind?: string): ClassReasonKindMeta {
  return (
    CLASS_REASON_KINDS.find((k) => k.key === kind) ||
    CLASS_REASON_KINDS[CLASS_REASON_KINDS.length - 1]
  );
}

export function getTodayIST(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export function toOrdinal(numStr: string): string {
  const n = parseInt(numStr, 10);
  if (Number.isNaN(n)) return numStr;
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

export function extractGradeNumber(grade: string): number | null {
  const match = grade.trim().match(/^(\d+)/);
  if (!match) return null;
  const n = parseInt(match[1], 10);
  return Number.isNaN(n) ? null : n;
}

export function getStandardCategory(grade: string): string {
  const clean = grade.trim().toUpperCase();
  if (!clean) return 'Other';
  if (/^11\s*&\s*12\b/.test(clean)) return '11th & 12th';
  const match = clean.match(/^(\d+)/);
  if (match) return toOrdinal(match[1]);
  return grade.trim();
}
