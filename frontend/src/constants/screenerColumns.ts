import type { ScreenerColumnId } from '../types';

export interface ColumnDefinition {
  id: ScreenerColumnId;
  label: string;
  shortLabel?: string;
  tooltip: string;
  group: 'price' | 'funding' | 'liquidity' | 'historical' | 'quality' | 'meta';
  defaultVisible: boolean;
  align: 'left' | 'right' | 'center';
  minWidth: number;
}

export const SCREENER_COLUMN_GROUPS: {
  id: 'price' | 'funding' | 'liquidity' | 'historical' | 'quality' | 'meta';
  label: string;
  iconName: string;
}[] = [
  { id: 'price', label: 'Identificación y Precio', iconName: 'Tag' },
  { id: 'funding', label: 'Fondeo en Vivo y Liquidado', iconName: 'Radio' },
  { id: 'quality', label: 'Calidad, Consistencia y Riesgo', iconName: 'ShieldCheck' },
  { id: 'liquidity', label: 'Volumen y Open Interest', iconName: 'BarChart2' },
  { id: 'historical', label: 'Histórico Real Acumulado (PostgreSQL)', iconName: 'Database' },
];

export const SCREENER_COLUMNS: ColumnDefinition[] = [
  // 1. Identification & Price
  {
    id: 'symbol',
    label: 'SÍMBOLO',
    tooltip: 'Ticker del contrato perpetual y categoría (Crypto, Stock, ETF)',
    group: 'price',
    defaultVisible: true,
    align: 'left',
    minWidth: 145,
  },
  {
    id: 'exchange',
    label: 'EXCHANGE',
    shortLabel: 'EXCH',
    tooltip: 'Exchange del contrato perpetuo (Bybit o BingX)',
    group: 'price',
    defaultVisible: true,
    align: 'center',
    minWidth: 75,
  },
  {
    id: 'last_price',
    label: 'PRECIO',
    shortLabel: 'PRECIO',
    tooltip: 'Precio actual del contrato en tiempo real',
    group: 'price',
    defaultVisible: true,
    align: 'right',
    minWidth: 80,
  },
  {
    id: 'price_24h_pct',
    label: 'CAMBIO 24H',
    shortLabel: '24H %',
    tooltip: 'Variación porcentual del precio en las últimas 24 horas',
    group: 'price',
    defaultVisible: false,
    align: 'right',
    minWidth: 75,
  },

  // 2. Live & Settled Funding
  {
    id: 'live_rate',
    label: 'TASA EN VIVO (WS)',
    shortLabel: 'EN VIVO',
    tooltip: 'Tasa estimada en tiempo real transmitida por Bybit para el próximo cobro (con APR en vivo)',
    group: 'funding',
    defaultVisible: true,
    align: 'right',
    minWidth: 115,
  },
  {
    id: 'settled_rate',
    label: 'ÚLTIMA EJECUTADA',
    shortLabel: 'ÚLT. TASA',
    tooltip: 'Tasa cerrada y liquidada en el último intervalo registrado',
    group: 'funding',
    defaultVisible: true,
    align: 'right',
    minWidth: 110,
  },
  {
    id: 'funding_interval',
    label: 'FRECUENCIA',
    shortLabel: 'FREC',
    tooltip: 'Frecuencia de liquidación y cobro de fondeo (ej. 1h = 24/día, 4h = 6/día, 8h = 3/día)',
    group: 'funding',
    defaultVisible: true,
    align: 'center',
    minWidth: 82,
  },

  // 3. Quality, Consistency & Track Record
  {
    id: 'carry_score',
    label: 'SCORE CALIDAD CARRY (0-100)',
    shortLabel: 'CQS SCORE',
    tooltip: 'Carry Quality Score cuantitativo (0-100): Evalúa consistencia de signo (>80%), estabilidad 7D vs 30D y penaliza desinflamiento o reversiones.',
    group: 'quality',
    defaultVisible: true,
    align: 'right',
    minWidth: 105,
  },
  {
    id: 'funding_trend',
    label: 'TENDENCIA FONDEO',
    shortLabel: 'TENDENCIA',
    tooltip: 'Microestructura 24h vs 7d: 🟢 Acelerando, 🔵 Estable, 🟠 Desinflándose, 🔴 Riesgo Reversión.',
    group: 'quality',
    defaultVisible: true,
    align: 'center',
    minWidth: 125,
  },
  {
    id: 'median_7d',
    label: 'MEDIANA 7D (%)',
    shortLabel: 'MED 7D',
    tooltip: 'Mediana móvil de la tasa de fondeo en los últimos 7 días. Inmune a picos y outliers de un solo intervalo.',
    group: 'quality',
    defaultVisible: false,
    align: 'right',
    minWidth: 95,
  },
  {
    id: 'pos_ratio',
    label: '% COBROS POSITIVOS',
    shortLabel: '% POSITIVOS',
    tooltip: 'Porcentaje de intervalos con funding positivo vs negativo (% Consistencia cuando cotiza)',
    group: 'quality',
    defaultVisible: true,
    align: 'right',
    minWidth: 120,
  },
  {
    id: 'history_days',
    label: 'ANTIGÜEDAD (DÍAS)',
    shortLabel: 'TRACK RECORD',
    tooltip: 'Días de histórico disponible e indicador de madurez (>90D Maduro, <30D Nuevo listado)',
    group: 'quality',
    defaultVisible: true,
    align: 'center',
    minWidth: 100,
  },
  {
    id: 'stability_score',
    label: 'ESTABILIDAD (SHARPE)',
    shortLabel: 'SHARPE',
    tooltip: 'Ratio Sharpe de financiación (Tasa Media / Volatilidad) para medir consistencia sin picos erráticos',
    group: 'quality',
    defaultVisible: false,
    align: 'right',
    minWidth: 80,
  },
  {
    id: 'break_even_days',
    label: 'DÍAS BREAK-EVEN',
    shortLabel: 'RECUP. FEE',
    tooltip: 'Días estimados de cobro de fondeo necesarios para cubrir el 0.10% de comisión de trading',
    group: 'quality',
    defaultVisible: false,
    align: 'right',
    minWidth: 80,
  },
  {
    id: 'breakeven_hours',
    label: 'HORAS BREAK-EVEN',
    shortLabel: 'RECUP. HORAS',
    tooltip: 'Horas exactas necesarias para cubrir el 0.10% de fee de trading según el intervalo real de liquidación.',
    group: 'quality',
    defaultVisible: false,
    align: 'right',
    minWidth: 90,
  },

  // 4. Liquidity & Open Interest
  {
    id: 'turnover_24h',
    label: 'VOLUMEN 24H (USDT)',
    shortLabel: 'VOL. USDT',
    tooltip: 'Dinero total negociado en contratos en las últimas 24 horas',
    group: 'liquidity',
    defaultVisible: true,
    align: 'right',
    minWidth: 95,
  },
  {
    id: 'volume_24h',
    label: 'VOLUMEN 24H (MONEDA)',
    shortLabel: 'VOL. COIN',
    tooltip: 'Cantidad de contratos o unidades negociadas en 24 horas',
    group: 'liquidity',
    defaultVisible: false,
    align: 'right',
    minWidth: 95,
  },
  {
    id: 'open_interest_value',
    label: 'OPEN INTEREST (USDT)',
    shortLabel: 'OI (USDT)',
    tooltip: 'Interés abierto total valorado en USDT (Capital apalancado activo)',
    group: 'liquidity',
    defaultVisible: true,
    align: 'right',
    minWidth: 95,
  },
  {
    id: 'oi_vol_ratio',
    label: 'RATIO OI / VOL',
    shortLabel: 'OI / VOL',
    tooltip: 'Ratio entre Open Interest y Volumen 24h (indica sobre-apalancamiento)',
    group: 'liquidity',
    defaultVisible: false,
    align: 'right',
    minWidth: 75,
  },

  // 5. Real Historical Database Aggregations
  {
    id: 'sum_30d',
    label: 'SUMA REAL 30D (%)',
    shortLabel: 'Σ 30D',
    tooltip: 'Suma real acumulada de todos los cobros de funding en los últimos 30 días (Base de Datos)',
    group: 'historical',
    defaultVisible: true,
    align: 'right',
    minWidth: 85,
  },
  {
    id: 'sum_180d',
    label: 'SUMA REAL 180D (%)',
    shortLabel: 'Σ 180D',
    tooltip: 'Suma real acumulada de cobros en los últimos 180 días / 6 meses (Base de Datos)',
    group: 'historical',
    defaultVisible: false,
    align: 'right',
    minWidth: 85,
  },
  {
    id: 'sum_1y',
    label: 'SUMA REAL 1A (%)',
    shortLabel: 'Σ 1A',
    tooltip: 'Suma real acumulada de funding en el último año / 365 días (Base de Datos)',
    group: 'historical',
    defaultVisible: false,
    align: 'right',
    minWidth: 85,
  },
  {
    id: 'sum_total',
    label: 'SUMA TOTAL HISTÓRICA',
    shortLabel: 'Σ TOTAL',
    tooltip: 'Suma real de todo el histórico almacenado desde el origen del activo',
    group: 'historical',
    defaultVisible: false,
    align: 'right',
    minWidth: 90,
  },
  {
    id: 'avg_30d',
    label: 'PROMEDIO 30D',
    shortLabel: 'AVG 30D',
    tooltip: 'Tasa promedio real por periodo de cobro (8h, 4h o 1h según contrato) en los últimos 30 días, con su APR anualizado dinámico',
    group: 'historical',
    defaultVisible: false,
    align: 'right',
    minWidth: 90,
  },
  {
    id: 'avg_180d',
    label: 'PROMEDIO 180D',
    shortLabel: 'AVG 180D',
    tooltip: 'Tasa promedio real por periodo de cobro en los últimos 180 días (6 meses), con su APR anualizado dinámico',
    group: 'historical',
    defaultVisible: false,
    align: 'right',
    minWidth: 90,
  },
  {
    id: 'avg_1y',
    label: 'PROMEDIO 1A',
    shortLabel: 'AVG 1A',
    tooltip: 'Tasa promedio real por periodo de cobro en el último año (12 meses), con su APR anualizado dinámico',
    group: 'historical',
    defaultVisible: false,
    align: 'right',
    minWidth: 90,
  },
  {
    id: 'avg_total',
    label: 'PROMEDIO TOTAL',
    shortLabel: 'AVG TOTAL',
    tooltip: 'Tasa promedio real por periodo de cobro de todo el histórico disponible, con su APR anualizado dinámico',
    group: 'historical',
    defaultVisible: false,
    align: 'right',
    minWidth: 90,
  },

  // 6. Meta / Sentiment & Actions
  {
    id: 'status',
    label: 'SENTIMIENTO / CONDICIÓN',
    shortLabel: 'ESTADO',
    tooltip: 'Sentimiento del mercado según dirección de pago de financiación',
    group: 'meta',
    defaultVisible: false,
    align: 'left',
    minWidth: 110,
  },
  {
    id: 'actions',
    label: 'ACCIONES',
    shortLabel: 'ACCIONES',
    tooltip: 'Acciones rápidas para abrir Gráfico o Comparador',
    group: 'meta',
    defaultVisible: true,
    align: 'right',
    minWidth: 85,
  },
];

export const DEFAULT_VISIBLE_COLUMNS: ScreenerColumnId[] = SCREENER_COLUMNS.filter(
  (col) => col.defaultVisible
).map((col) => col.id);
