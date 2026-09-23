# Comparador de Tasas de Fondeo y Visualización de Gráficos

Documentación del módulo de **Comparador de Tasas de Fondeo** (`FundingComparator.tsx`) y las convenciones visuales de gráficos institucionales (TradingView Lightweight Charts).

---

## 1. Línea de Origen (Zero Baseline) y Optimización del Eje Y

En el análisis cuantitativo de derivados perpetuos, la tasa cero (`0.0000%`) representa el umbral neutro donde:
- **Tasa Positiva**: Las posiciones largas pagan financiamiento a las posiciones cortas.
- **Tasa Negativa**: Las posiciones cortas pagan financiamiento a las posiciones largas.

### Convenciones Visuales Aplicadas
1. **Color y Estilo de la Línea**:
   - Color: **`#64748b`** (Slate-500).
   - Grosor y Estilo: `lineWidth: 1`, `LineStyle.Solid`.
   - Se distingue nítidamente sobre el fondo oscuro (`#131722`) y las líneas de cuadrícula tenues (`rgba(42, 46, 57, 0.25)`), sin distraer de las curvas de mercado.
2. **Optimización del Eje Vertical Derecho (`axisLabelVisible: false`)**:
   - Se eliminó el cartelito/rectángulo gris de `0.00%` en la escala vertical.
   - **Razón UX**: Debido a que las tasas de fondeo orbitan frecuentemente cerca de cero (ej. `+0.0040%` o `0.0000%`), el cartelito de la línea base tapaba las etiquetas de precio de los activos activos. Con `axisLabelVisible: false`, el eje vertical queda limpio y las cotizaciones activas se leen sin colisiones.
3. **Ciclo de Vida Dinámico (`zeroBaselineSeriesRef`)**:
   - Al navegar entre activos con el teclado, reemplazar curvas o alternar entre `% Nominal` y `% APR`, la línea de origen se limpia y se re-ancla automáticamente a la curva viva sin generar referencias huérfanas en memoria.
4. **Sub-Panel de Fondeo Individual (`SubChartPane.tsx`)**:
   - La misma línea de horizonte sólida en `#64748b` se encuentra presente bajo el gráfico principal de velas para mantener coherencia en toda la plataforma.

---

## 2. Superposición de Curvas y Paleta de Colores por Exchange

El comparador permite superponer curvas de diferentes exchanges para análisis de arbitraje y divergencia de fondeo:

- **Bybit**: Curva principal en color ámbar/dorado (`#f59e0b`).
- **BingX**: Curva principal en color azul eléctrico (`#2563eb` / `#3b82f6`).
- **Activos adicionales**: Si se agregan más de dos curvas, el sistema asigna automáticamente una paleta de colores distintivos (violeta, esmeralda, cian, rosa) para una fácil diferenciación visual.
- **Marcadores de Fin de Semana**: Puntos sutiles en las barras que corresponden a sábados y domingos UTC, útiles para evaluar el comportamiento del fondeo cuando los mercados de TradFi (Wall Street) están cerrados.

---

## 3. Estado de Contratos en BingX (`status: 1` vs `status: 25`)

Al sincronizar activos de BingX, el sistema clasifica automáticamente los instrumentos:

| Código de Estado | Etiqueta en Sistema | Descripción en BingX | Disponibilidad en OpenAPI |
| :--- | :--- | :--- | :--- |
| **`status: 1`** | `Trading` | Activo negociable normalmente (ej. `BTC`, `ETH`, `TSLA`, `NVDA`, `AAPL`). | **Disponible**: Se sincroniza todo el historial de fondeo sin restricciones. |
| **`status: 25`** | `Paused` | Contrato pausado/suspendido temporalmente por BingX para trading perpetuo (ej. `ADSK`, `RACE`, `MS`, materias primas). | **Bloqueado por BingX con error 109415**: La API pública rechaza consultas mientras el activo esté en pausa. El backend emite un aviso informativo sin interrumpir el proceso. |

---

## 4. Atajos y Experiencia de Usuario (Pro Trader UX)

- **Reemplazo con 1 Clic**: Al hacer clic en un activo de la Watchlist, se muestra en pantalla reemplazando el anterior para un screening visual rápido.
- **Superponer con Ctrl + Clic**: Para superponer curvas rápidamente, mantén presionado `Ctrl` (o `Cmd` en Mac) y haz clic en los activos deseados.
- **Arrastrar y Soltar (Drag & Drop)**: Arrastra cualquier tarjeta desde la Watchlist hacia el área del gráfico para agregarlo a la comparativa.
- **Navegación con Flechas**: Usa `↑` y `↓` en el teclado para recorrer los activos de la Watchlist uno a uno suavemente.
- **Botón Deshacer/Restaurar**: Si tienes una comparativa compleja de 3 o más activos y haces clic por error en uno solo, aparece un botón temporal `[↩ Restaurar Comparativa (N)]` para recuperar tu vista anterior con un solo clic.
