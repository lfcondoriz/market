# Market Analytics & Funding Screener Platform

Plataforma integral de análisis cuantitativo, screener institucional de tasas de fondeo (*Funding Rates*) y visualización de gráficos de mercado (TradingView Lightweight Charts) con persistencia en **TimescaleDB / PostgreSQL**, backend en **FastAPI** y frontend en **React 19 + Vite**.

---

## 📚 Documentación Técnica & Estrategias

- [**Catálogo Central de Estrategias Cuantitativas**](/home/lu/proyectos/trabajo/market/strategies/README.md): Directorio de playbooks operativos de arbitraje delta-neutral, dislocaciones de base y carry trading.
  - [Estrategia 01: Arbitraje Delta-Neutral de Funding Fee (Quantfury vs BingX/Bybit)](/home/lu/proyectos/trabajo/market/strategies/01_delta_neutral_funding_qf_vs_perps.md)
  - [Estrategia 02: Arbitraje de Dislocación de Dividendos y Convergencia de Base](/home/lu/proyectos/trabajo/market/strategies/02_arbitraje_convergencia_dividendos.md)
- [**Documentación Técnica del Sistema**](/home/lu/proyectos/trabajo/market/docs/README.md): Índice central de ingeniería, especificaciones financieras y UI.
  - [Guía de Métricas Cuantitativas y Fórmulas Matemáticas](/home/lu/proyectos/trabajo/market/docs/guia_columnas_y_calculos_matematicos.md): Especificación formal del Carry Quality Score, APR anualizado, intervalos de confianza, decay ratio y horas de breakeven de comisiones.
  - [Arquitectura de Pipelines de Datos y Scheduler](/home/lu/proyectos/trabajo/market/docs/data_pipeline_architecture.md): Documentación del motor de ingesta automática (APScheduler), sincronización incremental, observabilidad (`pipeline_runs`), endpoints REST y badge de telemetría.
  - [Comparador de Fondeo y Gráficos](/home/lu/proyectos/trabajo/market/docs/funding_comparator_and_charts.md): Guía de visualización, línea de horizonte cero (`#64748b`), estados de contratos BingX (`Trading` vs `Paused`), y atajos para traders.
- [**Entorno de Investigación Cuantitativa y Notebooks**](/home/lu/proyectos/trabajo/market/notebook/README.md): Cuadernos Jupyter reproducibles de análisis econométrico sobre PostgreSQL, Machine Learning (LightGBM) y guías de referencia de Bybit v5, BingX Swap y Quantfury.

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
| **Estado del Scheduler y Pipelines** | [http://localhost:8001/api/v1/sync/status](http://localhost:8001/api/v1/sync/status) | Telemetría en vivo de los cron jobs y auditoría de ingesta |
| **API Health Check** | [http://localhost:8001/api/v1/health](http://localhost:8001/api/v1/health) | Verificación de estado y conectividad con la BD |
| **PostgreSQL / TimescaleDB** | `localhost:5432` | Conexión directa para DBeaver o herramientas SQL |

---

## 🔄 Ingesta Automatizada en Segundo Plano (Data Engineering)

La plataforma opera de forma **100% autónoma**. Al iniciar el backend, un programador de fondo (**APScheduler**) gestiona las siguientes tareas alineadas a los ciclos de mercado (UTC):

1. **Liquidaciones de Fondeo 8h (00:02, 08:02, 16:02 UTC)**: Ingesta masiva incremental de Bybit y BingX inmediatamente tras el cierre de ciclo.
2. **Barrido Horario (minuto :05 de cada hora)**: Sincronización rápida de pares con ciclo 1h/4h y actualización automática de la tabla de métricas `funding_metrics_summary`.
3. **Catálogo de Instrumentos (diario 00:05 UTC)**: Detección de nuevos activos o cambios de estado (`Trading` vs `Paused`).
4. **Declaraciones de Dividendos (cada 4 horas)**: Detección proactiva sin latencia.

### Telemetría en el Frontend
En la barra superior de la aplicación (`TopBar`), el badge **`🟢 Al día`** muestra el tiempo transcurrido desde la última sincronización en Bybit y BingX y permite forzar sincronizaciones manuales con un solo clic.

---

## 💻 Comandos Útiles (CLI de Administración)

El CLI sigue estando disponible para pruebas locales, desarrollo y reconstrucción histórica forzada (*backfill*):

### Gestión de Contenedores

```bash
# Ver estado de los contenedores y healthchecks
docker compose ps

# Ver logs en vivo de todos los servicios
docker compose logs -f

# Detener los servicios
docker compose down
```

### Ingesta y Sincronización Manual (CLI)

```bash
# 1. Actualizar catálogo de instrumentos (contratos perpetuos)
docker compose exec backend python -m app.cli instruments --exchange bybit --category linear
docker compose exec backend python -m app.cli instruments --exchange bingx

# 2. Sincronizar tasas de fondeo para activos específicos (notación canónica unificada)
docker compose exec backend python -m app.cli funding --exchange bybit --symbol BTCUSDT ETHUSDT
docker compose exec backend python -m app.cli funding --exchange bingx --symbol NVDA AAPL BTCUSDT

# 3. Sincronizar tasas de fondeo masivas (incremental y rápido)
docker compose exec backend python -m app.cli funding --exchange bybit --all
docker compose exec backend python -m app.cli funding --exchange bingx --top    # Top 50 más líquidos
docker compose exec backend python -m app.cli funding --exchange bingx --all    # Todo BingX activo (~984 activos)

# 4. Forzar reconstrucción histórica completa (desde el inicio del contrato)
docker compose exec backend python -m app.cli funding --exchange bingx --symbol BTCUSDT --reset-history

# 5. Sincronizar velas (Klines) en intervalo de 1 hora
docker compose exec backend python -m app.cli klines --category linear --symbol BTCUSDT --interval 60

# 6. Consultar estado y salud de los pipelines vía API
curl -s http://localhost:8001/api/v1/sync/status | jq .
```

### Conexión Directa a la Base de Datos

```bash
docker exec -it market-database psql -U fernk -d market
```
Comandos útiles en psql:
- `\dt`: Listar tablas (incluyendo `pipeline_runs`, `funding_rates`, `instruments`)
- `SELECT * FROM pipeline_runs ORDER BY id DESC LIMIT 5;`: Ver últimas ejecuciones auditadas
- `SELECT count(*) FROM funding_rates;`: Conteo de tasas de fondeo
- `\q`: Salir
