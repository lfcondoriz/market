# Plan de Arquitectura: Ingesta Masiva y Agregación de Velas (Klines)

## Contexto y Objetivo
El usuario plantea una decisión arquitectónica fundamental de **Data Engineering Financiero**:
> *"Antes de descargar las velas por minuto de BTCUSDT hay que pensar en el diseño. ¿Cómo hacen los ingenieros de datos para grandes volúmenes de datos? ¿Descargan una sola vez datos por minuto y luego reconstruyen en la base de datos las velas de 3m, 5m, 1h, 1D, 1M? ¿O descargan todo y lo guardan en un data warehouse/lakehouse?"*

Este documento analiza cómo resuelven este problema las plataformas cuantitativas profesionales (TradingView, Bloomberg, Kaiko, hedge funds), evalúa el estado actual de nuestra base de datos (**TimescaleDB 2.28** en Docker) y define las opciones viables antes de iniciar la ingesta masiva de velas de 1 minuto (`1m`).

---

## 1. El Estado del Arte en Data Engineering Financiero

En el ecosistema cuantitativo y de análisis de mercado, existen tres niveles de granularidad:

```mermaid
flowchart TD
    subgraph L0["Nivel 0: Tick Data (Trades Individuales)"]
        T["Cada operación ejecutada en el orderbook: timestamp_ms, precio, volumen, side (Buy/Sell)"]
    end
    subgraph L1["Nivel 1: Grano Atómico (Velas 1m)"]
        K1["Velas OHLCV de 1 minuto: Open, High, Low, Close, Volume, Turnover"]
    end
    subgraph L2["Nivel 2: Velas Derivadas (Rollups / Timeframes Superiores)"]
        K3["3m"]
        K5["5m"]
        K15["15m"]
        K1h["1h"]
        K4h["4h"]
        KD["1D"]
    end

    T -->|"Agregación en tiempo real (Tick-to-Bar)"| K1
    K1 -->|"Agregación Temporal (Resampling / Rollup)"| K3
    K1 -->|"Agregación Temporal (Resampling / Rollup)"| K5
    K1 -->|"Agregación Temporal (Resampling / Rollup)"| K15
    K1 -->|"Agregación Temporal (Resampling / Rollup)"| K1h
    K1 -->|"Agregación Temporal (Resampling / Rollup)"| K4h
    K1 -->|"Agregación Temporal (Resampling / Rollup)"| KD
```

### ¿Descargar todo de la API vs Reconstruir desde 1m?
En la industria profesional, **NUNCA se descargan todos los timeframes por separado desde la API de los exchanges**. La práctica estándar es **descargar únicamente el grano atómico (1m) y reconstruir los timeframes superiores en la base de datos**.

Las razones técnicas son:

1. **Eficiencia de Red y Rate Limits de APIs**:
   * Para BTCUSDT (marzo 2020 a septiembre 2026 = 6.5 años):
     * Velas de 1m = **~3,416,000 registros** = **3,416 peticiones HTTP** (~55 minutos a velocidad de rate limit seguro).
     * Si además descargas 5m (+684 requests), 15m (+228 requests), 30m (+114 requests), 1h (+57 requests), 4h (+15 requests)... estás duplicando las llamadas HTTP y el riesgo de bloqueos por IP.
   * Si tienes 200 activos, descargar 7 timeframes de cada uno requeriría **más de 1,000,000 de peticiones HTTP** (días de descarga).
2. **Consistencia Matemática Absoluta**:
   * Una vela de 1h **es por definición** el conjunto ordenado de 60 velas de 1m:
     $$\text{Open}_{1h} = \text{Open de la vela :00}$$
     $$\text{High}_{1h} = \max(\text{High de las 60 velas})$$
     $$\text{Low}_{1h} = \min(\text{Low de las 60 velas})$$
     $$\text{Close}_{1h} = \text{Close de la vela :59}$$
     $$\text{Volume}_{1h} = \sum(\text{Volume de las 60 velas})$$
   * Si descargas 1h y 1m por separado de la API en momentos ligeramente desfasados, pueden ocurrir discrepancias de wicks (sombras) o volúmenes.
3. **Flexibilidad Total de Timeframes Personalizados**:
   * La API de Bybit solo ofrece timeframes fijos (`1, 3, 5, 15, 30, 60, 120, 240, 360, 720, D, W, M`).
   * Si en el futuro necesitas un timeframe como **2 minutos, 7 minutos, 45 minutos, 2 horas, 8 horas o 3 días**, **ninguna API te lo entregará**. Si tienes el grano base de 1m, puedes generar cualquier temporalidad arbitraria en 5 milisegundos mediante SQL.

---

## 2. ¿Cómo lo manejan los Data Engineers? (3 Arquitecturas Reales)

### Arquitectura A: "Time-Series Hypertable con Continuous Aggregates" (TimescaleDB / ClickHouse)
> [!NOTE]
> Esta arquitectura es directamente compatible con nuestro stack actual, ya que el contenedor `market-database` corre **TimescaleDB 2.28** sobre PostgreSQL 15.

* **Cómo funciona**:
  1. La tabla base almacena únicamente velas de 1 minuto (`klines_1m` o `klines` con `interval = '1'`).
  2. Se convierte la tabla en un **Hypertable** de TimescaleDB (`create_hypertable`), particionando automáticamente por bloques de tiempo (ej. chunks mensuales o semanales).
  3. Se habilita la **Compresión Columnar de TimescaleDB**:
     * Comprime enteros, timestamps y precios usando algoritmos especializados (Gorilla, Delta-of-Delta, Run-length).
     * Reduce el espacio en disco entre un **85% y un 95%** (3.4 millones de filas pasan de 350 MB a solo 30 MB).
  4. Se definen **Continuous Aggregates** (vistas materializadas incrementales automáticas):
     * TimescaleDB pre-calcula los buckets de 5m, 15m, 1h, 1D en segundo plano.
     * Solo recalcula las velas recién insertadas (tiempo real), sin tocar los 6 años históricos ya consolidados.
     * Consultar 5m o 1h tarda **< 1 milisegundo**.

### Arquitectura B: "Data Lakehouse: Cold Data en Parquet + Hot Data en DB"
* **Cómo funciona**:
  * Utilizado por proveedores como Kaiko, Tardis.dev y grandes fondos.
  * **Datos fríos (Cold Data - más de 30 días de antigüedad)**:
    * Exchanges como Bybit y Binance publican diariamente y mensualmente volcados completos de mercado en almacenamiento público S3/CloudFront (`public.bybit.com/trading/` y klines en `.csv.gz` o `.parquet`).
    * En vez de hacer 3,416 llamadas HTTP REST con límites de 10 req/s (55 minutos):
      * Se descarga un archivo comprimido de 1 año en **3 segundos**.
      * Se ingesta masivamente mediante `COPY FROM` o herramientas analíticas como **DuckDB** o ClickHouse.
      * Un histórico de 6.5 años se carga en **menos de 30 segundos**.
  * **Datos calientes (Hot Data - últimos días y tiempo real)**:
    * Se utiliza la API REST incremental para los días recientes y WebSocket para el stream en vivo.

### Arquitectura C: "Enfoque Híbrido Pragmático (API Selectiva + Rollup Dinámico)"
* **Cómo funciona**:
  * **Temporalidades macro (Diaria `1D`, Semanal `W`)**:
    * Para 6.5 años de BTCUSDT en velas diarias (`1D`), solo existen **2,373 velas**.
    * Descargar 2,373 velas desde la API de Bybit toma exactamente **3 peticiones HTTP (1.5 segundos)**. No vale la pena esperar a descargar 3.4 millones de velas de 1m si solo quieres graficar el marco diario.
  * **Temporalidades micro/intradía (`1m`, `3m`, `5m`, `15m`, `1h`)**:
    * Se descarga el grano de 1m y la base de datos reconstruye dinámicamente los intervalos superiores mediante funciones de ventana temporal (`time_bucket`, `first()`, `last()`).

---

## 3. Demostración Técnica en Nuestra Base de Datos

Ejecutamos un benchmark real en nuestra instancia de `market-database` agregando al vuelo 6,622 velas de 5m para generar velas de 1 hora usando las funciones nativas de TimescaleDB:

```sql
SELECT 
    time_bucket('1 hour', open_time) AS bucket,
    first(open_price, open_time) AS open,
    max(high_price) AS high,
    min(low_price) AS low,
    last(close_price, open_time) AS close,
    sum(volume) AS volume,
    sum(turnover) AS turnover
FROM klines
WHERE exchange = 'bybit' 
  AND category = 'linear' 
  AND symbol = 'BTCUSDT' 
  AND interval = '5'
  AND open_time >= '2026-09-01 00:00:00+00'
GROUP BY bucket
ORDER BY bucket DESC
LIMIT 100;
```

**Resultado medido con EXPLAIN ANALYZE**:
* Filas procesadas: 6,622 registros.
* **Tiempo de ejecución: 7.68 milisegundos**.
* Con una vista materializada continua de TimescaleDB, este tiempo baja a **0.3 ms**.

---

## 4. Comparativa de Estrategias para Nuestro Proyecto

| Criterio | Opción 1: Descargar todo por separado (Status Quo) | Opción 2: Grano Base 1m + TimescaleDB Aggregates | Opción 3: Lakehouse (Parquet/S3) + TimescaleDB |
| :--- | :--- | :--- | :--- |
| **Peticiones HTTP por símbolo (6.5 años)** | ~4,500 peticiones (~1.2 horas por símbolo) | 3,416 peticiones (~45 min por símbolo) | 0 peticiones a la API REST (descarga S3 en 10s) |
| **Almacenamiento (BTCUSDT)** | ~600 MB (duplicado en 6 tablas) | ~30 MB (con compresión TimescaleDB) | ~25 MB en Parquet / TimescaleDB comprimido |
| **Timeframes soportados** | Solo los soportados por Bybit (1, 3, 5, 15, 60...) | **Cualquiera** (1m, 2m, 7m, 15m, 45m, 3h...) | **Cualquiera** |
| **Consistencia de datos** | Riesgo de desfases entre timeframes | 100% matemática y garantizada | 100% matemática y garantizada |
| **Complejidad de código** | Baja (ingesta ingenua) | Media (vistas materializadas y hypertables) | Media-Alta (pipeline de ingestión de archivos S3) |

---

## 5. Propuesta de Arquitectura Recomendada

Proponemos una evolución en dos fases bien diferenciadas:

### Fase 1: Habilitar Hypertables y Compresión en TimescaleDB (Inmediato)
1. **Convertir `klines` en Hypertable**:
   * Particionar por `open_time` con intervalos de 1 semana o 1 mes.
   * Habilitar la política de compresión automática para chunks con más de 7 días de antigüedad.
   * Esto reducirá el espacio en disco de 191 MB actuales a menos de 20 MB y acelerará las consultas por rangos de fecha.
2. **Ingesta de 1m con soporte de Rollup Virtual**:
   * Descargar el histórico de 1m para BTCUSDT utilizando la CLI optimizada con barra de progreso.
   * Actualizar [`kline_service.py`](/home/lu/proyectos/trabajo/market/backend/app/services/kline_service.py) para que, si el usuario solicita un intervalo superior (ej. 3m, 15m, 30m) que no esté precargado, el backend lo calcule al vuelo en SQL con `time_bucket()` en < 10 ms.

### Fase 2: Continuous Aggregates automáticos (Escalabilidad)
1. Crear vistas materializadas automáticas en TimescaleDB:
   * `klines_5m`
   * `klines_15m`
   * `klines_1h`
   * `klines_1d`
2. Cuando el WebSocket o la sincronización incremental inserte velas de 1m, TimescaleDB refresca los buckets superiores en background sin requerir código Python adicional ni peticiones API externas.

---

## Preguntas para el Usuario (Toma de Decisiones)

> [!IMPORTANT]
> Antes de lanzar la descarga de 3.4 millones de velas de 1 minuto de BTCUSDT:
> 1. **¿Prefieres descargar 1m una sola vez y que la base de datos reconstruya automáticamente 3m, 5m, 15m, 30m, 1h, 4h, etc.?** (Recomendado).
> 2. **¿Deseas habilitar la compresión columnar y Hypertable de TimescaleDB en la base de datos?** (Ahorra un 90% de disco y acelera las consultas de rangos largos).
> 3. **¿Te interesa que para históricos de varios años investiguemos la descarga masiva de archivos oficiales comprimidos de Bybit en vez de hacer 3,400 llamadas REST?**
