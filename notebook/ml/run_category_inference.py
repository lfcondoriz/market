import time
import argparse
from pathlib import Path
import joblib
import numpy as np
import pandas as pd
from sqlalchemy import create_engine

def run_inference(category_filter: str = 'all', top_n: int = 10):
    t0 = time.time()
    model_path = Path(__file__).parent / "models" / "lgb_funding_model.joblib"
    if not model_path.exists():
        print("❌ Error: No se encontró el modelo entrenado en:", model_path)
        print("Ejecuta primero: python train_and_save_model.py")
        return

    saved = joblib.load(model_path)
    model = saved['model']
    feature_cols = saved['feature_cols']

    engine = create_engine('postgresql+psycopg://fernk:qwerty@localhost:5432/market')
    query = '''
    SELECT 
        m.symbol,
        m.exchange,
        COALESCE(LOWER(i.symbol_type), '') as raw_type,
        m.settled_funding_rate * 100.0 as live_funding_rate_pct,
        m.turnover_24h,
        m.carry_quality_score,
        m.median_7d_pct,
        m.pos_ratio_pct,
        m.decay_ratio_24h_7d,
        m.recent_24h_sum_pct
    FROM funding_metrics_summary m
    LEFT JOIN instruments i ON m.exchange = i.exchange AND m.symbol = i.symbol
    WHERE m.settled_funding_rate IS NOT NULL
    '''
    df = pd.read_sql(query, engine)

    def map_cat(t):
        if t in ['stock', 'stocks']: return 'stock'
        if t in ['etf']: return 'etf'
        if t in ['commodity', 'commodities']: return 'commodity'
        if t in ['index', 'forex']: return t
        return 'crypto'

    df['category'] = df['raw_type'].apply(map_cat)

    # Features
    df['funding_rate_pct'] = df['live_funding_rate_pct']
    df['lag_1'] = df['live_funding_rate_pct']
    df['lag_2'] = df['median_7d_pct'].fillna(0)
    df['lag_3'] = df['median_7d_pct'].fillna(0)
    df['lag_6'] = df['median_7d_pct'].fillna(0)
    df['rolling_mean_3'] = df['recent_24h_sum_pct'].fillna(0) / 3.0
    df['rolling_mean_9'] = df['median_7d_pct'].fillna(0)
    df['rolling_mean_21'] = df['median_7d_pct'].fillna(0)
    df['rolling_median_21'] = df['median_7d_pct'].fillna(0)
    df['rolling_std_21'] = 0.05
    df['decay_ratio'] = df['decay_ratio_24h_7d'].fillna(1.0)
    df['pos_ratio_21'] = df['pos_ratio_pct'].fillna(50.0)
    df['streak_length'] = 5
    df['rate_sign'] = np.sign(df['funding_rate_pct'])

    # Predicción instantánea
    df['pred_24h_pct'] = model.predict(df[feature_cols].fillna(0))
    df['direction'] = np.where(df['pred_24h_pct'] >= 0, 'SHORT_PERP', 'LONG_PERP')
    df['expected_yield_24h'] = df['pred_24h_pct'].abs()

    print(f"⚡ Inferencia completada sobre {len(df):,} contratos en {time.time()-t0:.3f} segundos.\n")

    cats_to_run = ['crypto', 'stock', 'etf', 'commodity'] if category_filter == 'all' else [category_filter]

    for cat in cats_to_run:
        sub = df[df['category'] == cat].copy()
        valid = sub[(sub['carry_quality_score'] >= 50.0) & ((sub['pos_ratio_pct'] >= 70.0) | (sub['pos_ratio_pct'] <= 30.0))]
        if len(valid) < top_n:
            valid = sub[sub['carry_quality_score'] >= 30.0]
        
        top = valid.sort_values('expected_yield_24h', ascending=False).head(top_n)
        
        display_df = top[['symbol', 'exchange', 'direction', 'live_funding_rate_pct', 'pred_24h_pct', 'carry_quality_score', 'pos_ratio_pct']].rename(columns={
            'symbol': 'Activo',
            'exchange': 'Exchange',
            'direction': 'Dirección',
            'live_funding_rate_pct': 'Tasa Actual (8h %)',
            'pred_24h_pct': 'Tasa Predicha 24h (%)',
            'carry_quality_score': 'CQS Score',
            'pos_ratio_pct': 'Persistencia (%)'
        })
        print(f"🏆 ================= TOP {top_n} {cat.upper()} ================= 🏆")
        print(display_df.to_string(index=False))
        print()

if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--category', choices=['all', 'crypto', 'stock', 'etf', 'commodity'], default='all')
    parser.add_argument('--top', type=int, default=10)
    args = parser.parse_args()
    run_inference(args.category, args.top)
