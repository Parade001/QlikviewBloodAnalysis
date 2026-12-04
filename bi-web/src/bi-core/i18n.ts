import type { BiTabId, PersonaOption } from './types';

export type BiLocale = 'zh' | 'en';

export const LOCALE_STORAGE_KEY = 'smi_bi_locale';

export const BEIJING_TIMEZONE = 'Asia/Shanghai' as const;
export const CHICAGO_TIMEZONE = 'America/Chicago' as const;

export type LocaleTimeZone = typeof BEIJING_TIMEZONE | typeof CHICAGO_TIMEZONE;

export interface LocaleTimeZoneMeta {
  timeZone: LocaleTimeZone;
  /** Short abbreviation e.g. 'UTC+8' for zh, 'CST' or 'CDT' for en */
  shortCode: string;
  /** Human-readable label e.g. '北京时间 (UTC+8)' or 'Chicago Time (CST)' */
  label: string;
  /** Compact city / zone tag e.g. '北京时间' or 'Chicago' */
  cityLabel: string;
}

export function getLocaleTimeZone(locale: BiLocale): LocaleTimeZone {
  return locale === 'en' ? CHICAGO_TIMEZONE : BEIJING_TIMEZONE;
}

/**
 * Resolve IANA timezone display metadata for the active locale at a given instant.
 * - `zh`: Asia/Shanghai (Beijing Time, UTC+8)
 * - `en`: America/Chicago (Chicago Time, CST / CDT depending on DST)
 */
export function getLocaleTimeZoneMeta(
  locale: BiLocale,
  refDate: Date = new Date(),
): LocaleTimeZoneMeta {
  if (locale === 'zh') {
    return {
      timeZone: BEIJING_TIMEZONE,
      shortCode: 'UTC+8',
      label: '北京时间 (UTC+8)',
      cityLabel: '北京时间',
    };
  }

  let shortCode = 'CST';
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: CHICAGO_TIMEZONE,
      timeZoneName: 'short',
    }).formatToParts(refDate);
    const tzPart = parts.find((p) => p.type === 'timeZoneName')?.value;
    if (tzPart) {
      shortCode = tzPart;
    }
  } catch {
    shortCode = 'CST';
  }

  return {
    timeZone: CHICAGO_TIMEZONE,
    shortCode,
    label: `Chicago Time (${shortCode})`,
    cityLabel: `Chicago (${shortCode})`,
  };
}

/**
 * Safely parse ISO-8601 strings, SQL timestamps (`YYYY-MM-DD HH:mm:ss` / `... UTC`),
 * or Date objects into a Date instance.
 */
export function parseTimestampToDate(input: string | Date | null | undefined): Date | null {
  if (input === null || input === undefined) return null;
  if (input instanceof Date) {
    return Number.isNaN(input.getTime()) ? null : input;
  }

  const raw = String(input).trim();
  if (!raw) return null;

  // 1) SQL / ETL timestamp with optional fractional seconds and optional trailing UTC/GMT:
  //    e.g. "2026-12-02 02:14:08 UTC" or "2026-12-02 02:14:08" or "2026-12-02 02:14:08.123"
  const sqlUtcMatch = raw.match(
    /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?)(?:\s*(?:UTC|GMT))?$/i,
  );
  if (sqlUtcMatch) {
    const isoUtc = `${sqlUtcMatch[1]}T${sqlUtcMatch[2]}Z`;
    const parsed = new Date(isoUtc);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }

  // 2) Date-only YYYY-MM-DD -> treat as 00:00:00Z
  const dateOnlyMatch = raw.match(/^(\d{4}-\d{2}-\d{2})$/);
  if (dateOnlyMatch) {
    const parsed = new Date(`${dateOnlyMatch[1]}T00:00:00Z`);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }

  // 3) Standard ISO string (with Z or ±HH:MM offset) or RFC2822
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function extractDateTimeParts(
  date: Date,
  timeZone: LocaleTimeZone,
): {
  year: string;
  month: string;
  day: string;
  hour: string;
  minute: string;
  second: string;
} {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  const parts = formatter.formatToParts(date);
  const pick = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? '00';

  return {
    year: pick('year'),
    month: pick('month'),
    day: pick('day'),
    hour: pick('hour') === '24' ? '00' : pick('hour'),
    minute: pick('minute'),
    second: pick('second'),
  };
}

export interface FormatDateTimeOptions {
  includeZone?: boolean;
  includeSeconds?: boolean;
  fallback?: string;
}

/**
 * Format any UTC/ISO/SQL timestamp into Beijing Time (`zh`) or Chicago Time (`en`).
 */
export function formatDateTimeForLocale(
  input: string | Date | null | undefined,
  locale: BiLocale,
  options: FormatDateTimeOptions = {},
): string {
  const { includeZone = true, includeSeconds = true, fallback } = options;
  const parsed = parseTimestampToDate(input);
  if (!parsed) {
    if (fallback !== undefined) return fallback;
    return locale === 'en' ? 'N/A' : '暂无';
  }

  const meta = getLocaleTimeZoneMeta(locale, parsed);
  const p = extractDateTimeParts(parsed, meta.timeZone);
  const timePart = includeSeconds ? `${p.hour}:${p.minute}:${p.second}` : `${p.hour}:${p.minute}`;
  const base = `${p.year}-${p.month}-${p.day} ${timePart}`;

  if (!includeZone) return base;
  return locale === 'en'
    ? `${base} ${meta.shortCode} (Chicago)`
    : `${base} 北京时间 (UTC+8)`;
}

/**
 * Format a live clock snapshot for the How To header module.
 */
export function formatLiveClockForLocale(
  now: Date,
  locale: BiLocale,
): {
  dateTimeText: string;
  timeZoneLabel: string;
  timeZoneId: LocaleTimeZone;
} {
  const meta = getLocaleTimeZoneMeta(locale, now);
  const p = extractDateTimeParts(now, meta.timeZone);
  return {
    dateTimeText: `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}`,
    timeZoneLabel: meta.label,
    timeZoneId: meta.timeZone,
  };
}

/**
 * Format the overnight HANA snapshot schedule in Beijing Time (`zh`) or Chicago Time (`en`).
 * If `nextScheduledAt` is available, derives the exact HH:mm in the target timezone;
 * otherwise parses `HH:mm` and window years from `rawScheduleLabel` (assumed Asia/Shanghai 03:00 default)
 * and converts it accurately to Chicago Time when `locale === 'en'`.
 */
export function formatScheduleLabelForLocale(
  locale: BiLocale,
  nextScheduledAt?: string | null,
  rawScheduleLabel?: string | null,
  refDate: Date = new Date(),
  windowYearsCount = 3,
): string {
  const yearsMatch = rawScheduleLabel?.match(/近\s*(\d+)\s*年/);
  const years = yearsMatch ? Number(yearsMatch[1]) : windowYearsCount;

  const nextDate = parseTimestampToDate(nextScheduledAt);
  if (nextDate) {
    const meta = getLocaleTimeZoneMeta(locale, nextDate);
    const p = extractDateTimeParts(nextDate, meta.timeZone);
    return locale === 'en'
      ? `Daily ${p.hour}:${p.minute} ${meta.shortCode} (Chicago) off-peak single pull (Last ${years} yrs)`
      : `每日 ${p.hour}:${p.minute} 北京时间 (UTC+8) 低峰单次拉取（近 ${years} 年）`;
  }

  // Fallback when scheduler is idle (e.g. mirror mode): parse HH:mm from raw label (default 03:00 Asia/Shanghai)
  const timeMatch = rawScheduleLabel?.match(/(\d{2}):(\d{2})/);
  const bjtHour = timeMatch ? Number(timeMatch[1]) : 3;
  const bjtMin = timeMatch ? Number(timeMatch[2]) : 0;

  if (locale === 'zh') {
    const hh = String(bjtHour).padStart(2, '0');
    const mm = String(bjtMin).padStart(2, '0');
    return `每日 ${hh}:${mm} 北京时间 (UTC+8) 低峰单次拉取（近 ${years} 年）`;
  }

  // Convert HH:mm Asia/Shanghai on refDate into America/Chicago
  const refBjt = extractDateTimeParts(refDate, BEIJING_TIMEZONE);
  const hh = String(bjtHour).padStart(2, '0');
  const mm = String(bjtMin).padStart(2, '0');
  const bjtInstant = new Date(`${refBjt.year}-${refBjt.month}-${refBjt.day}T${hh}:${mm}:00+08:00`);
  const chicagoMeta = getLocaleTimeZoneMeta('en', bjtInstant);
  const chicagoParts = extractDateTimeParts(bjtInstant, CHICAGO_TIMEZONE);

  return `Daily ${chicagoParts.hour}:${chicagoParts.minute} ${chicagoMeta.shortCode} (Chicago) off-peak single pull (Last ${years} yrs)`;
}

/**
 * Translate backend persona role titles cleanly between Chinese and English.
 */
export function getLocalizedRoleTitle(
  persona: Pick<PersonaOption, 'username' | 'roleTitle'>,
  locale: BiLocale,
): string {
  if (locale === 'zh') return persona.roleTitle;
  const byUsername: Record<string, string> = {
    'exec.finance': 'Executive / VP Finance',
    'rsm.east': 'Regional Sales Manager (RSM)',
    'rep.367': 'Field Sales Rep (Rep #367)',
    'rep.baker': 'Field Sales Rep',
  };
  if (byUsername[persona.username]) {
    return byUsername[persona.username];
  }
  if (persona.roleTitle.includes('高管') || persona.roleTitle.includes('财务')) {
    return 'Executive / VP Finance';
  }
  if (persona.roleTitle.includes('区域销售总监') || persona.roleTitle.includes('RSM')) {
    return 'Regional Sales Manager (RSM)';
  }
  if (persona.roleTitle.includes('业务员')) {
    return persona.roleTitle.replace('一线业务员', 'Field Sales Rep');
  }
  return persona.roleTitle;
}

/**
 * Translate backend HANA diagnostic status messages for English mode.
 */
export function translateHanaMessage(message: string, locale: BiLocale): string {
  if (locale === 'zh') return message;

  if (message.includes('HANA_HOST') || message.includes('留空') || message.includes('镜像')) {
    if (message.includes('回退') || message.includes('驱动')) {
      return 'HANA driver fell back to local mirror mode. Check @sap/hana-client and .env settings.';
    }
    return 'SAP HANA connection is empty in bi-gateway-fastify/.env. Running in built-in mirror preview mode.';
  }
  if (message.includes('真握手') && message.includes('通过')) {
    return 'SAP HANA live connection verified via SELECT 1 FROM DUMMY.';
  }
  if (message.includes('未就绪')) {
    return 'SAP HANA pool is not ready (mirror mode active); snapshot pull skipped.';
  }
  if (message.includes('熔断')) {
    return 'HANA circuit breaker is open; serving queries from local snapshot fallback.';
  }
  return message;
}

/**
 * Localized labels for BI main sheet tabs.
 */
export function getSheetTabLabel(tabId: BiTabId, locale: BiLocale): string {
  const labels: Record<BiTabId, { zh: string; en: string }> = {
    'how-to': { zh: 'How To 使用说明', en: 'How To' },
    selections: { zh: 'Selections 筛选总览', en: 'Selections' },
    sales: { zh: 'Sales 销售分析', en: 'Sales' },
    'fiscal-sales': { zh: 'Fiscal Sales 财年销售', en: 'Fiscal Sales' },
    'open-orders': { zh: 'Open Orders 在手订单', en: 'Open Orders' },
    'invoice-search': { zh: 'Invoice Search 发票查询', en: 'Invoice Search' },
    'my-reports': { zh: 'My Reports 自定义报表', en: 'My Reports' },
    'master-data': { zh: 'Master Data 主数据', en: 'Master Data (Admin)' },
  };
  return labels[tabId]?.[locale] ?? tabId;
}

/**
 * Safely read persisted locale from localStorage (defaults to 'zh').
 */
export function readStoredLocale(): BiLocale {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return 'zh';
    const raw = window.localStorage.getItem(LOCALE_STORAGE_KEY);
    return raw === 'en' ? 'en' : 'zh';
  } catch {
    return 'zh';
  }
}

export function persistStoredLocale(locale: BiLocale): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(LOCALE_STORAGE_KEY, locale);
    }
  } catch {
    // Ignore storage write errors in restricted iframes
  }
}
