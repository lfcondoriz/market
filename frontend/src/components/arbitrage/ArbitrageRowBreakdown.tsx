import React from 'react';
import { Info, AlertTriangle, ShieldAlert } from 'lucide-react';
import type { CrossArbitrageItem, ExecutionMode } from '../../types';

interface ArbitrageRowBreakdownProps {
  item: CrossArbitrageItem;
  capital: number;
  leverage: number;
  mode: ExecutionMode;
  totalColSpan: number;
}

export const ArbitrageRowBreakdown: React.FC<ArbitrageRowBreakdownProps> = ({
  item,
  capital,
  leverage,
  mode,
  totalColSpan,
}) => {
  return (
    <tr className="arbitrage-expanded-tr">
      <td colSpan={totalColSpan}>
        <div className="breakdown-card">
          <div className="breakdown-title">
            <div className="flex items-center gap-2">
              <Info size={16} color="#58a6ff" />
              <span>
                Guía de Ejecución Paso a Paso: {item.canonical_symbol} ({item.direction_label})
              </span>
            </div>
            <span className="text-xs text-slate-400">
              Capital: ${capital.toLocaleString()} USD | Apalancamiento: {leverage}x | Modo: {mode.toUpperCase()}
            </span>
          </div>

          <div className="breakdown-grid">
            {/* Leg 1: Long */}
            <div className="step-card">
              <div className="step-header long">
                <span>ORDEN 1: LONG (COMPRAR)</span>
                <span>{item.long_leg.exchange.toUpperCase()}</span>
              </div>
              <div className="step-body">
                <div>Contrato: <strong>{item.long_leg.symbol}</strong></div>
                <div>Tipo de Orden: <strong>{mode === 'market' ? 'MARKET (Taker)' : 'LIMIT (Maker)'}</strong></div>
                <div>Precio: <strong>${item.long_leg.price_in.toFixed(4)}</strong></div>
                <div>Margen Requerido: <strong>${item.long_leg.margin_usd.toFixed(2)} USD</strong></div>
                <div>Tamaño Nocional: <strong>${item.long_leg.notional_usd.toFixed(2)} USD ({item.units} uds)</strong></div>
                <div>Tasa Funding: <strong>{item.long_leg.funding_rate_pct.toFixed(4)}%</strong> cada {item.long_leg.funding_interval_hours}h</div>
                <div>Próximo Cobro: <strong>{item.long_leg.funding_countdown}</strong></div>
              </div>
            </div>

            {/* Leg 2: Short */}
            <div className="step-card">
              <div className="step-header short">
                <span>ORDEN 2: SHORT (VENDER)</span>
                <span>{item.short_leg.exchange.toUpperCase()}</span>
              </div>
              <div className="step-body">
                <div>Contrato: <strong>{item.short_leg.symbol}</strong></div>
                <div>Tipo de Orden: <strong>{mode === 'market' ? 'MARKET (Taker)' : 'LIMIT (Maker)'}</strong></div>
                <div>Precio: <strong>${item.short_leg.price_in.toFixed(4)}</strong></div>
                <div>Margen Requerido: <strong>${item.short_leg.margin_usd.toFixed(2)} USD</strong></div>
                <div>Tamaño Nocional: <strong>${item.short_leg.notional_usd.toFixed(2)} USD ({item.units} uds)</strong></div>
                <div>Tasa Funding: <strong>{item.short_leg.funding_rate_pct.toFixed(4)}%</strong> cada {item.short_leg.funding_interval_hours}h</div>
                <div>Próximo Cobro: <strong>{item.short_leg.funding_countdown}</strong></div>
                <div>Precio Liq. Estimado: <strong className="text-rose-400">${item.short_leg.liq_price?.toFixed(2)}</strong></div>
              </div>
            </div>

            {/* Financial Summary */}
            <div className="step-card">
              <div className="step-header neutral">
                <span>RETORNOS Y TIEMPO</span>
                <span>SIMULACIÓN</span>
              </div>
              <div className="step-body">
                <div>Basis Inicial (Entrada): <strong>{item.basis_in_pct >= 0 ? '+' : ''}{item.basis_in_pct.toFixed(3)}% (${item.spread_total_usd.toFixed(2)})</strong></div>
                <div>Comisiones Round-Trip: <strong className="text-rose-400">-${(item.units * item.fee_total_usd).toFixed(2)} USD</strong></div>
                <div>Neto 8 Horas: <strong className={item.total_net_8h_usd >= 0 ? 'text-emerald-400' : 'text-rose-400'}>${item.total_net_8h_usd.toFixed(2)} USD</strong></div>
                <div>Neto 24 Horas (1 Día): <strong className={item.total_net_24h_usd >= 0 ? 'text-emerald-400' : 'text-rose-400'}>${item.total_net_24h_usd.toFixed(2)} USD</strong></div>
                <div>Neto 72 Horas (3 Días): <strong className={item.total_net_72h_usd >= 0 ? 'text-emerald-400' : 'text-rose-400'}>${item.total_net_72h_usd.toFixed(2)} USD</strong></div>
                <div>Tiempo de Breakeven: <strong>{item.breakeven_hours} horas</strong></div>
              </div>
            </div>
          </div>

          {/* Risk Warning Alert */}
          {mode === 'limit' && (
            <div className="risk-alert-box">
              <AlertTriangle size={16} />
              <span>
                <strong>Atención (Riesgo de Descalce / Legging Risk):</strong> En modo Limit, si colocas órdenes pasivas en ambos exchanges, una orden puede ejecutarse y la otra no si el mercado se mueve rápido. Coloca primero la orden en el exchange con menor liquidez o mayor spread, y una vez confirmada la ejecución, lanza la segunda orden.
              </span>
            </div>
          )}

          {leverage > 1 && (
            <div className="risk-alert-box danger">
              <ShieldAlert size={16} />
              <span>
                <strong>Riesgo de Liquidación Asimétrica:</strong> Al usar {leverage}x de apalancamiento, si el activo sube más de un +{item.safety_buffer_pct.toFixed(1)}%, la pierna corta en {item.short_leg.exchange.toUpperCase()} puede ser liquidada aunque la pierna larga esté ganando. Vigila el margen libre en {item.short_leg.exchange.toUpperCase()}.
              </span>
            </div>
          )}
        </div>
      </td>
    </tr>
  );
};
