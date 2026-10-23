export const CHART_COLORS = {
  bgPanel: '#131722',
  bgSurface: '#1e222d',
  borderSubtle: '#2a2e39',
  borderStrong: '#363a45',
  textPrimary: '#d1d4dc',
  textSecondary: '#787b86',
  textMuted: '#50535e',
  textBright: '#f0f3fa',

  bullGreen: '#089981',
  bullGreenLight: '#26a69a',
  bearRed: '#f23645',
  bearRedLight: '#ef5350',

  accentBlue: '#2962ff',
  accentCyan: '#00bcd4',
  accentPurple: '#ab47bc',
  accentAmber: '#ff9800',
  accentYellow: '#ffd600',

  // Weekend color accents for funding rates
  weekdayPoint: '#2962ff',
  weekendPoint: '#ff9800', // Amber highlight for Saturday/Sunday
};

// Line colors for multi-asset overlay charts
export const OVERLAY_LINE_COLORS = [
  '#F59E0B', // Bybit Amber/Orange
  '#38BDF8', // BingX Sky Blue
  '#10B981', // Emerald Green
  '#A855F7', // Vivid Purple
  '#EC4899', // Pink / Fuchsia
  '#FACC15', // Vibrant Yellow
  '#84CC16', // Lime Green
  '#EF4444', // Coral Red
  '#14B8A6', // Teal / Mint
  '#818CF8', // Indigo
];

// Semantic Brand Exchange Colors
export const EXCHANGE_COLORS = {
  bybit: '#F59E0B', // Bybit Amber
  bingx: '#38BDF8', // BingX Sky Blue
  binance: '#F0B90B', // Binance Gold / Yellow
};

// High-contrast distinct palette for secondary / multi-curve overlays
export const DISTINCT_CURVE_COLORS = [
  '#10B981', // Emerald Green
  '#A855F7', // Vivid Purple
  '#EC4899', // Pink / Fuchsia
  '#FACC15', // Vibrant Yellow
  '#84CC16', // Lime Green
  '#EF4444', // Coral Red
  '#14B8A6', // Teal / Mint
  '#818CF8', // Indigo
  '#FB923C', // Tangerine
  '#2DD4BF', // Turquoise
];

/**
 * Asigna colores semánticos a las curvas de comparación:
 * - 1er activo de Bybit -> Naranja/Ámbar Bybit (#F59E0B)
 * - 1er activo de BingX -> Azul Cielo BingX (#38BDF8)
 * - Curvas adicionales -> Paleta distintiva de alto contraste
 */
export function assignCompareColors<T extends { symbol: string; exchange?: string; color?: string }>(
  items: T[]
): (T & { color: string })[] {
  let hasBybitPrimary = false;
  let hasBingxPrimary = false;
  let distinctIndex = 0;

  return items.map((item) => {
    const exch = (item.exchange || (item.symbol.includes('-') ? 'bingx' : 'bybit')).toLowerCase();
    let assignedColor: string;

    if (exch === 'bybit' && !hasBybitPrimary) {
      assignedColor = EXCHANGE_COLORS.bybit;
      hasBybitPrimary = true;
    } else if (exch === 'bingx' && !hasBingxPrimary) {
      assignedColor = EXCHANGE_COLORS.bingx;
      hasBingxPrimary = true;
    } else {
      assignedColor = DISTINCT_CURVE_COLORS[distinctIndex % DISTINCT_CURVE_COLORS.length];
      distinctIndex++;
    }

    return {
      ...item,
      color: assignedColor,
    };
  });
}

