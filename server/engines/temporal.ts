import type {DeadlineRule} from '../../src/types/pact.ts';

// Regional public holiday calendars (YYYY-MM-DD) for deterministic business-day math across 2026-2028
export const REGIONAL_HOLIDAYS: Record<'IN' | 'US' | 'UK' | 'SG', ReadonlySet<string>> = {
  IN: new Set([
    // 2026
    '2026-01-26', // Republic Day
    '2026-03-04', // Holi
    '2026-04-03', // Good Friday
    '2026-05-01', // May Day / Maharashtra Day
    '2026-08-15', // Independence Day
    '2026-10-02', // Gandhi Jayanti
    '2026-10-20', // Dussehra
    '2026-11-08', // Diwali
    '2026-12-25', // Christmas
    // 2027
    '2027-01-26',
    '2027-03-22',
    '2027-03-26',
    '2027-08-15',
    '2027-10-02',
    '2027-10-29',
    '2027-12-25',
    // 2028
    '2028-01-26',
    '2028-08-15',
    '2028-10-02',
    '2028-12-25',
  ]),
  US: new Set([
    '2026-01-01',
    '2026-01-19',
    '2026-05-25',
    '2026-06-19',
    '2026-07-03',
    '2026-09-07',
    '2026-11-26',
    '2026-12-25',
    '2027-01-01',
    '2027-07-05',
    '2027-11-25',
    '2027-12-24',
    '2028-01-01',
    '2028-07-04',
    '2028-12-25',
  ]),
  UK: new Set([
    '2026-01-01',
    '2026-04-03',
    '2026-04-06',
    '2026-05-04',
    '2026-05-25',
    '2026-08-31',
    '2026-12-25',
    '2026-12-28',
    '2027-01-01',
    '2027-12-27',
    '2027-12-28',
    '2028-01-03',
    '2028-12-25',
    '2028-12-26',
  ]),
  SG: new Set([
    '2026-01-01',
    '2026-02-17',
    '2026-02-18',
    '2026-04-03',
    '2026-05-01',
    '2026-08-09',
    '2026-12-25',
    '2027-01-01',
    '2027-08-09',
    '2027-12-25',
    '2028-01-01',
    '2028-08-09',
    '2028-12-25',
  ]),
};

export const DEFAULT_HOLIDAYS: ReadonlySet<string> = REGIONAL_HOLIDAYS.IN;

export function getHolidaysForTimezone(timezone = 'Asia/Kolkata'): ReadonlySet<string> {
  if (timezone.startsWith('America/')) return REGIONAL_HOLIDAYS.US;
  if (timezone === 'Europe/London') return REGIONAL_HOLIDAYS.UK;
  if (timezone === 'Asia/Singapore') return REGIONAL_HOLIDAYS.SG;
  return REGIONAL_HOLIDAYS.IN;
}

export function formatIsoDateInTimezone(date: Date, timezone = 'Asia/Kolkata'): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(date);
    const y = parts.find((p) => p.type === 'year')?.value ?? String(date.getUTCFullYear());
    const m = parts.find((p) => p.type === 'month')?.value ?? String(date.getUTCMonth() + 1).padStart(2, '0');
    const d = parts.find((p) => p.type === 'day')?.value ?? String(date.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

/**
 * Strictly parses an ISO YYYY-MM-DD date string.
 * Rejects normalized invalid dates like 2026-02-29, 2026-02-31, 2026-04-31, or 2026-13-01.
 */
export function parseIsoDate(isoDate: string): Date | null {
  if (typeof isoDate !== 'string') return null;
  const trimmed = isoDate.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:$|T)/.exec(trimmed);
  if (!match) return null;

  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (y < 1970 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;

  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  if (Number.isNaN(dt.getTime())) return null;

  // Verify exact calendar date round-trip (prevents JS Date silent rollover)
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== m - 1 ||
    dt.getUTCDate() !== d
  ) {
    return null;
  }
  return dt;
}

export function addCalendarDays(baseIso: string, days: number): string {
  const dt = parseIsoDate(baseIso);
  if (!dt) {
    throw new Error(`Invalid ISO base date: "${baseIso}"`);
  }
  dt.setUTCDate(dt.getUTCDate() + Math.trunc(days));
  return dt.toISOString().slice(0, 10);
}

export function addBusinessDays(
  baseIso: string,
  businessDays: number,
  holidays: ReadonlySet<string> = DEFAULT_HOLIDAYS,
): string {
  const dt = parseIsoDate(baseIso);
  if (!dt) {
    throw new Error(`Invalid ISO base date: "${baseIso}"`);
  }
  let remaining = Math.max(0, Math.round(businessDays));
  while (remaining > 0) {
    dt.setUTCDate(dt.getUTCDate() + 1);
    const dayOfWeek = dt.getUTCDay(); // 0 = Sun, 6 = Sat
    const iso = dt.toISOString().slice(0, 10);
    if (dayOfWeek !== 0 && dayOfWeek !== 6 && !holidays.has(iso)) {
      remaining -= 1;
    }
  }
  return dt.toISOString().slice(0, 10);
}

/**
 * Adds calendar months with strict end-of-month clamping (no silent rollover).
 * Examples:
 * - 2026-01-31 + 1 month -> 2026-02-28 (non-leap year)
 * - 2028-01-31 + 1 month -> 2028-02-29 (leap year)
 * - 2026-03-31 + 1 month -> 2026-04-30
 */
export function addMonths(baseIso: string, months: number): string {
  const dt = parseIsoDate(baseIso);
  if (!dt) {
    throw new Error(`Invalid ISO base date: "${baseIso}"`);
  }
  const startYear = dt.getUTCFullYear();
  const startMonth = dt.getUTCMonth(); // 0..11
  const startDay = dt.getUTCDate();

  const totalMonths = startYear * 12 + startMonth + Math.trunc(months);
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = ((totalMonths % 12) + 12) % 12;

  // Day 0 of next month gives the exact last day of targetMonth (handles leap years accurately)
  const lastDayOfTargetMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0, 12, 0, 0)).getUTCDate();
  const clampedDay = Math.min(startDay, lastDayOfTargetMonth);

  const result = new Date(Date.UTC(targetYear, targetMonth, clampedDay, 12, 0, 0));
  return result.toISOString().slice(0, 10);
}

export interface DeadlineCalculationResult {
  resolvedDeadline: string | null;
  awaitingTrigger: boolean;
  explanation: string;
}

/**
 * Deterministic temporal reasoning engine:
 * - Never starts a conditional countdown until the triggering event is confirmed.
 * - Handles strict date validation, end-of-month clamping, leap years, year boundaries,
 *   and timezone-mapped regional public holiday calendars.
 */
export function computeDeterministicDeadline(params: {
  explicitDeadline: string | null | undefined;
  commitmentDate: string | null | undefined;
  rule: DeadlineRule | null | undefined;
  timezone?: string;
  holidays?: ReadonlySet<string>;
  referenceDate?: Date;
}): DeadlineCalculationResult {
  const tz = params.timezone || 'Asia/Kolkata';
  const todayIso = formatIsoDateInTimezone(params.referenceDate ?? new Date(), tz);
  const holidays = params.holidays ?? getHolidaysForTimezone(tz);

  if (params.explicitDeadline && parseIsoDate(params.explicitDeadline)) {
    const clean = params.explicitDeadline.slice(0, 10);
    return {
      resolvedDeadline: clean,
      awaitingTrigger: false,
      explanation: `Explicit deadline set to ${clean} (${tz}).`,
    };
  }

  const rule = params.rule;
  if (!rule) {
    return {
      resolvedDeadline: null,
      awaitingTrigger: false,
      explanation: 'No explicit or relative deadline specified.',
    };
  }

  // Conditional countdown gate: do NOT start countdown if trigger is specified and unconfirmed
  const hasTrigger = Boolean(rule.trigger && rule.trigger.trim().length > 0);
  if ((rule.type === 'conditional' || hasTrigger) && !rule.triggerConfirmed) {
    return {
      resolvedDeadline: null,
      awaitingTrigger: true,
      explanation: `Countdown paused until triggering event is confirmed: "${rule.trigger ?? 'prerequisite event'}".`,
    };
  }

  const baseDate =
    (rule.triggerDate && parseIsoDate(rule.triggerDate) ? rule.triggerDate.slice(0, 10) : null) ??
    (params.commitmentDate && parseIsoDate(params.commitmentDate)
      ? params.commitmentDate.slice(0, 10)
      : todayIso);

  const duration = rule.duration ?? 0;
  if (duration <= 0) {
    return {
      resolvedDeadline: null,
      awaitingTrigger: false,
      explanation: 'Relative deadline rule missing a positive duration.',
    };
  }

  switch (rule.unit) {
    case 'business_days': {
      const target = addBusinessDays(baseDate, duration, holidays);
      return {
        resolvedDeadline: target,
        awaitingTrigger: false,
        explanation: `${duration} business day(s) from ${baseDate} (excluding weekends & ${tz} regional holidays) = ${target}.`,
      };
    }
    case 'weeks': {
      const target = addCalendarDays(baseDate, duration * 7);
      return {
        resolvedDeadline: target,
        awaitingTrigger: false,
        explanation: `${duration} week(s) from ${baseDate} = ${target}.`,
      };
    }
    case 'months': {
      const target = addMonths(baseDate, duration);
      return {
        resolvedDeadline: target,
        awaitingTrigger: false,
        explanation: `${duration} month(s) from ${baseDate} (end-of-month clamped) = ${target}.`,
      };
    }
    case 'calendar_days':
    default: {
      const target = addCalendarDays(baseDate, duration);
      return {
        resolvedDeadline: target,
        awaitingTrigger: false,
        explanation: `${duration} calendar day(s) from ${baseDate} = ${target}.`,
      };
    }
  }
}

export function daysUntilDeadline(
  deadlineIso: string | null,
  timezone = 'Asia/Kolkata',
  referenceDate: Date = new Date(),
): number | null {
  if (!deadlineIso) return null;
  const target = parseIsoDate(deadlineIso);
  const today = parseIsoDate(formatIsoDateInTimezone(referenceDate, timezone));
  if (!target || !today) return null;
  const diffMs = target.getTime() - today.getTime();
  return Math.round(diffMs / (1000 * 60 * 60 * 24));
}
