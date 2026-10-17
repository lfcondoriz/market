# 📘 Estrategia 01: Arbitraje Delta-Neutral de Funding Fee (Quantfury vs BingX / Bybit)

Esta es la especificación canónica y matemática de la estrategia central de arbitraje de la plataforma: **capturar el flujo de caja periódico de la Tasa de Fondeo (*Funding Rate*) neutralizando al 100% el riesgo del movimiento de precios del activo mediante cobertura simultánea**.

---

## 1. Resumen Ejecutivo y Tesis Cuantitativa

### La Asimetría Estructural de Costes
Para que un arbitraje de carry sea rentable en finanzas, la tasa cobrada debe superar con holgura todos los costes de transacción (spreads de compra/venta, comisiones de apertura y comisiones de cierre). La mayoría de los traders minoristas fracasan al arbitrar entre exchanges tradicionales de cripto porque pagan comisiones dobles de entrada y salida en ambas plataformas (taker fee en Exchange A + taker fee en Exchange B $\approx 0.16\% - 0.24\%$), lo cual destruye la ganancia del funding rate.

Esta estrategia explota una **asimetría estructural de mercado**:
1. **Quantfury (QF) como Pierna de Cobertura Spot:**
   - **0.00% de comisiones** de trading tanto en la apertura como en el cierre.
   - Cotizaciones a precios spot reales directos de los libros interbancarios / bolsas primarias (NYSE, NASDAQ, Binance Spot).
   - Sin costos de préstamo nocturno (*borrow fees*) en activos spot / acciones sin apalancamiento negativo.
2. **BingX / Bybit como Pierna de Fondeo (Derivados Perpetuos):**
   - Contratos perpetuos con liquidación periódica de tasas de fondeo cada **8 horas** (00:00, 08:00, 16:00 UTC) o en algunos casos cada 4h/1h.
   - Con el enlace de referido configurado en la plataforma, la comisión de taker en BingX se reduce a un **$0.0275\%$ por lado ($0.055\%$ round-trip)**.

Al cruzar ambas plataformas, **solo se paga comisión en una de las dos patas**, reduciendo la fricción a más de la mitad y permitiendo extraer rentabilidades netas consistentes.

---

## 2. Mecánica Operativa Bidireccional

La estrategia es estrictamente **delta-neutral**: la exposición neta al precio del subyacente es cero en todo momento:
$$\Delta_{\text{total}} = \Delta_{\text{Perp}} + \Delta_{\text{Spot}} = 0.0$$

El sentido de entrada de cada pierna está determinado exclusivamente por el signo algebraico del Funding Rate ($FR$):

```
                        ¿Signo del Funding Rate (FR)?
                               /             \
                   FR >= 0 (Positivo)         FR < 0 (Negativo)
                   (Longs pagan a Shorts)     (Shorts pagan a Longs)
                           │                          │
                           ▼                          ▼
                 ┌───────────────────┐      ┌───────────────────┐
                 │    DIRECCIÓN A    │      │    DIRECCIÓN B    │
                 │ Short Perp BingX  │      │  Long Perp BingX  │
                 │   Long Spot QF    │      │   Short Spot QF   │
                 └───────────────────┘      └───────────────────┘
```

### Régimen A: Funding Rate Positivo ($FR \ge 0$)
* **Condición de mercado:** Los compradores apalancados pagan a los vendedores.
* **Pierna 1 (BingX / Bybit):** **SHORT Perp**. Al estar en corto, la exchange acredita el funding fee en tu balance en cada corte.
* **Pierna 2 (Quantfury):** **LONG Spot**. Compra la cantidad exacta de unidades spot al 0% de comisión para neutralizar la caída o subida del activo.
* **Efecto Neto:** Si el precio sube $10\%, ganas en QF lo que pierdes en BingX; si cae $10\%, ganas en BingX lo que pierdes en QF. El balance patrimonial queda inalterado y **cobras el flujo de caja del funding**.

### Régimen B: Funding Rate Negativo ($FR < 0$)
* **Condición de mercado:** Los vendedores apalancados pagan a los compradores.
* **Pierna 1 (BingX / Bybit):** **LONG Perp**. Al estar en largo, la exchange te paga a ti la tasa negativa.
* **Pierna 2 (Quantfury):** **SHORT Spot**. Venta en corto del subyacente en QF para neutralizar el riesgo alcista/bajista.
* **Efecto Neto:** Idéntica delta-neutralidad perfecta, capturando la tasa pagada por los shorts.

---

## 3. Formulación Matemática Rigurosa

Estas ecuaciones corresponden exactamente a la lógica computacional del motor cuantitativo [`backend/app/quant/arbitrage_calc.py`](/home/lu/proyectos/trabajo/market/backend/app/quant/arbitrage_calc.py):

### 3.1. Precio de Referencia ($P_{\text{ref}}$)
El precio de referencia para el dimensionamiento del contrato corresponde al precio de ejecución de apertura en la exchange de derivados:
$$P_{\text{ref}} = \begin{cases} \text{Bid}_{\text{Perp}} & \text{si } FR \ge 0 \quad (\text{Venta Perp}) \\ \text{Ask}_{\text{Perp}} & \text{si } FR < 0 \quad (\text{Compra Perp}) \end{cases}$$

### 3.2. Spreads Bid-Ask y Costo de Cruce de Libros
El costo de spread es la fricción provocada por cruzar la horquilla (*spread*) entre el Bid y el Ask al entrar y salir del mercado:

#### En Régimen $FR \ge 0$ (Short Perp / Long QF):
* **Spread de Entrada ($\Delta_{\text{in}}$):** Vendes Perp al Bid y compras QF al Ask:
  $$\Delta_{\text{in}} = \text{Bid}_{\text{Perp}} - \text{Ask}_{\text{QF}}$$
* **Spread de Salida ($\Delta_{\text{out}}$):** Vendes QF al Bid y recompras Perp al Ask:
  $$\Delta_{\text{out}} = \text{Bid}_{\text{QF}} - \text{Ask}_{\text{Perp}}$$

#### En Régimen $FR < 0$ (Long Perp / Short QF):
* **Spread de Entrada ($\Delta_{\text{in}}$):** Compras Perp al Ask y vendes QF al Bid:
  $$\Delta_{\text{in}} = \text{Bid}_{\text{QF}} - \text{Ask}_{\text{Perp}}$$
* **Spread de Salida ($\Delta_{\text{out}}$):** Vendes Perp al Bid y recompras QF al Ask:
  $$\Delta_{\text{out}} = \text{Bid}_{\text{Perp}} - \text{Ask}_{\text{QF}}$$

#### Spread Total Round-Trip:
$$\Delta_{\text{spread}} = \Delta_{\text{in}} + \Delta_{\text{out}}\quad (\text{en USD por unidad})$$
$$\Delta_{\text{spread, \%}} = \frac{\Delta_{\text{spread}}}{P_{\text{ref}}} \times 100$$
*(Nota: Un $\Delta_{\text{spread}}$ negativo representa un costo; un valor positivo o cercano a cero representa una ventaja de ejecución).*

---

### 3.3. Comisiones de Exchange
Quantfury no cobra comisión ($0.00\%$). En BingX o Bybit, se aplica la comisión de taker ajustada por el descuento de referido:
$$\text{Fee}_{\text{side}} = \text{Base Taker Fee} \times \left(1 - \frac{\text{Descuento \%}}{100}\right)$$
* En BingX con referido estándar ($45\%$ descuento sobre base $0.050\%$):
  $$\text{Fee}_{\text{side}} = 0.050\% \times 0.55 = \mathbf{0.0275\%}$$
* **Comisión Total Round-Trip (Apertura + Cierre):**
  $$\text{Fee}_{\text{total, \%}} = 2 \times \text{Fee}_{\text{side}} = \mathbf{0.055\%}$$
  $$\text{Fee}_{\text{total, USD}} = -2 \times \text{Fee}_{\text{side}} \times P_{\text{ref}}$$

---

### 3.4. Cobro de Funding Bruto
El ingreso por fondeo se calcula sobre el nocional de la posición en la pierna de futuros. Dado que operamos siempre en la dirección cobradora, el ingreso bruto es estrictamente positivo:
$$\text{Funding}_{1C} = P_{\text{ref}} \times |FR|\quad (\text{por unidad en 1 ciclo de 8h})$$
$$\text{Funding}_{3C} = 3 \times \text{Funding}_{1C}\quad (\text{en 24 horas / 3 ciclos})$$

---

### 3.5. Rendimiento Neto por Unidad y Rentabilidad
$$\text{Net}_{1C\text{, USD}} = \text{Funding}_{1C} + \Delta_{\text{spread}} + \text{Fee}_{\text{total, USD}}$$
$$\text{Net}_{1C\text{, \%}} = \frac{\text{Net}_{1C\text{, USD}}}{P_{\text{ref}}} \times 100$$

$$\text{Net}_{3C\text{, USD}} = \text{Funding}_{3C} + \Delta_{\text{spread}} + \text{Fee}_{\text{total, USD}}$$
$$\text{Net}_{3C\text{, \%}} = \frac{\text{Net}_{3C\text{, USD}}}{P_{\text{ref}}} \times 100$$

---

### 3.6. Fórmula de Break-Even de Cortes ($N_{\text{breakeven}}$)
Determina el número exacto de cobros de fondeo (cortes de 8 horas) necesarios para que el flujo de caja acumulado amortice por completo los costes fijos de entrada y salida (spread y comisiones):
$$\text{Costo Fijo Total} = -(\Delta_{\text{spread}} + \text{Fee}_{\text{total, USD}})$$

$$N_{\text{breakeven}} = \begin{cases} 
1.0 & \text{si Costo Fijo Total} \le 0 \quad (\text{Rentable de inmediato en el corte 1}) \\
\left\lceil \frac{\text{Costo Fijo Total}}{\text{Funding}_{1C}} \right\rceil & \text{si Costo Fijo Total} > 0
\end{cases}$$

* Si $N_{\text{breakeven}} = 1.0$: Oportunidad óptima de **Sniping** (entrar 5 minutos antes del corte y salir 5 minutos después).
* Si $N_{\text{breakeven}} \in [2, 6]$: Oportunidad de **Carry Trade de Corto Plazo** (mantener entre 24h y 48h).
* Si $N_{\text{breakeven}} > 10$: **Descartar**, el funding es demasiado débil en comparación con los spreads de los libros.

---

### 3.7. Escalado por Capital y Unidades
Dado un capital objetivo $C_{\text{USD}}$ (por ejemplo $\$10,000$ USD):
$$\text{Unidades} = \frac{C_{\text{USD}}}{P_{\text{ref}}}$$
$$\text{Ganancia Neta 1C Total (\$)} = \text{Unidades} \times \text{Net}_{1C\text{, USD}}$$
$$\text{Ganancia Neta 3C Total (\$)} = \text{Unidades} \times \text{Net}_{3C\text{, USD}}$$

---

## 4. Ejemplos Prácticos Numéricos

### Caso Real 1: Carry Trade Intradía en `ETHUSDT` (BingX vs QF)
* **Datos de Mercado:**
  - BingX Perp: Bid = $\$2,575.11$ | Ask = $\$2,575.12$ | Funding = $+0.0100\%$ cada 8h.
  - Quantfury: Bid = $\$2,576.76$ | Ask = $\$2,576.77$.
  - Descuento de referido: $45\%$ en BingX (Comisión round-trip = $0.055\%$).
  - Capital: $\$10,000$ USD ($3.8833$ ETH).

#### Paso a Paso Numérico:
1. **Spread de Entrada:** Venta Perp a $\$2,575.11$ - Compra QF a $\$2,576.77$ = **$-\$1.66$ USD/ETH**.
2. **Spread de Salida:** Venta QF a $\$2,576.76$ - Recompra Perp a $\$2,575.12$ = **$+\$1.64$ USD/ETH**.
3. **Spread Total:** $-1.66 + 1.64 = \mathbf{-\$0.02\text{ USD/ETH}} \ (-0.0008\%)$.
4. **Comisiones BingX:** $2,575.11 \times 0.055\% = \mathbf{-\$1.42\text{ USD/ETH}}$.
5. **Funding Bruto por Corte (1C):** $2,575.11 \times 0.0100\% = \mathbf{+\$0.26\text{ USD/ETH}}$.

#### Resultados:
* **Resultado 1 Ciclo (8h):** $-0.02 - 1.42 + 0.26 = \mathbf{-\$1.18\text{ USD/ETH}}$ ($-\$4.58$ en cuenta de $\$10k$).
* **Resultado 3 Ciclos (24h):** $-0.02 - 1.42 + (3 \times 0.26) = \mathbf{-\$0.66\text{ USD/ETH}}$ ($-\$2.58$ en cuenta de $\$10k$).
* **Break-Even:** $\frac{1.44}{0.26} = \mathbf{5.5 \approx 6\text{ cortes (48 horas)}}$.
* **Veredicto:** No es apta para sniping de 8 horas, pero es excelente para carry trade si la tasa se mantiene 1 semana (21 cortes $\rightarrow$ beneficio neto limpio de **$+\$15.60$ USD sin riesgo**).

---

### Caso Real 2: Sniping de 1 Ciclo ante Pico de Funding (`ALGO` o Acciones Volátiles)
* **Datos de Mercado:**
  - Perp Bid = $\$100.00$ | Perp Ask = $\$100.05$ | Funding = $+0.2500\%$ (pico temporal).
  - QF Bid = $\$100.00$ | QF Ask = $\$100.05$.
  - Capital: $\$10,000$ USD (100 unidades).

#### Paso a Paso Numérico:
1. **Spread Total:** $(100.00 - 100.05) + (100.00 - 100.05) = -0.05 - 0.05 = \mathbf{-\$0.10\text{ USD}}$ ($-0.10\%$).
2. **Comisión BingX:** $100.00 \times 0.055\% = \mathbf{-\$0.055\text{ USD}}$ ($-0.055\%$).
3. **Funding Cobrado en 1 Corte:** $100.00 \times 0.250\% = \mathbf{+\$0.250\text{ USD}}$ ($+0.250\%$).
4. **Beneficio Neto Inmediato en 1 Ciclo (8h):**
   $$\text{Neto 1C} = +0.250 - 0.10 - 0.055 = \mathbf{+0.095\%\text{ neto por unidad}} \ (+\$0.095\text{ USD})$$
* En cuenta de $\$10,000$ USD: **+$9.50 USD limpios en solo 10 minutos de operación**.
* **Break-Even:** **1.0 corte**. Ganancia neta inmediata.

---

## 5. Playbook Operativo de Ejecución (Paso a Paso)

```mermaid
sequenceDiagram
    autonumber
    actor Trader
    participant Scanner as Screener Arbitraje QF
    participant BingX as BingX / Bybit (Perp)
    participant QF as Quantfury (Spot)

    Trader->>Scanner: Filtra activos con Net 1C > 0 o Breakeven <= 3
    Scanner-->>Trader: Sugiere Activo + Dirección (Ej. Short Perp / Long QF)
    Trader->>BingX: Verifica profundidad de libro (Order Book Depth)
    Trader->>QF: Verifica que el spread spot esté en mínimos
    par Ejecución Sincronizada
        Trader->>BingX: Abre SHORT Perp (Orden Límite al Bid o Market)
        Trader->>QF: Abre LONG Spot (Simultáneamente al Ask)
    end
    Note over Trader,QF: Posición Delta-Neutral Activa
    BingX-->>Trader: Liquidación de Funding (00:00, 08:00 o 16:00 UTC)
    par Cierre Simultáneo
        Trader->>BingX: Recompra Short Perp (Ask)
        Trader->>QF: Vende Long Spot (Bid)
    end
    Note over Trader: Ganancia Neta Asegurada en Balance
```

### Fase 1: Escaneo y Filtrado
1. Abrir la pestaña **Arbitraje QF** en la plataforma web.
2. Ordenar por **Ganancia 1 Ciclo** o **Break-Even**.
3. Seleccionar activos con:
   - Funding Rate $|FR| \ge 0.05\%$ por ciclo.
   - `Spread Total %` cercano a $0.00\%$ (evitar spreads mayores a $-0.15\%$).
   - `Break-Even` $\le 3$ cortes.

### Fase 2: Comprobación de Liquidez
* Comprobar que en BingX haya suficiente volumen en los mejores niveles del libro para absorber tu orden sin provocar *slippage*.
* Verificar que en Quantfury el spread sea el spread estándar del interbancario (1 centavo en crypto mayor, spreads ajustados en acciones).

### Fase 3: Apertura Sincronizada
* **Regla de oro:** Abrir siempre primero la pata con menor liquidez (habitualmente el perp en BingX mediante orden Límite al Bid para evitar taker fee si es posible) e inmediatamente ejecutar la orden a mercado en Quantfury (donde la liquidez es inmediata y a 0% comisión).

### Fase 4: Monitoreo y Salida
* Esperar el cobro del funding fee al minuto `:01` posterior al corte (ej. 08:01 UTC).
* Cerrar simultáneamente ambas posiciones si se trataba de una operación de sniping, o mantener abierta mientras la tasa de fondeo no se revierta.

---

## 6. Matriz de Control de Riesgos y Gestión de Capital

| Riesgo | Causa | Impacto | Regla de Mitigación Obligatoria |
| :--- | :--- | :--- | :--- |
| **Liquidación en Perp** | Movimiento parabólico del precio contra la pierna apalancada. | Pérdida de capital en exchange mientras QF gana. | **Apalancamiento Máximo $\le 2x - 3x$**. Mantener un colchón de margen libre $\ge 40\%$ en BingX. |
| **Inversión de Tasa (*Flip*)** | El funding rate cambia de signo antes del corte. | Pasar de cobrar funding a pagar funding. | Monitorear el *Predicted Funding Rate* en el scanner 15 minutos antes del corte. Si invierte signo, cerrar inmediatamente. |
| **Cierre de Mercado en Acciones** | Fin de semana o noche en Wall Street mientras cripto perp sigue cotizando. | Imposibilidad de cerrar la pierna de QF ante emergencias. | En acciones, **no mantener posiciones abiertas durante el fin de semana**. Operar dentro del horario regular de mercado. |
| **Desfase de Ejecución (Latencia)** | Demora entre la orden en BingX y la orden en QF. | Exposición direccional momentánea al precio. | Utilizar órdenes límite en la pierna pasiva y gatillar QF en milisegundos. |

---

## 7. Mapeo al Código Fuente de la Plataforma

Toda la formulación de este documento está implementada y auditada en:
* **Módulo Matemático Puro:** [`backend/app/quant/arbitrage_calc.py`](/home/lu/proyectos/trabajo/market/backend/app/quant/arbitrage_calc.py)
* **Servicio de Arbitraje:** [`backend/app/services/arbitrage_service.py`](/home/lu/proyectos/trabajo/market/backend/app/services/arbitrage_service.py)
* **Pruebas Unitarias Automatizadas:** [`backend/tests/quant/test_arbitrage_calc.py`](/home/lu/proyectos/trabajo/market/backend/tests/quant/test_arbitrage_calc.py)
* **Componentes Frontend (React):**
  - Tabla de Arbitraje: `frontend/src/features/funding/components/arbitrage/ArbitrageTable.tsx`
  - Filtros y Capital: `frontend/src/features/funding/components/arbitrage/ArbitrageToolbar.tsx`
