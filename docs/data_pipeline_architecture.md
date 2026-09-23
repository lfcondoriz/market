# Arquitectura de Ingesta Automatizada y Pipelines de Datos (Data Engineering)

Este documento detalla la arquitectura de ingesta, calendarización y observabilidad implementada en la plataforma para mantener los datos de mercado de **Bybit** y **BingX** permanentemente actualizados en tiempo real y sin intervención manual.

---

## 1. Visión General de la Arquitectura

Anteriormente, el sistema requería ejecutar comandos de terminal manuales (`docker compose exec backend python -m app.cli funding ...`). Actualmente, la plataforma opera con una arquitectura de datos desacoplada y orientada a eventos/tiempo (*Schedule & Event-Driven ELT*):

```text
┌────────────────────────────────────────────────────────────────────────┐
│                        DISPARADORES (TRIGGERS)                         │
├────────────────────────┬───────────────────────┬───────────────────────┤
│  ⏰ APScheduler Fondo  │   🌐 Endpoints REST   │   💻 CLI de Terminal  │
│  (Cron Automático UTC) │  (/api/v1/sync/...)   │   (market funding...) │
└───────────┬────────────┴───────────┬───────────┴───────────┬───────────┘
            │                        │                       │
            ▼                        ▼                       ▼
┌────────────────────────────────────────────────────────────────────────┐
│            MOTOR CENTRAL DE INGESTA (app/services/pipeline_service.py) │
├────────────────────────────────────────────────────────────────────────┤
│  • Control de Concurrencia (Locks en memoria por pipeline)             │
│  • Auditoría y Métricas de Ejecución (app/models/pipeline_run.py)       │
│  • Ingesta Incremental Inteligente (Bybit + BingX)                     │
│  • Recálculo Automático de Métricas Analíticas (30D, 180D, 1Y, APR)    │
└────────────────────────────────────┬───────────────────────────────────┘
                                     │
                                     ▼
┌────────────────────────────────────────────────────────────────────────┐
│                   ALMACENAMIENTO (PostgreSQL / TimescaleDB)            │
├───────────────────┬───────────────────┬────────────────────────────────┤
│   instruments     │   funding_rates   │    pipeline_runs (Auditoría)   │
│ (Catálogo Activos)│ (Tasas Históricas)│ (Duración, Registros, Estado)  │
└───────────────────┴───────────────────┴────────────────────────────────┘
```

---

## 2. Programador Automático en Segundo Plano (APScheduler)

Ubicación: `/home/lu/proyectos/trabajo/market/backend/app/scheduler/scheduler.py`

El programador se inicia y detiene automáticamente junto al servidor FastAPI en su ciclo de vida (`lifespan`), sin requerir contenedores adicionales ni sobrecargar la memoria RAM (< 20 MB).

### Jobs Programados y Cadencia de Negocio

| ID del Job | Cadencia | Propósito | Razón Técnica de Negocio |
| :--- | :--- | :--- | :--- |
| **`funding_settlement_sync`** | `00:02`, `08:02`, `16:02` UTC | Sincronización incremental masiva de fondeo | Las liquidaciones oficiales de futuros perpetuos ocurren a las 00:00, 08:00 y 16:00 UTC. Se ejecuta 2 minutos después para dar margen a que las exchanges asienten sus datos. |
| **`funding_hourly_sweep`** | Minuto `:05` de cada hora | Barrido incremental rápido y actualización de métricas | Captura contratos con ciclo de fondeo de 4h o 1h y recalcula la tabla `funding_metrics_summary` para que el frontend responda en < 10ms. |
| **`catalog_daily_sync`** | Diario a las `00:05` UTC | Sincronización del catálogo de instrumentos | Detecta nuevos listados de contratos perpetuos o cambios de estado (`Trading` vs `Paused`). |
| **`dividends_declarations_sync`** | Cada 4 horas | Sincronización de dividendos próximos | Mantiene el calendario institucional de dividendos con cero latencia (*Zero-Lag*). |

---

## 3. Ingesta Incremental Rápida (*Zero-Waste Network*)

Tanto para **Bybit** como para **BingX**, el sistema implementa sincronización incremental:
1. Antes de solicitar datos a la API del exchange, consulta la base de datos local para obtener la fecha del último registro guardado (`max(funding_rate_timestamp)`).
2. Si el activo ya existe, únicamente descarga las tasas a partir de `newest_timestamp - 8h`.
3. **Rendimiento**:
   - **Antes**: Descargaba ~3,500 registros por activo (tardando más de 30 minutos para el catálogo completo).
   - **Ahora**: Descarga entre **1 y 4 registros nuevos por activo**, completando sincronizaciones de decenas de activos en **menos de 20 segundos**.
4. **Idempotencia**: Todas las escrituras utilizan `ON CONFLICT (exchange, category, symbol, funding_rate_timestamp) DO UPDATE` en PostgreSQL, por lo que nunca se duplican registros.

---

## 4. Observabilidad y Auditoría de Datos (`pipeline_runs`)

Ubicación del Modelo: `/home/lu/proyectos/trabajo/market/backend/app/models/pipeline_run.py`
Ubicación del Repositorio: `/home/lu/proyectos/trabajo/market/backend/app/repositories/pipeline_runs_repository.py`

Cada vez que un pipeline se ejecuta (ya sea por el scheduler, la API o el CLI), se registra una entrada con:
- `pipeline_name`: `funding`, `instruments`, o `dividends`.
- `exchange`: `bybit`, `bingx`, o `all`.
- `status`: `running`, `success`, `failed`, o `interrupted` (si el servidor se reinició a mitad de un proceso).
- `trigger_type`: `scheduled`, `manual`, o `cli`.
- `records_inserted`: Conteo exacto de nuevos registros guardados.
- `duration_ms`: Duración de la corrida en milisegundos.
- `error_message`: Traza de error detallada en caso de falla para depuración inmediata.

---

## 5. Endpoints REST de Telemetría y Disparo Bajo Demanda

Ubicación: `/home/lu/proyectos/trabajo/market/backend/app/api/v1/endpoints/sync.py`

### 1. Consultar Estado y Salud del Pipeline
```http
GET /api/v1/sync/status
```

**Ejemplo de Respuesta:**
```json
{
  "scheduler": {
    "running": true,
    "timezone": "UTC",
    "jobs_count": 4,
    "jobs": [
      {
        "id": "funding_settlement_sync",
        "name": "Funding Settlement Sync (00:02, 08:02, 16:02 UTC)",
        "next_run_time": "2026-09-24T00:02:00+00:00",
        "trigger": "cron[hour='0,8,16', minute='2']"
      }
    ]
  },
  "health": {
    "funding:bybit": {
      "last_status": "success",
      "last_run_at": "2026-09-23T23:04:40Z",
      "duration_ms": 9405,
      "records_inserted": 1
    }
  },
  "recent_runs": [...]
}
```

### 2. Disparar Sincronización Manual Bajo Demanda
```http
POST /api/v1/sync/trigger
Content-Type: application/json

{
  "pipeline": "funding",
  "exchange": "all"
}
```
*Respuesta:* `{"status": "queued", "message": "Pipeline 'funding' queued in background."}` (Se ejecuta en segundo plano sin congelar la interfaz).

---

## 6. Indicador en Tiempo Real en el Frontend

Ubicación: `/home/lu/proyectos/trabajo/market/frontend/src/components/common/SyncStatusBadge.tsx`

En la barra superior de la aplicación (`TopBar`), se encuentra un indicador visual:
- **`🟢 Al día`**: Todos los datos están sincronizados recientemente.
- **`⏳ Sincronizando...`**: Un pipeline automático o manual está corriendo en background.
- **`⚠️ Pipeline Sync`**: Advertencia si alguna sincronización falló recientemente.
- **Panel Interactivo (Clic)**:
  - Muestra el tiempo transcurrido desde la última sincronización en **Bybit** y **BingX**.
  - Detalla los próximos horarios de liquidación automática.
  - Ofrece botones directos: `[🔄 Sincronizar Fondeo]` y `[⚡ Catálogo]` para forzar actualizaciones inmediatas desde la web.

---

## 7. Comandos de CLI (Para Administración y Backfilling)

El CLI sigue estando disponible para tareas de desarrollo o reconstrucción histórica:

```bash
# Sincronización incremental manual (vía PipelineService con auditoría en BD)
docker compose exec backend python -m app.cli funding --exchange bybit --symbol BTCUSDT
docker compose exec backend python -m app.cli funding --exchange bingx --top

# Forzar reconstrucción histórica completa desde el inicio de los tiempos
docker compose exec backend python -m app.cli funding --exchange bingx --symbol BTCUSDT --reset-history
```
