import type {DeadlineRule} from '../../src/types/pact.ts';

// Default configurable Indian public holidays (YYYY-MM-DD) for deterministic business-day math
export const DEFAULT_HOLIDAYS: ReadonlySet<string> = new Set([
  '2026-01-26', // Republic Day
  '2026-03-04', // Holi
  '2026-04-03', // Good Friday
  '2026-08-15', // Independence Day
  '2026-10-02', // Gandhi Jayanti
  '2026-11-08', // Diwali
  '2026-12-25', // Christmas
  '2027-01-26',
  '2027-08-15',
  '2027-10-02',
  '2027-12-25',
]);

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

export function parseIsoDate(isoDate: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}/.test(isoDate)) return null;
  const [y, m, d] = isoDate.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return null;
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  if (Number.isNaN(dt.getTime())) return null;
  return dt;
}

export function addCalendarDays(baseIso: string, days: number): string {
  const dt = parseIsoDate(baseIso) ?? new Date();
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

export function addBusinessDays(
  baseIso: string,
  businessDays: number,
  holidays: ReadonlySet<string> = DEFAULT_HOLIDAYS,
): string {
  const dt = parseIsoDate(baseIso) ?? new Date();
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

export function addMonths(baseIso: string, months: number): string {
  const dt = parseIsoDate(baseIso) ?? new Date();
  dt.setUTCMonth(dt.getUTCMonth() + months);
  return dt.toISOString().slice(0, 10);
}

export interface DeadlineCalculationResult {
  resolvedDeadline: string | null;
  awaitingTrigger: boolean;
  explanation: string;
}

/**
 * Deterministic temporal reasoning engine:
 * - Never starts a conditional countdown until the triggering event is confirmed.
 * - Handles business days (excluding weekends & configured holidays), calendar days, weeks, months.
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
  const holidays = params.holidays ?? DEFAULT_HOLIDAYS;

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
        explanation: `${duration} business day(s) from ${baseDate} (excluding weekends & holidays) = ${target}.`,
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
        explanation: `${duration} month(s) from ${baseDate} = ${target}.`,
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
