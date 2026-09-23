# Market Analytics & Funding Screener Platform

Plataforma integral de análisis cuantitativo, screener institucional de tasas de fondeo (*Funding Rates*) y visualización de gráficos de mercado (TradingView Lightweight Charts) con persistencia en **TimescaleDB / PostgreSQL**, backend en **FastAPI** y frontend en **React 19 + Vite**.

---

## 🚀 Inicio Rápido (Docker Compose)

Levantar la plataforma completa (**Base de Datos**, **Backend** y **Frontend**) con un único comando:

```bash
docker compose up -d --build
```

### URLs de Acceso

| Servicio | URL | Descripción |
| :--- | :--- | :--- |
| **Frontend Web** | [http://localhost:5173](http://localhost:5173) | Screener institucional, gráficos multitemporales y comparador |
| **API REST (Swagger)** | [http://localhost:8001/docs](http://localhost:8001/docs) | Documentación interactiva OpenAPI |
| **API Health Check** | [http://localhost:8001/api/v1/health](http://localhost:8001/api/v1/health) | Verificación de estado y conectividad con la BD |
| **PostgreSQL / TimescaleDB** | `localhost:5432` | Conexión directa para DBeaver o herramientas SQL |

---

## 💻 Comandos Útiles

### Gestión de Contenedores

```bash
# Ver estado de los contenedores y healthchecks
docker compose ps

# Ver logs en vivo de todos los servicios
docker compose logs -f

# Detener los servicios
docker compose down
```

### Ingesta y Sincronización de Datos (CLI)

Ejecutar procesos de descarga y sincronización dentro del contenedor backend:

```bash
# 1. Actualizar catálogo de instrumentos (contratos perpetuos)
docker compose exec backend python -m app.cli instruments --exchange bybit --category linear
docker compose exec backend python -m app.cli instruments --exchange bingx

# 2. Sincronizar tasas de fondeo para activos específicos (Notación unificada para ambos exchanges: NVDAUSDT o ticker limpio NVDA)
docker compose exec backend python -m app.cli funding --exchange bybit --symbol BTCUSDT ETHUSDT
docker compose exec backend python -m app.cli funding --exchange bingx --symbol NVDAUSDT AAPLUSDT BTCUSDT
docker compose exec backend python -m app.cli funding --exchange bingx --symbol NVDA AAPL SPY

# 3. Sincronizar tasas de fondeo masivas
docker compose exec backend python -m app.cli funding --exchange bybit --all
docker compose exec backend python -m app.cli funding --exchange bingx --top    # Top 50 más líquidos
docker compose exec backend python -m app.cli funding --exchange bingx --all    # Todo BingX activo (~1259 activos)

# 4. Sincronizar velas (Klines) en intervalo de 1 hora
docker compose exec backend python -m app.cli klines --category linear --symbol BTCUSDT --interval 60

# 5. Recalcular métricas analíticas acumuladas (30D, 180D, 1Y, Sharpe ratio)
curl -X POST "http://localhost:8001/api/v1/funding-rates/summary/refresh?exchange=bybit"
curl -X POST "http://localhost:8001/api/v1/funding-rates/summary/refresh?exchange=bingx"
```

### Conexión Directa a la Base de Datos

```bash
docker exec -it market-database psql -U fernk -d market
```
Comandos útiles en psql:
- `\dt`: Listar tablas
- `SELECT count(*) FROM funding_rates;`: Conteo de tasas de fondeo
- `\q`: Salir
