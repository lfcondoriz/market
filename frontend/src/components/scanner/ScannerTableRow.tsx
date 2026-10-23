import React, { memo } from 'react';
import type { FundingRateSummaryItem } from '../../types';
import type { ColumnDefinition } from '../../constants/screenerColumns';
import { ScannerTableCell } from './ScannerTableCell';

export interface ScannerTableRowProps {
  item: FundingRateSummaryItem;
  index: number;
  gridTemplateStyle: string;
  activeColumnsList: ColumnDefinition[];
  bybitTickerMap: Map<string, any>;
  bingxTickerMap: Map<string, any>;
  isFavorite: boolean;
  onToggleFavorite: (symbol: string) => void;
  onAddToList: (symbol: string) => void;
  onOpenChart: (symbol: string, exchange?: string) => void;
  onAddToCompare: (symbol: string, exchange?: string) => void;
}

export const ScannerTableRow: React.FC<ScannerTableRowProps> = memo(({
  item,
  index,
  gridTemplateStyle,
  activeColumnsList,
  bybitTickerMap,
  bingxTickerMap,
  isFavorite,
  onToggleFavorite,
  onAddToList,
  onOpenChart,
  onAddToCompare,
}) => {
  const ex = (item.exchange || '').toLowerCase();
  const isBingX = ex === 'bingx';
  const isBinance = ex === 'binance';
  const bybitT = ex === 'bybit' ? bybitTickerMap.get(item.symbol) : undefined;
  const bingxT = isBingX
    ? (bingxTickerMap.get(item.symbol) || (item.api_symbol ? bingxTickerMap.get(item.api_symbol) : undefined))
    : undefined;
  const isWsLive = isBingX ? (bingxT?.lastPrice !== undefined) : (bybitT?.fundingRatePct !== undefined);

  // Live Predicted Rate & APR
  const liveRatePct =
    (isBingX || isBinance ? undefined : bybitT?.fundingRatePct) ??
    item.live_funding_rate_pct ??
    item.latest_funding_rate_pct;
  const liveApr =
    (isBingX || isBinance ? undefined : bybitT?.aprEstimate) ??
    item.live_annualized_apr_pct ??
    item.annualized_apr_pct;

  // Settled Rate
  const settledRatePct =
    item.settled_funding_rate_pct ?? item.latest_funding_rate_pct;
  const settledApr =
    item.settled_annualized_apr_pct ?? item.annualized_apr_pct;

  // Live Price
  const livePrice = (isBingX ? bingxT?.lastPrice : bybitT?.lastPrice) ?? item.last_price;
  const isMarketClosed = Boolean(item.is_market_closed && !(isBingX ? bingxT?.lastPrice : bybitT?.lastPrice));

  const isBull = liveRatePct > 0;
  const isNeutral = Math.abs(liveRatePct) < 0.002;

  return (
    <div
      key={`${item.exchange || (isBingX ? 'bingx' : 'bybit')}_${item.symbol}`}
      className="screener-tr screener-row"
      style={{ gridTemplateColumns: gridTemplateStyle }}
      onClick={() => onOpenChart(item.symbol, item.exchange)}
      title={`Clic para abrir gráfico de ${item.symbol}`}
    >
      <span className="screener-td td-rank sticky-rank">{index + 1}</span>

      {activeColumnsList.map((col) => (
        <ScannerTableCell
          key={col.id}
          column={col}
          item={item}
          isBingX={isBingX}
          isWsLive={isWsLive}
          isBull={isBull}
          isNeutral={isNeutral}
          livePrice={livePrice}
          liveRatePct={liveRatePct}
          liveApr={liveApr}
          settledRatePct={settledRatePct}
          settledApr={settledApr}
          isMarketClosed={isMarketClosed}
          isFavorite={isFavorite}
          onToggleFavorite={onToggleFavorite}
          onAddToList={onAddToList}
          onOpenChart={onOpenChart}
          onAddToCompare={onAddToCompare}
        />
      ))}
    </div>
  );
});

ScannerTableRow.displayName = 'ScannerTableRow';
