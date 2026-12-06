# AGENTS.md — Constitución de Ingeniería (`market`)

Plataforma de análisis cuantitativo, screener de funding rates, arbitraje delta-neutral, calendario de dividendos y gráficos TradingView Lightweight Charts.

## 1. Stack y Entorno Local
- **Backend:** FastAPI + SQLAlchemy 2 + Pydantic v2 + APScheduler + Python `.venv` (`http://localhost:8001/api/v1`).
- **Base de Datos:** PostgreSQL / TimescaleDB (`localhost:5432`, contenedor `market-database` vía `compose.yaml`).
- **Frontend:** React 19 + TypeScript + Vite 8 + `lightweight-charts` (`http://localhost:5173`).
- **Documentación clave:** `README.md`, `docs/data_pipeline_architecture.md`, `docs/funding_comparator_and_charts.md`, `docs/guia_columnas_y_calculos_matematicos.md`, `strategies/`.
- **Skill del workspace:** `.agents/skills/funding-advisor/SKILL.md`.

## 2. Arquitectura por Capas
- **Backend (`backend/app/`):**
  - `sources/` + `ingestion/` → obtención cruda por exchange (`bybit`, `bingx`, `binance`, `hyperliquid`, `quantfury`).
  - `transformations/` → normalización de símbolos y payloads.
  - `repositories/` → upserts idempotentes y queries SQL/ORM (`instruments_repository.py`, `base_repository.py`).
  - `services/` → lógica de dominio (`funding_rate_service.py`, `announcements_service.py`, `market_feed_service.py`, `dividends/`, `quant/`).
  - `api/v1/endpoints/` + `scheduler/scheduler.py` → endpoints REST y cron jobs.
- **Frontend (`frontend/src/`):**
  - `types/` + `services/api.ts` → contratos tipados y cliente HTTP.
  - `context/MarketContext.tsx` + `hooks/` → estado global, WebSockets y caché.
  - `components/` → módulos UI (`compare/`, `scanner/`, `dividends/`, `watchlist/`, `chart/`, `common/`).

## 3. Invariantes del Dominio (No Romper)
1. **Ciclo de Vida y Soft-Delete (`instruments`):**
   - Contratos que desaparecen de la API viva nunca se eliminan físicamente: `mark_missing_instruments_delisted()` marca `status = 'Delisted'` (o `'Closed'` en futuros con `delivery_time` vencido) preservando `delisted_at`.
   - `upsert_instruments()` protege en `exclude_on_update`: `trading_regime`, `previous_trading_regime`, `regime_changed_at`, `scheduled_delist_at`, `close_only_at` y `delist_notice_url`.
   - Mantener paridad de monitoreo de deslistes entre **BingX**, **Bybit** (`announcements_service.py`) y retiros de catálogo en **Quantfury** (`quantfury_ingestion.py`).
2. **Horarios NYSE y Regímenes de Contrato:**
   - Respetar calendario NYSE, feriados y cierres anticipados (`13:00 EST` en `_get_nyse_session_info` dentro de `market_feed_service.py`).
   - En BingX, distinguir cierre regular de rueda (`Closed`) de suspensión anómala durante mercado abierto (`Suspended` = `status == 25` con Wall St abierto).
3. **Matemática de Funding, Spread y Gráficos (`compare/`):**
   - **Spread Arbitraje y Carry Acumulado (`comparatorIndicators.ts`):** usar **resta direccional estricta** (`a - b` o `b - a`, **nunca `|A - B|`**), para reflejar pérdidas reales cuando se invierte la relación de tasas entre exchanges.
   - Al operar curvas con frecuencias distintas (`1h`, `4h`, `8h`) en `% Nominal`, normalizar a equivalente `8h` sobre la ventana común de solapamiento; en `% APR` usar `ratePct * intervalsPerDay * 365`.
   - Curvas acumuladas (`cumulative`, `spread_cumulative`) se renderizan automáticamente en el eje Y izquierdo (`priceScaleId: 'left'`) para no aplastar el funding puntual.
4. **Timezones:**
   - Guardar siempre timestamps en **UTC** en PostgreSQL; mostrar `UTC` o `ART (UTC-3)` en el frontend según selector del usuario.
5. **Calidad y Seguridad:**
   - Extraer helpers puros antes que duplicar lógica; mantener funciones cohesivas y preservar comentarios/docstrings ajenos al cambio.
   - Nunca commitear `.env`, claves API ni archivos temporales.

## 4. Comandos de Verificación Obligatorios
- **Backend (tests unitarios):** `.venv/bin/pytest backend/tests/ -v`
- **Frontend (TypeScript + Vite build):** `npm run build --prefix frontend`
- **Frontend (linter en archivos tocados):** `./frontend/node_modules/.bin/oxlint <archivos>`
