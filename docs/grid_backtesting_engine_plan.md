# Plan de Diseño: Módulo Profesional de Backtesting de Grilla (Grid Trading)

## 1. Descripción del Objetivo
El usuario solicita diseñar e implementar una nueva sección en la plataforma dedicada al **Backtesting de Estrategias de Trading en Grilla (Grid Trading)** sobre datos históricos (especialmente BTCUSDT a nivel de minutos/horas).
Se busca evolucionar un prototipo inicial en Python hacia un **motor cuantitativo profesional**, con alta velocidad de cálculo, visualización interactiva de niveles de grilla sobre el gráfico, marcadores de operaciones (Buy/Sell), métricas financieras completas (PnL realizado, flotante, HODL benchmark, APR, Drawdown) y auditoría de transacciones.

---

## 2. Decisiones de Diseño y Buenas Prácticas Cuantitativas

### A. Tipos de Grilla Soportados
1. **Grilla Aritmética (Arithmetic Grid)**:
   * Los niveles tienen una **distancia de precio constante** en USD:
     $$\Delta P = \frac{P_{\max} - P_{\min}}{N}$$
   * Cada orden se coloca en $P_i = P_{\min} + i \cdot \Delta P$.
   * Adecuada para rangos de precio estrechos y consolidaciones laterales.
2. **Grilla Geométrica (Geometric / Logarithmic Grid)**:
   * Los niveles tienen una **distancia porcentual constante**:
     $$r = \left(\frac{P_{\max}}{P_{\min}}\right)^{1/N}$$
   * Cada orden se coloca en $P_i = P_{\min} \cdot r^i$.
   * **Estándar en cripto** para rangos amplios (ej. $60,000 a $120,000), garantizando que el rendimiento porcentual por ciclo sea idéntico en cualquier nivel de precio.

### B. Descomposición del PnL (Métricas Financieras Reales)
Un error habitual en backtesters básicos es solo contar las compras y ventas cerradas ignorando la posición abierta. El motor profesional calculará:

```mermaid
flowchart TD
    Capital["Capital Inicial (USD)"] --> Bot["Ejecución del Grid Bot"]
    Bot --> Realized["Grid Profit (Beneficio Realizado por Arbitraje)"]
    Bot --> Inventory["Inventario Restante (BTC no vendido)"]
    Inventory --> MarkToMarket["Valoración a Mercado al Final del Periodo"]
    MarkToMarket --> Floating["Floating PnL (Ganancia/Pérdida Flotante)"]
    Realized --> TotalEquity["Patrimonio Final (Total Equity) = Cash + BTC * Precio Final"]
    Floating --> TotalEquity
    TotalEquity --> NetPnL["Beneficio Neto Total ($ y %)"]
    
    Capital --> HODL["Benchmark HODL (Comprar BTC en t0 y mantener)"]
    HODL --> HODLComp["Comparativa Alpha vs HODL"]
```

1. **Grid Realized Profit ($)**: Beneficio neto consolidado de cada ciclo de compra barata y venta cara, descontando comisiones del exchange.
2. **Unrealized / Floating PnL ($)**: Ganancia o pérdida no realizada por la variación del precio sobre las monedas retenidas en el inventario.
3. **Total Net Profit ($ y %)**: Beneficio total de la estrategia:
   $$\text{Total Equity} = \text{Saldo USD Libre} + (\text{Inventario BTC} \times P_{\text{final}})$$
   $$\text{Net Profit} = \text{Total Equity} - \text{Capital Inicial}$$
4. **HODL Benchmark ($ y %)**: ¿Cuánto habríamos ganado o perdido simplemente comprando BTC con el 100% del capital el primer día y manteniéndolo hasta el último?
5. **Alpha vs HODL**: Diferencia porcentual entre operar la grilla y hacer HODL.
6. **APR Anualizado (%)**: Retorno proyectado a 365 días:
   $$\text{APR} = \left(\frac{\text{Net Profit}}{\text{Capital Inicial}}\right) \times \left(\frac{365}{\text{Días del Periodo}}\right) \times 100$$
7. **Maximum Drawdown (MDD %)**: Máxima caída porcentual del capital total desde un pico hasta un valle durante la simulación.
8. **Total Fees Paid ($)**: Total de comisiones pagadas al exchange según tasa maker/taker.

---

## 3. Arquitectura del Sistema Propuesto

```mermaid
flowchart LR
    subgraph Frontend["Frontend React / Vite"]
        UI["Nueva Pestaña: Grid Backtest"]
        Form["Panel de Parámetros (Rango, Niveles, Fechas, Balance, Comisiones)"]
        KPIs["Fila de Scorecards (PnL, APR, Drawdown, Trades, vs HODL)"]
        Chart["TradingView Lightweight Chart + Price Lines (Grilla) + Markers (Trades)"]
        EquityCurve["Subgráfico Curva de Capital vs HODL"]
        TradesTable["Tabla de Transacciones Auditables"]
    end

    subgraph Backend["FastAPI Backend"]
        Endpoint["POST /api/v1/backtest/grid"]
        Engine["GridBacktestService (Vectorizado con NumPy)"]
    end

    subgraph Database["TimescaleDB Hypertable"]
        KlinesDB["klines (1m / 5m con compresión columnar)"]
    end

    Form -->|"Parámetros del Backtest"| Endpoint
    Endpoint --> Engine
    Engine -->|"Query rápida de velas por fecha"| KlinesDB
    KlinesDB -->|"Arrays OHLCV"| Engine
    Engine -->|"Simulación en < 150 ms"| Endpoint
    Endpoint -->|"Resultados JSON completos"| UI
    UI --> KPIs
    UI --> Chart
    UI --> EquityCurve
    UI --> TradesTable
```

---

## 4. Cambios Propuestos en el Código

### Backend (Python / FastAPI / NumPy)

#### [NEW] `backend/app/schemas/backtest.py`
* **`GridBacktestRequest`**:
  * `symbol: str = "BTCUSDT"`
  * `exchange: str = "bybit"`
  * `category: str = "linear"`
  * `interval: str = "1"` (1m, 5m, 15m, 1h)
  * `start_date: datetime`
  * `end_date: datetime`
  * `min_price: float`
  * `max_price: float`
  * `grid_levels: int` (ej. 20 a 100)
  * `grid_type: str = "arithmetic"` ('arithmetic' | 'geometric')
  * `usd_balance: float = 1000.0`
  * `maker_fee: float = 0.0002` (0.02% por defecto)
  * `taker_fee: float = 0.00055` (0.055% por defecto)
* **`GridBacktestResponse`**:
  * Métricas resumidas (`summary`):
    * `initial_balance`, `final_balance`, `total_net_profit`, `total_net_profit_pct`
    * `grid_realized_profit`, `floating_pnl`, `hodl_profit`, `hodl_profit_pct`
    * `alpha_vs_hodl_pct`, `apr_pct`, `max_drawdown_pct`, `win_rate_pct`
    * `total_trades`, `buy_trades`, `sell_trades`, `total_fees`
  * `grid_levels`: Lista de precios de la grilla para pintar en el gráfico.
  * `trades`: Lista de transacciones (timestamp, tipo, precio, cantidad, comisión, pnl, acumulado).
  * `equity_curve`: Serie de tiempo para graficar la evolución del capital vs HODL.

#### [NEW] `backend/app/services/grid_backtest_service.py`
* Motor de simulación optimizado con NumPy y estructuras de datos indexadas.
* Lee las velas directamente de `klines` (grano 1m o 5m) para el rango de fechas indicado.
* Ejecuta el ciclo de órdenes de compra/venta respetando la microestructura de precios de cada vela (`high_price`, `low_price`).
* Tiempo de ejecución esperado: **< 150 milisegundos para 500,000 velas**.

#### [NEW] `backend/app/api/v1/endpoints/backtest.py`
* Endpoint `POST /api/v1/backtest/grid`.
* Valida parámetros (ej. `min_price < max_price`, `grid_levels >= 2`, separación de grilla > comisión).
* Retorna la respuesta completa para alimentar los gráficos y tablas del frontend.

#### [MODIFY] `backend/app/api/v1/router.py`
* Registrar el nuevo router:
  ```python
  from app.api.v1.endpoints import backtest
  api_router.include_router(backtest.router, prefix="/backtest", tags=["Backtesting"])
  ```

---

### Frontend (React / TypeScript / Lightweight Charts)

#### [MODIFY] `frontend/src/types/index.ts`
* Añadir `'backtest'` a `ActiveTabMode`:
  ```typescript
  export type ActiveTabMode = 'chart' | 'compare' | 'scanner' | 'dividends' | 'backtest';
  ```
* Declarar las interfaces TypeScript correspondientes a `GridBacktestRequest`, `GridBacktestResponse`, `GridTradeItem`, `GridEquityPoint`.

#### [MODIFY] `frontend/src/services/api.ts`
* Añadir la función `runGridBacktest(params: GridBacktestRequest): Promise<GridBacktestResponse>`.

#### [NEW] `frontend/src/components/backtest/GridBacktestPage.tsx`
* Componente principal de la pestaña de Backtest:
  * **Sidebar Izquierdo**: Configuración interactiva de la grilla (inputs numéricos, selector de fechas con presets rápidos 7D/30D/90D/1Y, toggle Aritmética/Geométrica, botón "Ejecutar").
  * **Cabecera de KPIs**: Tarjetas con gradientes para PnL Total, Grid Profit, Floating PnL, vs HODL, APR, Drawdown y Comisiones.
  * **Gráfico de Velas con Grilla y Trades**:
    * Utiliza `TradingView Lightweight Charts`.
    * Renderiza líneas de precio horizontales (`createPriceLine`) para los niveles de la grilla con estilo discontinuo.
    * Renderiza marcadores (`setMarkers`) en las velas con flechas verdes (compras) y rojas (ventas).
  * **Subgráfico de Curva de Capital (Equity Curve)**:
    * Curva de balance total de la estrategia frente a la curva del HODL.
  * **Tabla de Transacciones Auditables**:
    * Listado ordenado por tiempo de cada orden ejecutada con badges de tipo, precio, comisión y ganancia acumulada.

#### [MODIFY] `frontend/src/components/common/TopBar.tsx`
* Añadir el botón de navegación **"Backtest"** con un icono de Lucide (`Activity` o `PlaySquare`).

#### [MODIFY] `frontend/src/App.tsx`
* Renderizar `<GridBacktestPage />` cuando `activeTab === 'backtest'`.

---

## 5. Plan de Verificación

### Pruebas Automatizadas
1. **Validación Matemática del Algoritmo**:
   * Test unitario con velas sintéticas conocidas (ej. oscilación sinusoidal fija entre 80k y 90k) para verificar que el número de trades, el beneficio y las comisiones coinciden al céntimo.
2. **Prueba de Rendimiento de Inferencia**:
   * Ejecutar la simulación sobre 1 año entero de velas de 1m (~525,000 registros) y verificar que responde en menos de 300 ms.

### Verificación Manual en la Interfaz
1. Cambiar a la pestaña **Backtest**.
2. Configurar una grilla en BTCUSDT (ej. Rango 80,000 - 95,000, 30 niveles, 30 días, capital $1,000).
3. Hacer clic en "Ejecutar Backtest".
4. Verificar que:
   * Los KPIs se actualizan de inmediato con beneficios, APR y comparativa vs HODL.
   * El gráfico muestra las velas, las líneas horizontales de la grilla y los triángulos de Buy/Sell en los puntos exactos de cruce.
   * La curva de capital muestra el crecimiento del balance a lo largo del tiempo.
   * La tabla de transacciones detalla cada una de las órdenes ejecutadas.
