# Market Data Backend

Backend en Python de alto rendimiento para la ingesta, normalización, persistencia y análisis de datos de mercado cripto y derivados financieros (Bybit v5).

Construido con **FastAPI**, **SQLAlchemy 2.0**, **PostgreSQL** y gestionado con **uv**.

---

## Tabla de Contenidos

1. [Arquitectura del Proyecto](#-arquitectura-del-proyecto)
2. [Requisitos y Configuración](#-requisitos-y-configuración)
3. [CLI de Ingesta (`market`)](#-cli-de-ingesta-market)
   - [Instrumentos](#1-instrumentos-catálogo-de-mercado)
   - [Funding Rates](#2-tasas-de-fondeo-funding-rates)
   - [Klines / Velas](#3-klines--candlesticks-enfoque-híbrido)
4. [API REST (FastAPI)](#-api-rest-fastapi)
   - [Iniciar Servidor](#iniciar-el-servidor)
   - [Catálogo de Endpoints](#catálogo-de-endpoints)
5. [Guía de Extensión para Nuevos Módulos](#-guía-de-extensión-para-futuros-módulos)

---

## 🏛 Arquitectura del Proyecto

El backend sigue un diseño modular por capas desacopladas, lo que permite extender fuentes de datos (exchanges), modelos o pipelines sin afectar el resto del sistema:

```text
backend/app/
├── api/                  # Capa HTTP (FastAPI, routers, endpoints v1, telemetría sync)
├── data/                 # Catálogos estáticos y metadatos de exchanges (arbitrage_catalog.json)
├── db/                   # Conexión SQLAlchemy, configuración y creación de tablas
├── ingestion/            # Módulos de ingesta pura (Bybit, BingX, Dividends)
├── models/               # Modelos SQLAlchemy (Instrument, FundingRate, PipelineRun, etc.)
├── quant/                # Motor cuantitativo puro (arbitraje delta-neutral, carry metrics, grid backtest)
├── repositories/         # Operaciones bulk upsert y consultas de auditoría
├── scheduler/            # Programador automático en background (APScheduler UTC)
├── schemas/              # Esquemas de validación y serialización (Pydantic)
├── services/             # Lógica de negocio (PipelineService, FundingRateService, etc.)
├── sources/              # Clientes HTTP y adaptadores de exchanges (Bybit v5, BingX Swap)
├── transformations/      # Normalización y casteo canónico de tipos de mercado
├── cli.py                # Interfaz de línea de comandos unificada
└── __main__.py           # Punto de entrada para el comando `market`
```

> 📖 **Documentación detallada**: Consulta [/home/lu/proyectos/trabajo/market/docs/data_pipeline_architecture.md](/home/lu/proyectos/trabajo/market/docs/data_pipeline_architecture.md) para conocer en profundidad el funcionamiento del scheduler, la auditoría en `pipeline_runs` y los endpoints de telemetría.

---

## 🚀 Requisitos y Configuración

### 1. Prerrequisitos
- **Python 3.11+**
- **uv** (Gestor de paquetes rápido para Python)
- **PostgreSQL 14+**

### 2. Variables de Entorno
Crea un archivo `.env` en la raíz de `backend/`:

```env
DATABASE_URL=postgresql+psycopg://usuario:password@localhost:5432/market_db
```

### 3. Instalación de Dependencias
```bash
uv sync
```

---

## 💻 CLI de Ingesta (`market`)

El CLI permite ejecutar procesos de sincronización histórica (*backfill*) e incremental de forma automatizada o manual.

> **Modos de ejecución:**
> - **Con Docker Compose (Recomendado):** `docker compose exec backend python -m app.cli <subcomando>`
> - **En entorno local del host:** `uv run market <subcomando>`

---

### 1. Instrumentos (Catálogo de Mercado)
Actualiza especificaciones de contratos, reglas de apalancamiento y tamaños de orden para Bybit y BingX.

```bash
# Bybit (Perpetuos Lineales y Spot)
docker compose exec backend python -m app.cli instruments --exchange bybit --category linear
docker compose exec backend python -m app.cli instruments --exchange bybit --category spot

# BingX (Perpetuos Swap: Cripto, Acciones, ETFs, Commodities, Índices, Forex)
docker compose exec backend python -m app.cli instruments --exchange bingx

# En entorno local con uv
uv run market instruments --category linear
uv run market instruments --exchange bingx
```

---

### 2. Tasas de Fondeo (Funding Rates)

#### Sincronización por símbolo
```bash
# Bybit
docker compose exec backend python -m app.cli funding --exchange bybit --symbol BTCUSDT ETHUSDT SOLUSDT

# BingX (Cripto o Acciones/ETFs sintéticos)
docker compose exec backend python -m app.cli funding --exchange bingx --symbol BTC-USDT ETH-USDT
docker compose exec backend python -m app.cli funding --exchange bingx --symbol NCSKIEF2USD-USDT NCSKAAPL2USD-USDT

# En entorno local con uv
uv run market funding --category linear --symbol BTCUSDT
uv run market funding --exchange bingx --symbol BTC-USDT
```

#### Sincronización masiva y filtros
```bash
# Todos los instrumentos de Bybit
docker compose exec backend python -m app.cli funding --exchange bybit --category linear --all

# Bybit filtrado por tipo de activo (acciones/commodities/cripto)
docker compose exec backend python -m app.cli funding --exchange bybit --category linear --all --symbol-type stock

# Top 50 más líquidos de BingX
docker compose exec backend python -m app.cli funding --exchange bingx --top

# TODOS los contratos perpetuos de BingX (~1259 activos)
docker compose exec backend python -m app.cli funding --exchange bingx --all
```

#### Recarga histórica forzada (`--reset-history`)
```bash
# Con Docker Compose
docker compose exec backend python -m app.cli funding --category linear --symbol BTCUSDT --reset-history

# En entorno local con uv
uv run market funding --category linear --symbol BTCUSDT --reset-history
```

---

### 3. Klines / Candlesticks (Enfoque Híbrido)

Permite descargar datos multitemporales de velas japonesas (*OHLCV + Turnover*) en cualquier resolución soportada por Bybit (`1`, `3`, `5`, `15`, `30`, `60`, `120`, `240`, `360`, `720`, `D`, `W`, `M`).

#### Sincronización por símbolo e intervalo
```bash
# Con Docker Compose (ejemplos: 1m, 15m, 1h, 4h, 1D)
docker compose exec backend python -m app.cli klines --category linear --symbol BTCUSDT
docker compose exec backend python -m app.cli klines --category linear --symbol BTCUSDT --interval 15
docker compose exec backend python -m app.cli klines --category linear --symbol BTCUSDT --interval 60
docker compose exec backend python -m app.cli klines --category linear --symbol BTCUSDT --interval 240
docker compose exec backend python -m app.cli klines --category linear --symbol BTCUSDT --interval D
```

#### Sincronización masiva
```bash
# Con Docker Compose
docker compose exec backend python -m app.cli klines --category linear --symbol BTCUSDT ETHUSDT SOLUSDT --interval 60
docker compose exec backend python -m app.cli klines --category linear --all --interval D
docker compose exec backend python -m app.cli klines --category linear --all --symbol-type stock --interval 60
```

#### Recarga histórica forzada
```bash
docker compose exec backend python -m app.cli klines --category linear --symbol BTCUSDT --interval 60 --reset-history
```

---

### 4. Dividendos (Calendario Institucional e Historial Thinkorswim)

Permite sincronizar, consultar y mantener el historial completo de dividendos de los 238 contratos de acciones y ETFs soportados por Bybit con cero latencia.

#### Sincronización histórica completa (10 años para todos los activos Bybit)
```bash
# Con Docker Compose
docker compose exec backend python -m app.cli dividends --sync-history --workers 8

# En entorno local con uv
uv run market dividends --sync-history --workers 8
```

#### Sincronización histórica completa BingX (10 años para los 521 activos BingX)
```bash
# Con Docker Compose
docker compose exec backend python -m app.cli dividends --sync-bingx-history --workers 8

# En entorno local con uv
uv run market dividends --sync-bingx-history --workers 8
```

#### Enlace rápido de dividendos existentes con contratos BingX
```bash
docker compose exec backend python -m app.cli dividends --link-bingx
```

#### Sincronización proactiva de próximos dividendos (Zero-Lag)
```bash
# Con Docker Compose
docker compose exec backend python -m app.cli dividends --sync-upcoming

# En entorno local con uv
uv run market dividends --sync-upcoming
```

#### Limpieza de mapeos inválidos (ej. Commodities como BZUSDT)
```bash
docker compose exec backend python -m app.cli dividends --clean
```

#### Sincronización individual por símbolo
```bash
docker compose exec backend python -m app.cli dividends --symbol AAPL
```

---

## 🌐 API REST (FastAPI)

### Iniciar el Servidor

```bash
# Opción 1: Con Docker Compose (Toda la plataforma: BD + Backend + Frontend)
docker compose up -d

# Opción 2: Solo Backend en entorno local (Host)
uv run uvicorn app.api.main:app --port 8001 --reload
```

- **Swagger UI (Docs)**: [http://localhost:8001/docs](http://localhost:8001/docs)
- **ReDoc**: [http://localhost:8001/redoc](http://localhost:8001/redoc)
- **Health Check**: [http://localhost:8001/api/v1/health](http://localhost:8001/api/v1/health)

### Catálogo de Endpoints

| Método | Endpoint | Descripción |
| :--- | :--- | :--- |
| `GET` | `/api/v1/health` | Estado del servicio y conectividad con la base de datos |
| `GET` | `/api/v1/instruments` | Lista paginada con filtros (`category`, `symbol_type`, `search`) |
| `GET` | `/api/v1/instruments/{symbol}` | Especificaciones técnicas y metadatos del contrato |
| `GET` | `/api/v1/funding-rates/summary` | Resumen de mercado: Top tasas positivas/negativas y APR estimado |
| `POST`| `/api/v1/funding-rates/summary/refresh` | Recomputa y persiste resumen analítico de fondeo en PostgreSQL |
| `GET` | `/api/v1/funding-rates/{symbol}` | Histórico de tasas de fondeo formateado para gráficos |
| `GET` | `/api/v1/klines/{symbol}` | Histórico de velas (OHLCV) formateado para gráficos por intervalo |
| `GET` | `/api/v1/dividends/calendar` | Calendario institucional con filtros por exchange (`exchange=all\|bybit\|bingx`), tipos y fechas |
| `GET` | `/api/v1/dividends/history/{symbol}` | Historial plurianual de pagos (soporta tickers Bybit y BingX `NCSK...`) |
| `POST`| `/api/v1/dividends/sync` | Sincronización manual de un mes de calendario |
| `POST`| `/api/v1/dividends/sync-all-history` | Ingesta masiva paralela de historial para las 238 acciones/ETFs Bybit |
| `POST`| `/api/v1/dividends/sync-all-bingx-history` | Ingesta masiva paralela de historial para los 521 activos BingX |
| `POST`| `/api/v1/dividends/link-bingx` | Vinculación de registros existentes con contratos BingX |
| `POST`| `/api/v1/dividends/sync-upcoming` | Ingesta proactiva de anuncios de dividendos próximos (Zero-Lag) |
| `POST`| `/api/v1/dividends/clean-invalid` | Purga asociaciones de activos no accionarios (ej. BZUSDT) |
| `GET` | `/api/v1/watchlists` | Obtener todas las listas de seguimiento personalizadas |
| `POST`| `/api/v1/watchlists` | Crear una nueva lista de seguimiento |

---

## 🧩 Guía de Extensión para Futuros Módulos

Para agregar un nuevo tipo de dato (ej. *Orderbook*, *Trades*, *Liquidations*) u otro exchange, sigue este flujo estándar de 5 pasos:

1. **Fuente (`sources/<exchange>/<modulo>_source.py`)**:
   Implementa la función de consulta cruda a la API respetando límites de página y paginación temporal.
2. **Modelo y Esquema (`models/<modulo>.py` & `schemas/<modulo>.py`)**:
   Define la tabla en SQLAlchemy (con clave compuesta única) y sus esquemas Pydantic.
3. **Transformador (`transformations/<modulo>_transformer.py`)**:
   Parsea y tipa las respuestas crudas (casteo a `Decimal`, timestamps UTC).
4. **Repositorio (`repositories/<modulo>_repository.py`)**:
   Implementa las consultas de lectura y el *bulk upsert* reutilizando `generic_upsert`.
5. **Ingesta y CLI (`ingestion/<modulo>.py` & `cli.py`)**:
   Crea la lógica de sincronización incremental e integra el nuevo subcomando en el parser CLI.