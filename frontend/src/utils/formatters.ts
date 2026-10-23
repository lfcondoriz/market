/**
 * Formats a number with appropriate decimal places and thousands separators.
 */
export function formatPrice(value: number | undefined | null, decimals: number = 2): string {
  if (value === undefined || value === null || isNaN(value)) return '-';
  if (Math.abs(value) < 0.0001 && value !== 0) {
    return value.toExponential(4);
  }
  if (Math.abs(value) < 1 && value !== 0) {
    return value.toFixed(6);
  }
  return value.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

/**
 * Formats a funding rate value as percentage string with sign (e.g. +0.0100%).
 */
export function formatFundingPct(pct: number | undefined | null, decimals: number = 4): string {
  if (pct === undefined || pct === null || isNaN(pct)) return '-';
  const prefix = pct > 0 ? '+' : '';
  return `${prefix}${pct.toFixed(decimals)}%`;
}

/**
 * Formats APR percentage string with sign (e.g. +10.95% APR).
 */
export function formatAprPct(apr: number | undefined | null, decimals: number = 2): string {
  if (apr === undefined || apr === null || isNaN(apr)) return '-';
  const prefix = apr > 0 ? '+' : '';
  return `${prefix}${apr.toFixed(decimals)}% APR`;
}

/**
 * Formats volume numbers in compact format (K, M, B).
 */
export function formatCompactVolume(vol: number | undefined | null): string {
  if (vol === undefined || vol === null || isNaN(vol)) return '0';
  if (vol >= 1_000_000_000) return `${(vol / 1_000_000_000).toFixed(2)}B`;
  if (vol >= 1_000_000) return `${(vol / 1_000_000).toFixed(2)}M`;
  if (vol >= 1_000) return `${(vol / 1_000).toFixed(2)}K`;
  return vol.toFixed(2);
}

/**
 * Formats USD dollar amounts in compact format ($1.25M, $350K).
 */
export function formatUsdCompact(val: number | undefined | null): string {
  if (val === undefined || val === null || isNaN(val)) return '-';
  if (val >= 1_000_000_000) return `$${(val / 1_000_000_000).toFixed(2)}B`;
  if (val >= 1_000_000) return `$${(val / 1_000_000).toFixed(2)}M`;
  if (val >= 1_000) return `$${(val / 1_000).toFixed(1)}K`;
  return `$${val.toFixed(2)}`;
}

/**
 * Checks if a Unix timestamp in seconds falls on a weekend (Saturday=6 or Sunday=0 in UTC).
 */
export function isWeekendTimestamp(timestampSec: number): boolean {
  const date = new Date(timestampSec * 1000);
  const day = date.getUTCDay();
  return day === 0 || day === 6; // 0 = Sunday, 6 = Saturday
}

/**
 * Gets day name in Spanish for a given timestamp.
 */
export function getWeekdayName(timestampSec: number): string {
  const date = new Date(timestampSec * 1000);
  const days = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
  return days[date.getUTCDay()];
}

/**
 * Formats a Unix timestamp into a readable date-time string (e.g. "21 Ago 2026, 16:00 UTC").
 */
export function formatDateTimeUTC(timestampSec: number): string {
  return formatDateTime(timestampSec, 'UTC');
}

/**
 * Formats a Unix timestamp into a readable date-time string in UTC or Argentina Time (UTC-3).
 * Example UTC: "21 Ago 2026, 16:00 UTC"
 * Example ARG: "21 Ago 2026, 13:00 ART (UTC-3)"
 */
export function formatDateTime(timestampSec: number, timeZone: 'UTC' | 'ARG' = 'UTC'): string {
  const months = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
  const offsetMs = timeZone === 'ARG' ? -3 * 3600 * 1000 : 0;
  const date = new Date(timestampSec * 1000 + offsetMs);
  const day = date.getUTCDate().toString().padStart(2, '0');
  const month = months[date.getUTCMonth()];
  const year = date.getUTCFullYear();
  const hours = date.getUTCHours().toString().padStart(2, '0');
  const minutes = date.getUTCMinutes().toString().padStart(2, '0');
  const tzSuffix = timeZone === 'ARG' ? 'ART (UTC-3)' : 'UTC';
  return `${day} ${month} ${year}, ${hours}:${minutes} ${tzSuffix}`;
}

/**
 * Formats just the time (HH:mm) in UTC or Argentina Time.
 */
export function formatTimeOnly(timestampSec: number, timeZone: 'UTC' | 'ARG' = 'UTC'): string {
  const offsetMs = timeZone === 'ARG' ? -3 * 3600 * 1000 : 0;
  const date = new Date(timestampSec * 1000 + offsetMs);
  const hours = date.getUTCHours().toString().padStart(2, '0');
  const minutes = date.getUTCMinutes().toString().padStart(2, '0');
  return `${hours}:${minutes}`;
}
