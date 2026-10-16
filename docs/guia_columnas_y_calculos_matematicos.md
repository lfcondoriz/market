# Guía Completa de Métricas, Columnas y Fórmulas Matemáticas

Este documento detalla el significado conceptual, la formulación matemática exacta y la toma de decisiones prácticas para cada una de las columnas presentes en los módulos **Funding Scanner** y **Arbitraje Delta-Neutral QF**.

---

## 1. Arquitectura General del Motor Cuantitativo

```mermaid
flowchart TD
    subgraph Ingestion ["1. Datos Crudos (Exchanges & PostgreSQL)"]
        WS["Tickers WS & Settlement (BingX / Bybit)"]
        DB["Histórico Real de Funding (PostgreSQL)"]
        QF["Precios Bid/Ask Spot en Vivo (Quantfury)"]
    end

    subgraph Analytics ["2. Motor Estadístico & Microestructura"]
        MED["Medianas Continuas (7D & 30D)\nPERCENTILE_CONT(0.5)"]
        DEC["Decay Ratio & Tendencia\n(TWAP 24h / Mediana 7D)"]
        CQS["Carry Quality Score (CQS)\n(Puntuación 0 - 100)"]
        BE["Horas / Cortes a Break-even\n(Amortización de Fricción)"]
    end

    subgraph Views ["3. Módulos de Visualización"]
        SCANNER["Funding Scanner\n(28 Columnas Personalizables)"]
        ARB["Arbitraje QF\n(Delta-Neutral Sniping & Carry)"]
    end

    Ingestion --> Analytics
    Analytics --> Views
```

---

## 2. Funding Scanner: Glosario de Columnas (28 Columnas)

Las columnas del Screener están organizadas en 5 grupos dentro del modal **Personalizar Columnas del Screener**.

---

### Grupo 1: Identificación y Precio (`price`)

#### 1. Símbolo (`symbol`)
- **Significado**: Ticker unificado del contrato perpetuo y su categoría de mercado (Cripto, Acción estadounidense, ETF o Commodity).
- **Alineación**: **Izquierda (Left)**.
- **Utilidad**: Identificar rápidamente el activo base y acceder con un clic a su gráfico o lista de seguimiento.

#### 2. Exchange (`exchange`)
- **Significado**: Plataforma de derivados donde cotiza el contrato perpetuo (`BingX` o `Bybit`).
- **Alineación**: **Centrado (Center)**.
- **Utilidad**: Identificar la fuente de liquidez y comisiones operativas.

#### 3. Precio (`last_price`)
- **Significado**: Último precio de cotización ejecutado en tiempo real ($P_{\text{last}}$). Si el mercado tradicional (acciones/ETFs) está fuera de horario, muestra de forma persistente el último precio oficial de cierre ($P_{\text{close}}$) guardado en PostgreSQL con el indicador visual `🌙 Cerrado`.
- **Alineación**: **Derecha (Right)** (formato monoespaciado).
- **Fórmula**:
  $$P = \begin{cases} P_{\text{live\_ticker}} & \text{si el mercado está abierto} \\ P_{\text{last\_db\_close}} & \text{si el mercado está cerrado / noche / fin de semana} \end{cases}$$

#### 4. Cambio 24h (`price_24h_pct`)
- **Significado**: Variación porcentual del precio del activo en las últimas 24 horas.
- **Alineación**: **Derecha (Right)**.
- **Fórmula Matemática**:
  $$\Delta P_{24h} (\%) = \left( \frac{P_{\text{actual}} - P_{24h\text{ atrás}}}{P_{24h\text{ atrás}}} \right) \times 100$$
- **Decisión**: Evaluar si el activo está en tendencia parabólica o consolidación.

---

### Grupo 2: Fondeo en Vivo y Liquidado (`funding`)

#### 5. Tasa en Vivo (WS) (`live_rate`)
- **Significado**: Tasa estimada en tiempo real que se cobrará o pagará en el próximo corte de liquidación, transmitida por WebSocket. Muestra también su tasa anualizada simple estimada (APR en vivo).
- **Alineación**: **Derecha (Right)**.
- **Fórmulas Matemáticas**:
  - **Tasa porcentual por intervalo**:
    $$F_{\text{live}} (\%) = F_{\text{raw}} \times 100$$
  - **Pagos por día** ($N_{\text{día}}$ según el intervalo de liquidación del activo):
    $$N_{\text{día}} = \frac{1440}{\text{Intervalo en minutos}} \quad \left(\text{ej. } \frac{1440}{480} = 3 \text{ pagos/día para 8h; } 6 \text{ para 4h; } 24 \text{ para 1h}\right)$$
  - **APR Anualizado en Vivo**:
    $$\text{APR}_{\text{live}} (\%) = F_{\text{live}} (\%) \times N_{\text{día}} \times 365$$

#### 6. Última Ejecutada (8H) (`settled_rate`)
- **Significado**: Tasa oficial que fue cerrada, ejecutada y debitada/acreditada en el último corte de financiación completado.
- **Alineación**: **Derecha (Right)**.
- **Fórmula Matemática**:
  $$\text{APR}_{\text{settled}} (\%) = F_{\text{settled}} (\%) \times N_{\text{día}} \times 365$$
- **Decisión**: Comparar la tasa en vivo vs. la última liquidada para verificar si el funding está subiendo o bajando de cara al siguiente corte.

---

### Grupo 3: Calidad, Consistencia y Riesgo (`quality`)

#### 7. Score Calidad Carry (0-100) (`carry_score`)
- **Significado**: **Puntuación cuantitativa sintética (CQS)** diseñada para clasificar los activos más seguros y rentables para estrategias de carry. Evalúa consistencia de signo, ratio 7D vs 30D y penaliza severamente activos erráticos o en reversión.
- **Alineación**: **Derecha (Right)**.
- **Fórmula Matemática**:
  $$\text{CQS} = \min\left(100, \; \max\left(0, \; S_{\text{consistencia}} + S_{\text{estabilidad}} - P_{\text{reversión}}\right)\right)$$
  Donde:
  - **Componente de Persistencia** ($S_{\text{consistencia}}$): Si $\% \text{Positivos} \ge 80\%$, aporta hasta 40 puntos.
  - **Componente de Tasa 7D vs 30D** ($S_{\text{estabilidad}}$): Relación entre $\text{Mediana}_{7d}$ y $\text{Mediana}_{30d}$. Aporta hasta 40 puntos.
  - **Componente de Amortización** (hasta 20 puntos según bajo tiempo a break-even).
  - **Penalización por Reversión** ($P_{\text{reversión}}$): Si el signo actual contradice la mediana o la persistencia es $<70\%$, se descuentan 50 a 80 puntos (llegando a 0.0 en trampas como OUST).

#### 8. Tendencia Fondeo (`funding_trend`)
- **Significado**: Clasificación de la microestructura reciente del funding comparando la velocidad de las últimas 24 horas frente a la mediana de 7 días.
- **Alineación**: **Centrado (Center)**.
- **Fórmula Matemática (Decay Ratio)**:
  $$\text{Decay Ratio} = \frac{\overline{F}_{24h}}{\text{Mediana}_{7d}}$$
- **Estados**:
  - 🟢 **`ACCELERATING`** ($\text{Ratio} > 1.30$): La tasa está subiendo con fuerza (momentum comprador extremo).
  - 🔵 **`STEADY`** ($0.65 \le \text{Ratio} \le 1.30$): Tasa sólida, predecible y balanceada. Ideal para carry de varios días.
  - 🟠 **`DECAYING`** ($\text{Ratio} < 0.65$): La tasa se está desinflando rápidamente. El carry se está apagando.
  - 🔴 **`REVERSAL_RISK`**: $\% \text{Positivos} < 75\%$ o la tasa en vivo cambió de signo respecto a la mediana de 7 días.

#### 9. Mediana 7D (%) (`median_7d`)
- **Significado**: Mediana estadística continua del funding rate en los últimos 7 días.
- **Alineación**: **Derecha (Right)**.
- **Fórmula Matemática (PostgreSQL)**:
  $$\text{Mediana}_{7d} = \text{PERCENTILE\_CONT}(0.5) \text{ WITHIN GROUP } (\text{ORDER BY } F_i) \quad \forall \; t_i \ge (t_{\text{actual}} - 7\text{ días})$$
- **Por qué supera a la media**: La media se distorsiona si hubo un pico aislado de liquidación de $+0.50\%$. La mediana refleja la tasa exacta que el activo pagó el 50% de las veces.

#### 10. % Cobros Positivos (`pos_ratio`)
- **Significado**: Porcentaje de intervalos históricos en los que la tasa de financiación fue $> 0$ (los compradores pagaron a los vendedores).
- **Alineación**: **Derecha (Right)**.
- **Fórmula Matemática**:
  $$\% \text{Positivos} = \left( \frac{N_{\text{cobros } F > 0}}{N_{\text{cobros totales}}} \right) \times 100$$
- **Regla Cuantitativa**: Buscar activos con consistencia $\ge 85\%$. Si es $<75\%$, existe alto riesgo de que la tasa se vuelva negativa y el trader deba pagar.

#### 11. Antigüedad (Días) (`history_days`)
- **Significado**: Días de historial continuo almacenados en la base de datos desde el primer registro hasta el último.
- **Alineación**: **Centrado (Center)**.
- **Fórmula**:
  $$T_{\text{días}} = \frac{t_{\text{último}} - t_{\text{primer\_registro}}}{86400 \text{ segundos}}$$
- **Insignias de Madurez**:
  - `Maduro`: $T_{\text{días}} \ge 90$ días (comportamiento validado en diferentes ciclos de mercado).
  - `Medio`: $30 \le T_{\text{días}} < 90$ días.
  - `Nuevo`: $T_{\text{días}} < 30$ días (posible falta de liquidez o distorsión post-listado).

#### 12. Estabilidad Sharpe (`stability_score`)
- **Significado**: Ratio Sharpe adaptado al funding: cociente entre el rendimiento medio y su volatilidad histórica.
- **Alineación**: **Derecha (Right)**.
- **Fórmula Matemática**:
  $$\text{Sharpe}_{\text{funding}} = \frac{\mu_F}{\sigma_F} = \frac{\frac{1}{N} \sum_{i=1}^N F_i}{\sqrt{\frac{1}{N-1} \sum_{i=1}^N (F_i - \mu_F)^2}}$$
- **Decisión**: Un valor $\ge 0.50$ indica tasas estables y predecibles. Un valor negativo o muy bajo indica saltos erráticos.

#### 13. Días Break-Even (`break_even_days`)
- **Significado**: Cantidad de días continuos de cobro de fondeo necesarios para recuperar una comisión típica de trading del 0.10% (0.05% apertura + 0.05% cierre).
- **Alineación**: **Derecha (Right)**.
- **Fórmula Matemática**:
  $$\text{Días BE} = \frac{0.10\%}{F_{\text{live}} (\%) \times N_{\text{día}}}$$

#### 14. Horas Break-Even (`breakeven_hours`)
- **Significado**: Horas exactas requeridas para cubrir el 0.10% de comisión tomando en cuenta la periodicidad de pago del activo (8h, 4h o 1h).
- **Alineación**: **Derecha (Right)**.
- **Fórmula Matemática**:
  $$\text{Horas BE} = \left( \frac{0.10\%}{|F_{\text{live}} (\%)]} \right) \times \left( \frac{\text{Intervalo en minutos}}{60} \right)$$
- **Decisión**: Si planeas mantener la posición solo 24 horas, descarta cualquier activo cuyo Break-Even sea mayor a 24 horas.

---

### Grupo 4: Volumen y Open Interest (`liquidity`)

#### 15. Volumen 24h USDT (`turnover_24h`)
- **Significado**: Monto total negociado en contratos de futuros en las últimas 24 horas expresado en USDT.
- **Alineación**: **Derecha (Right)**.
- **Fórmula**: $\text{Turnover} = \sum (\text{Precio}_i \times \text{Cantidad}_i)$.

#### 16. Volumen 24h Moneda (`volume_24h`)
- **Significado**: Cantidad física de contratos o unidades del activo base negociadas en las últimas 24 horas.
- **Alineación**: **Derecha (Right)**.

#### 17. Open Interest USDT (`open_interest_value`)
- **Significado**: Valor nominal total en USDT de todas las posiciones abiertas activas (longs y shorts) en el exchange.
- **Alineación**: **Derecha (Right)**.
- **Fórmula**: $\text{OI}_{\text{USD}} = \text{Contratos Abiertos} \times P_{\text{mark}}$.

#### 18. Ratio OI / Volumen (`oi_vol_ratio`)
- **Significado**: Proporción entre el capital apalancado abierto y el volumen negociado diario.
- **Alineación**: **Derecha (Right)**.
- **Fórmula Matemática**:
  $$\text{Ratio OI/Vol} = \frac{\text{Open Interest Value (USDT)}}{\text{Turnover 24h (USDT)}}$$
- **Decisión**: Un ratio $> 2.0x$ indica sobreapalancamiento en el mercado (riesgo elevado de cascada de liquidaciones que alteren drásticamente el funding).

---

### Grupo 5: Histórico Real Acumulado PostgreSQL (`historical`)

Todas estas columnas son agregaciones SQL directas sobre la tabla `funding_rates`:

| Columna | ID | Fórmula Matemática | Unidad |
| :--- | :--- | :--- | :---: |
| **Suma Real 30D** | `sum_30d` | $\sum_{t_i \ge t - 30d} F_i\%$ | % acumulado |
| **Suma Real 180D** | `sum_180d` | $\sum_{t_i \ge t - 180d} F_i\%$ | % acumulado |
| **Suma Real 1A** | `sum_1y` | $\sum_{t_i \ge t - 365d} F_i\%$ | % acumulado |
| **Suma Total** | `sum_total` | $\sum_{\text{todo el historial}} F_i\%$ | % acumulado |
| **Promedio 30D** | `avg_30d` | $\frac{1}{N_{30d}} \sum F_i\%$ y $\text{APR} = \overline{F} \times N_{\text{día}} \times 365$ | % / corte + APR |
| **Promedio 180D** | `avg_180d` | $\frac{1}{N_{180d}} \sum F_i\%$ y $\text{APR} = \overline{F} \times N_{\text{día}} \times 365$ | % / corte + APR |
| **Promedio 1A** | `avg_1y` | $\frac{1}{N_{1y}} \sum F_i\%$ y $\text{APR} = \overline{F} \times N_{\text{día}} \times 365$ | % / corte + APR |
| **Promedio Total**| `avg_total` | $\frac{1}{N_{\text{total}}} \sum F_i\%$ y $\text{APR} = \overline{F} \times N_{\text{día}} \times 365$ | % / corte + APR |

#### 27. Sentimiento / Condición (`status`)
- **Significado**: Dirección neta del sesgo de mercado:
  - 🟢 **Longs pagan**: $F > +0.002\%$ (mercado predominantemente alcista / especuladores comprados).
  - 🔴 **Shorts pagan**: $F < -0.002\%$ (mercado bajista / especuladores vendidos).
  - ⚪ **Neutro**: $-0.002\% \le F \le +0.002\%$.

#### 28. Acciones (`actions`)
- **Significado**: Botones para abrir el gráfico de velas en vivo o enviar el activo al comparador multi-serie.

---

## 3. Pestaña Arbitraje QF: Glosario de Columnas y Mecánica Delta-Neutral

La pestaña de arbitraje explota el diferencial entre el **cobro de funding fee en exchanges de derivados (BingX / Bybit)** y la **cobertura simétrica en Quantfury (0% comisiones spot)**, eliminando por completo el riesgo de precio (Delta-Neutral).

```mermaid
sequenceDiagram
    autonumber
    actor Trader as Operador
    participant Perp as Exchange Perp (BingX/Bybit)
    participant QF as Quantfury Spot
    
    Note over Trader, QF: Si Funding > 0 (Longs pagan a Shorts)
    Trader->>Perp: Vende en Corto (Short Perp @ Bid)
    Trader->>QF: Compra Spot (Long QF @ Ask)
    Note over Perp, QF: Delta = +1 - 1 = 0 (Inmune a subidas o caídas de precio)
    Perp-->>Trader: Liquida corte de funding (+0.08% cobro directo)
    Trader->>Perp: Cierra Corto (Buy @ Ask)
    Trader->>QF: Vende Spot (Sell @ Bid)
    Note over Trader: Ganancia Neta = Funding cobrado - Spreads de entrada/salida - Fees exchange
```

---

### Columnas de la Tabla de Arbitraje

#### 1. Activo / Exchanges
- Muestra el símbolo base, nombre y contratos exactos emparejados (ej. `BNG MCD-USDT` vs `QF MCD/USDT`).

#### 2. Estrategia y Dirección
- **Fórmula de Selección**:
  $$\text{Dirección} = \begin{cases} \text{Short Perp / Long QF} & \text{si } F_{\text{raw}} \ge 0 \quad (\text{cobramos funding por estar Short}) \\ \text{Long Perp / Short QF} & \text{si } F_{\text{raw}} < 0 \quad (\text{cobramos funding por estar Long}) \end{cases}$$

#### 3. Funding Rate, Countdown y Tendencia
- Muestra la tasa del ciclo actual, cuenta regresiva al corte ($t_{\text{settle}} - t_{\text{actual}}$) y el pill de microestructura (`🟢 Acelerando`, `🔵 Estable`, etc.).
- Con el botón **"Ver Salud Carry"**, despliega la **Mediana 7D** real debajo de la tasa.

#### 4. Perp (Bid / Ask) y 5. Quantfury (Bid / Ask)
- Libros de órdenes en vivo:
  - $\text{Bid}_{\text{perp}}, \text{Ask}_{\text{perp}}$: Precios en BingX o Bybit.
  - $\text{Bid}_{\text{qf}}, \text{Ask}_{\text{qf}}$: Precios en Quantfury (sin comisión de ejecución).

#### 6. Spread Entrada y Spread Salida (Columnas In/Out)
- **Spread de Entrada** ($S_{\text{in}}$):
  $$S_{\text{in}} = \begin{cases} \text{Bid}_{\text{perp}} - \text{Ask}_{\text{qf}} & \text{si Short Perp / Long QF} \\ \text{Bid}_{\text{qf}} - \text{Ask}_{\text{perp}} & \text{si Long Perp / Short QF} \end{cases}$$
- **Spread de Salida** ($S_{\text{out}}$):
  $$S_{\text{out}} = \begin{cases} \text{Bid}_{\text{qf}} - \text{Ask}_{\text{perp}} & \text{si Short Perp / Long QF} \\ \text{Bid}_{\text{perp}} - \text{Ask}_{\text{qf}} & \text{si Long Perp / Short QF} \end{cases}$$

#### 7. Spread Total
- Fricción total de spread para entrar y salir del arbitraje:
  $$S_{\text{total}} = S_{\text{in}} + S_{\text{out}}$$
  $$S_{\text{total}} (\%) = \left( \frac{S_{\text{total}}}{P_{\text{ref}}} \right) \times 100$$
  *(Donde $P_{\text{ref}}$ es el precio de entrada del contrato).*

#### 8. Comisión RT (Round-Trip)
- Costo total de comisiones del exchange (Quantfury tiene 0%):
  $$\text{Fee}_{\text{side}} = \text{Fee}_{\text{base}} \times \left( 1 - \frac{\text{Descuento Referido}\%}{100} \right)$$
  $$\text{Fee}_{\text{total}} (\$) = -2 \times \text{Fee}_{\text{side}} \times P_{\text{ref}}$$
  *(Ej. con 45% de descuento sobre 0.05% Taker, $\text{Fee}_{\text{side}} = 0.0275\%$; ida y vuelta = $0.055\%$).*

#### 9. + Funding Bruto (1C)
- Cobro en dólares por unidad de activo en 1 corte de financiación:
  $$F_{1c} (\$) = P_{\text{ref}} \times |F_{\text{raw}}|$$

#### 10. Ganancia 1 Ciclo (8h Sniping)
- Resultado neto exacto por unidad si se abre justo antes del corte y se cierra tras cobrarlo:
  $$\text{Net}_{1c} (\$) = F_{1c} + S_{\text{total}} + \text{Fee}_{\text{total}}$$
  $$\text{Net}_{1c} (\%) = \left( \frac{\text{Net}_{1c}}{P_{\text{ref}}} \right) \times 100$$

#### 11. Ganancia 3 Ciclos (24h Carry)
- Resultado neto exacto si la posición se mantiene durante 24 horas completas (3 pagos de 8h):
  $$\text{Net}_{3c} (\$) = (3 \times F_{1c}) + S_{\text{total}} + \text{Fee}_{\text{total}}$$
  $$\text{Net}_{3c} (\%) = \left( \frac{\text{Net}_{3c}}{P_{\text{ref}}} \right) \times 100$$

#### 12. Retorno Total en Cuenta ($) y Retorno Proyectado 24h (Proy)
- **Unidades operadas con el capital asignado** ($C_{\text{USD}}$):
  $$\text{Unidades} = \frac{C_{\text{USD}}}{P_{\text{ref}}}$$
- **Retorno 1 Ciclo**: $\text{Total Net}_{1c} = \text{Unidades} \times \text{Net}_{1c}$.
- **Retorno 3 Ciclos**: $\text{Total Net}_{3c} = \text{Unidades} \times \text{Net}_{3c}$.
- **Retorno Proyectado Cuantitativo a 24h (`Proy`)**:
  Si la tasa se está desinflando o tiene riesgo de reversión, multiplicar la tasa actual por 3 sobreestima la ganancia. El sistema calcula una proyección conservadora realista:
  $$\text{Tasa Proyectada}_{3c} = |F_{\text{actual}}| + 2 \times |\text{Mediana}_{7d}|$$
  $$\text{Total Proy}_{3c} (\$) = \text{Unidades} \times \left( \left(P_{\text{ref}} \times \text{Tasa Proyectada}_{3c}\right) + S_{\text{total}} + \text{Fee}_{\text{total}} \right)$$
  *(Si el activo tiene `Riesgo Reversión`, el sistema proyecta solo 1 corte para no asumir riesgo de cambio de signo).*

#### 13. Break-Even (Cortes)
- Número mínimo de pagos de funding necesarios para amortizar completamente los spreads y comisiones de entrada y salida:
  $$\text{Cortes BE} = \frac{-(S_{\text{total}} + \text{Fee}_{\text{total}})}{F_{1c}}$$
  - Si es $\le 1.0$: La posición entra en **ganancia neta en el primer corte** (oportunidad de sniping inmediato).
  - Si es $\le 3.0$: Requiere mantener la posición un día para absorber fricciones.
  - Si es $> 3.0$: Requiere varios días; solo recomendada si el activo tiene un CQS Score alto y tendencia `STEADY`.

---

## 4. Matriz Rápida de Decisión

| Objetivo del Operador | Qué Columnas Mirar en Funding Scanner | Qué Buscar en Arbitraje QF |
| :--- | :--- | :--- |
| **Sniping (Entrar y salir en 1 hora)** | `live_rate`, `funding_interval`, `breakeven_hours` $< 8$h | `Ganancia 1C` $> 0$, `Break-Even` $\le 1.0$ corte |
| **Carry Diario (Mantener 24 a 72 horas)** | `carry_score` $> 70$, `funding_trend` (`STEADY` o `ACCELERATING`), `pos_ratio` $> 85\%$ | `Ganancia 3C` $> 0$, `Proy 24h` positivo, `Break-Even` $\le 2$ cortes |
| **Carry Semanal (Estrategia Institucional)** | `median_7d` $> 0.05\%$, `stability_score` $> 0.5$, `history_days` $\ge 90$d (`Maduro`) | `Mediana 7D` consistente con la tasa actual, sin riesgo de reversión |
| **Filtro Anti-Trampas (Evitar casos tipo OUST)** | Descartar si `carry_score` $< 40$ o `funding_trend` = `REVERSAL_RISK` | No abrir posición si la tasa actual es positiva pero `Mediana 7D` es negativa |
