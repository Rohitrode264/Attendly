import { HolidayKind } from '../models/Holiday.model';

export interface HolidayDocLike {
  date: string;
  kind?: HolidayKind;
  title: string;
  note?: string;
  isWorkingDayOverride?: boolean;
  createdByCpId?: string;
  updatedAt?: Date;
}

export interface EffectiveHoliday {
  date: string;
  kind: HolidayKind;
  title: string;
  note: string;
  isDefault?: boolean;
  createdByCpId?: string;
  updatedAt?: Date;
}

/**
 * Checks in UTC whether a YYYY-MM-DD calendar date falls on a Sunday.
 * Using UTC avoids server-timezone shifting across midnight.
 */
export function isSundayDate(dateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const parsed = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return false;
  return parsed.getUTCDay() === 0;
}

export function getDefaultSundayHoliday(dateStr: string): EffectiveHoliday {
  return {
    date: dateStr,
    kind: 'WEEKLY_OFF',
    title: 'Sunday Weekly Off',
    note: 'Default weekly holiday',
    isDefault: true,
  };
}

/**
 * Resolves the effective holiday for a single date:
 * - Explicit working-day override (e.g. Coordinator opened a Sunday for extra class) -> null
 * - Explicit DB holiday -> formatted holiday
 * - Otherwise, Sundays automatically default to WEEKLY_OFF ("Sunday Weekly Off")
 */
export function resolveEffectiveHoliday(
  dateStr: string,
  doc?: HolidayDocLike | null
): EffectiveHoliday | null {
  if (doc) {
    if (doc.isWorkingDayOverride) return null;
    return {
      date: doc.date,
      kind: doc.kind || 'OTHER',
      title: doc.title,
      note: doc.note || '',
      isDefault: false,
      ...(doc.createdByCpId ? { createdByCpId: doc.createdByCpId } : {}),
      ...(doc.updatedAt ? { updatedAt: doc.updatedAt } : {}),
    };
  }
  if (isSundayDate(dateStr)) {
    return getDefaultSundayHoliday(dateStr);
  }
  return null;
}

/**
 * Returns every Sunday (YYYY-MM-DD) inside a YYYY-MM month.
 */
export function getSundaysInMonth(month: string): string[] {
  if (!/^\d{4}-\d{2}$/.test(month)) return [];
  const [yearStr, monthStr] = month.split('-');
  const year = Number(yearStr);
  const monthIdx = Number(monthStr) - 1;
  const cursor = new Date(Date.UTC(year, monthIdx, 1));
  const sundays: string[] = [];

  while (cursor.getUTCFullYear() === year && cursor.getUTCMonth() === monthIdx) {
    if (cursor.getUTCDay() === 0) {
      sundays.push(cursor.toISOString().slice(0, 10));
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return sundays;
}

/**
 * Returns every Sunday (YYYY-MM-DD) between startDate and endDate inclusive.
 */
export function getSundaysInRange(startDate: string, endDate: string): string[] {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) return [];
  const start = new Date(`${startDate}T00:00:00Z`);
  const end = new Date(`${endDate}T00:00:00Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start > end) return [];

  // Advance directly to first Sunday >= start
  const offset = (7 - start.getUTCDay()) % 7;
  start.setUTCDate(start.getUTCDate() + offset);

  const sundays: string[] = [];
  while (start <= end) {
    sundays.push(start.toISOString().slice(0, 10));
    start.setUTCDate(start.getUTCDate() + 7);
  }
  return sundays;
}

/**
 * Merges DB holiday records with default Sunday holidays across the provided Sunday dates.
 * Explicit `isWorkingDayOverride` docs suppress the default Sunday cleanly.
 */
export function mergeHolidaysForDates(
  defaultSundayDates: string[],
  dbDocs: HolidayDocLike[]
): EffectiveHoliday[] {
  const byDate = new Map<string, EffectiveHoliday>();
  const overriddenDates = new Set<string>();

  for (const doc of dbDocs) {
    if (doc.isWorkingDayOverride) {
      overriddenDates.add(doc.date);
      continue;
    }
    byDate.set(doc.date, {
      date: doc.date,
      kind: doc.kind || 'OTHER',
      title: doc.title,
      note: doc.note || '',
      isDefault: false,
      ...(doc.createdByCpId ? { createdByCpId: doc.createdByCpId } : {}),
      ...(doc.updatedAt ? { updatedAt: doc.updatedAt } : {}),
    });
  }

  for (const sunDate of defaultSundayDates) {
    if (byDate.has(sunDate) || overriddenDates.has(sunDate)) continue;
    if (isSundayDate(sunDate)) {
      byDate.set(sunDate, getDefaultSundayHoliday(sunDate));
    }
  }

  return Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
}

export function mergeHolidaysForMonth(month: string, dbDocs: HolidayDocLike[]): EffectiveHoliday[] {
  return mergeHolidaysForDates(getSundaysInMonth(month), dbDocs);
}
