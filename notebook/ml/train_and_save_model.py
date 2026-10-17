import time
from pathlib import Path
import joblib
import numpy as np
import pandas as pd
from sqlalchemy import create_engine
import lightgbm as lgb

print("⚡ Cargando datos para entrenamiento...")
t0 = time.time()
engine = create_engine('postgresql+psycopg://fernk:qwerty@localhost:5432/market')
query = '''
WITH ranked_symbols AS (
    SELECT symbol, exchange, count(*) as cnt
    FROM funding_rates
    GROUP BY symbol, exchange
    HAVING count(*) >= 250
    ORDER BY cnt DESC
    LIMIT 150
)
SELECT 
    f.symbol,
    f.exchange,
    f.funding_rate * 100.0 as funding_rate_pct,
    f.funding_rate_timestamp
FROM funding_rates f
INNER JOIN ranked_symbols rs ON f.symbol = rs.symbol AND f.exchange = rs.exchange
WHERE f.funding_rate_timestamp >= NOW() - INTERVAL '120 days'
ORDER BY f.exchange, f.symbol, f.funding_rate_timestamp ASC
'''
df = pd.read_sql(query, engine)
print(f"✅ {len(df):,} filas extraídas en {time.time()-t0:.2f}s")

# Vectorized Feature Engineering
processed = []
for (sym, exch), group in df.groupby(['symbol', 'exchange']):
    g = group.copy().sort_values('funding_rate_timestamp').reset_index(drop=True)
    r = g['funding_rate_pct']
    
    # Target 24h (3 cuts)
    g['target_return_24h'] = r.shift(-1) + r.shift(-2) + r.shift(-3)
    
    # Lags
    g['lag_1'] = r.shift(1)
    g['lag_2'] = r.shift(2)
    g['lag_3'] = r.shift(3)
    g['lag_6'] = r.shift(6)
    
    # Rolling stats
    g['rolling_mean_3'] = r.shift(1).rolling(3, min_periods=1).mean()
    g['rolling_mean_9'] = r.shift(1).rolling(9, min_periods=1).mean()
    g['rolling_mean_21'] = r.shift(1).rolling(21, min_periods=1).mean()
    g['rolling_median_21'] = r.shift(1).rolling(21, min_periods=1).median()
    g['rolling_std_21'] = r.shift(1).rolling(21, min_periods=2).std().fillna(0)
    
    g['decay_ratio'] = g['rolling_mean_3'] / (g['rolling_mean_21'].abs() + 1e-4)
    g['pos_ratio_21'] = r.shift(1).rolling(21, min_periods=1).apply(lambda x: (x > 0).mean()) * 100.0
    
    signs = np.sign(r)
    streak = np.zeros(len(r), dtype=int)
    cur_streak, last_s = 0, 0
    for i in range(len(r)):
        s = signs.iloc[i]
        if s == last_s and s != 0:
            cur_streak += 1
        else:
            cur_streak = 1 if s != 0 else 0
            last_s = s
        streak[i] = cur_streak
    g['streak_length'] = streak
    g['rate_sign'] = np.sign(r)
    processed.append(g)

dataset = pd.concat(processed, ignore_index=True).dropna(subset=['target_return_24h', 'lag_6', 'rolling_mean_21'])

FEATURE_COLS = [
    'funding_rate_pct', 'lag_1', 'lag_2', 'lag_3', 'lag_6',
    'rolling_mean_3', 'rolling_mean_9', 'rolling_mean_21', 'rolling_median_21',
    'rolling_std_21', 'decay_ratio', 'pos_ratio_21', 'streak_length', 'rate_sign'
]

X = dataset[FEATURE_COLS]
y = dataset['target_return_24h']

print("🚀 Entrenando modelo LightGBM...")
t_train = time.time()
model = lgb.LGBMRegressor(
    objective='huber',
    n_estimators=250,
    learning_rate=0.03,
    max_depth=5,
    num_leaves=31,
    subsample=0.8,
    colsample_bytree=0.8,
    random_state=42,
    verbose=-1
)
model.fit(X, y)
print(f"✅ Modelo entrenado en {time.time()-t_train:.2f}s")

# Guardar en disco
model_path = Path("notebook/models/lgb_funding_model.joblib")
joblib.dump({"model": model, "feature_cols": FEATURE_COLS}, model_path)
print(f"💾 Modelo guardado exitosamente en: {model_path}")
