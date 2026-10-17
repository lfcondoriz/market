# Market Terminal Frontend

Frontend interactivo estilo **TradingView** desarrollado con **React 19**, **TypeScript**, **Vite** y **Lightweight Charts v5**.

---

## 🚀 Inicio Rápido

### 1. Instalar dependencias
```bash
npm install
```

### 2. Iniciar servidor de desarrollo
```bash
npm run dev
```

Por defecto, la aplicación estará disponible en `http://localhost:5173`.

### 3. Compilar para producción
```bash
npm run build
```

---

## ⚙️ Configuración de Conexión

Por defecto, el frontend se comunica con la API en `http://localhost:8000/api/v1`.

Si necesitas personalizar la URL del backend, crea un archivo `.env` en `frontend/`:

```env
VITE_API_URL=http://localhost:8000/api/v1
```

---

## 🎯 Características Implementadas

- **Gráficos de Velas Japonesas (TradingView Lightweight Charts)**:
  - Velas OHLCV con colores institucionales (verde esmeralda / rojo carmesí).
  - Histograma de volumen integrado en el fondo.
  - Leyenda flotante interactiva con Open, High, Low, Close, Volume y variación %.
  - Subpanel inferior sincronizado de **Funding Rates** históricos y línea de horizonte cero (`#64748b`).
- **Barra de Temporalidades**: `1m`, `5m`, `15m`, `1h`, `4h`, `1D`, `1W`.
- **Buscador Rápido de Símbolos**: Modal con búsqueda en tiempo real, badge de estado (`Trading` / `Paused`) y navegación por teclado.
- **Watchlist Lateral**: Filtros por activos (`Crypto`, `Stocks`, `Todos`) con cambio de par instantáneo.
- **Funding Scanner Institucional**:
  - Screener multiactivo con ordenamiento por APR, tasas a 8h, 24h, 72h y 7d.
  - Métricas cuantitativas avanzadas: Decay Ratio, Volatilidad, Downside Deviation y Carry Quality Score.
- **Módulo de Arbitraje Delta-Neutral (`ArbitragePage`)**:
  - Cobertura cruzada: **Quantfury Spot (0% comisiones)** vs **BingX / Bybit (Perpetuos)**.
  - Identificación automática de sentido: Régimen A (Short Perp + Long Spot) vs Régimen B (Long Perp + Short Spot).
  - Cálculo en vivo de retorno neto por $10k USD, horas de breakeven de comisiones y badges de viabilidad.
  - Identidad visual oficial por plataforma: Bybit (`#F6A600`), BingX (`#0047FF`), Quantfury (`#61CBC1`).
- **Módulo de Arbitraje de Dividendos & Ex-Dates (`DividendCalendar`)**:
  - Calendario institucional de dividendos de Wall Street cruzados con derivados perpetuos.
  - Inspector de activo con cálculo de dividend drop, rendimiento proyectado y alerta de dislocación de base negativa.
- **Motor de Backtesting de Grilla (`GridBacktest`)**:
  - Simulación de estrategias de Grid Trading sobre datos históricos atómicos (grillas aritméticas y geométricas).
  - Descomposición financiera rigurosa: Grid Profit realizado, PnL flotante y comparativa Alpha vs HODL.
