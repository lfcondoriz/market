import React from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import type { CrossArbitrageItem, ExecutionMode } from '../../types';
import { ArbitrageRowBreakdown } from './ArbitrageRowBreakdown';

interface ArbitrageTableRowProps {
  item: CrossArbitrageItem;
  showDetailedSpreads: boolean;
  isExpanded: boolean;
  onToggleExpand: () => void;
  capital: number;
  leverage: number;
  mode: ExecutionMode;
  totalColSpan: number;
}

export const ArbitrageTableRow: React.FC<ArbitrageTableRowProps> = ({
  item,
  showDetailedSpreads,
  isExpanded,
  onToggleExpand,
  capital,
  leverage,
  mode,
  totalColSpan,
}) => {
  const is24hProf = item.is_profitable_24h;

  return (
    <React.Fragment>
      <tr className={`arbitrage-tr ${is24hProf ? 'row-profitable' : ''}`}>
        {/* 1. Activo */}
        <td className="text-left">
          <div className="asset-cell">
            <div className="asset-title-row">
              <span className="asset-sym">{item.canonical_symbol}</span>
              <span className={`tag-cat ${item.category}`}>{item.category.toUpperCase()}</span>
              {item.has_upcoming_dividend && (
                <span
                  className="tag-div"
                  title={`Fecha Ex-Div: ${item.ex_dividend_date} (${item.dividend_amount ? `$${item.dividend_amount}` : ''})`}
                >
                  DIV {item.ex_dividend_date?.slice(5)}
                </span>
              )}
            </div>
            <span className="asset-name">{item.asset_name}</span>
          </div>
        </td>

        {/* 2. Estrategia (Piernas) */}
        <td className="text-left">
          <div className="legs-cell">
            <div className="leg-row">
              <span className="badge-leg long">LONG</span>
              <span className={`badge-ex ${item.long_leg.exchange}`}>
                {item.long_leg.exchange.toUpperCase()}
              </span>
              <span className="leg-symbol">{item.long_leg.symbol}</span>
            </div>
            <div className="leg-row">
              <span className="badge-leg short">SHORT</span>
              <span className={`badge-ex ${item.short_leg.exchange}`}>
                {item.short_leg.exchange.toUpperCase()}
              </span>
              <span className="leg-symbol">{item.short_leg.symbol}</span>
            </div>
          </div>
        </td>

        {/* 3. Funding Spread */}
        <td className="text-right">
          <div className="rate-cell">
            <span className={`rate-val ${item.funding_spread_apr_pct >= 0 ? 'pos' : 'neg'}`}>
              {item.funding_spread_apr_pct >= 0 ? '+' : ''}
              {item.funding_spread_apr_pct.toFixed(2)}% APR
            </span>
            <span className="rate-sub">
              8h: {item.funding_spread_8h_pct >= 0 ? '+' : ''}
              {item.funding_spread_8h_pct.toFixed(4)}%
            </span>
            <span className="rate-dual-detail">
              L: {item.long_leg.funding_rate_pct.toFixed(4)}% | S:{' '}
              {item.short_leg.funding_rate_pct.toFixed(4)}%
            </span>
          </div>
        </td>

        {/* 4. Precios & Basis */}
        <td className="text-right">
          <div className="price-basis-cell">
            <span className={`basis-val ${item.basis_in_pct >= 0 ? 'pos' : 'neg'}`}>
              Basis: {item.basis_in_pct >= 0 ? '+' : ''}
              {item.basis_in_pct.toFixed(3)}%
            </span>
            <span className="price-sub">
              L: ${item.long_leg.price_in.toLocaleString('en-US', { minimumFractionDigits: 2 })}
            </span>
            <span className="price-sub">
              S: ${item.short_leg.price_in.toLocaleString('en-US', { minimumFractionDigits: 2 })}
            </span>
          </div>
        </td>

        {/* Optional In/Out Prices */}
        {showDetailedSpreads && (
          <>
            <td className="text-right">
              ${item.long_leg.price_in.toFixed(3)}
            </td>
            <td className="text-right">
              ${item.short_leg.price_in.toFixed(3)}
            </td>
          </>
        )}

        {/* 5. Comisiones Round-Trip */}
        <td className="text-right">
          <div className="fee-cell">
            <span className="fee-val">-${item.fee_total_usd.toFixed(2)} / u</span>
            <span className="fee-sub">
              Tot: -${(item.units * item.fee_total_usd).toFixed(2)} ({item.fee_total_pct.toFixed(3)}%)
            </span>
          </div>
        </td>

        {/* 6. Ganancia Neta 24h (Columna Estrella) */}
        <td className="text-right">
          <div className="net-star-cell">
            <span className={`net-badge-large ${item.total_net_24h_usd >= 0 ? 'win' : 'loss'}`}>
              {item.total_net_24h_usd >= 0 ? '+' : ''}${item.total_net_24h_usd.toFixed(2)} USD
            </span>
            <span className={`net-sub-roi ${item.net_24h_pct >= 0 ? 'win' : 'loss'}`}>
              ROI: {item.net_24h_pct >= 0 ? '+' : ''}{item.net_24h_pct.toFixed(3)}%
            </span>
          </div>
        </td>

        {/* 7. Breakeven */}
        <td className="text-center">
          <span
            className={`be-badge ${
              item.breakeven_hours <= 8
                ? 'fast'
                : item.breakeven_hours <= 24
                ? 'medium'
                : 'slow'
            }`}
          >
            {item.breakeven_hours === 0
              ? 'Inmediato'
              : item.breakeven_hours >= 999
              ? '> 99h'
              : `${item.breakeven_hours}h`}
          </span>
        </td>

        {/* 8. Riesgo Liq. Short */}
        <td className="text-center">
          <div className="risk-cell">
            <span className="liq-val">
              {item.short_leg.liq_price ? `$${item.short_leg.liq_price.toLocaleString('en-US', { minimumFractionDigits: 2 })}` : 'N/A'}
            </span>
            <span className="safety-buffer">+{item.safety_buffer_pct.toFixed(1)}% buffer</span>
          </div>
        </td>

        {/* 9. Acciones / Detalle */}
        <td className="text-center">
          <button
            className="btn-inspect"
            onClick={onToggleExpand}
            title="Ver desglose y órdenes de ejecución"
          >
            {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            <span>Detalle</span>
          </button>
        </td>
      </tr>

      {/* Expanded Row Breakdown */}
      {isExpanded && (
        <ArbitrageRowBreakdown
          item={item}
          capital={capital}
          leverage={leverage}
          mode={mode}
          totalColSpan={totalColSpan}
        />
      )}
    </React.Fragment>
  );
};
