# Guía Definitiva: Estrategia de Arbitraje Delta-Neutral de Funding Fee (QF vs. Exchanges)

Esta guía explica la fundamentación matemática, el flujo de órdenes, el significado de cada métrica y cómo utilizar la herramienta de **Arbitraje QF** para identificar oportunidades de rendimiento libre de riesgo direccional.

---

## 1. Fundamento de la Estrategia

El objetivo es capturar el flujo de caja del **Funding Fee** eliminando al 100% el riesgo del movimiento de precios del activo (Delta-Neutral):

1. **Aprovechar la Asimetría de Comisiones:**
   - En **Quantfury (QF)** las operaciones se ejecutan a precios spot reales directos **sin comisiones de trading (0.00%)** y sin costos de préstamo (borrow fee) para acciones y crypto.
   - En los exchanges de derivados (**BingX** y **Bybit**), los contratos perpetuos cobran/pagan funding cada 8 horas (o 4h/1h). Con el enlace de referido, la comisión de taker en BingX se reduce a un **0.0275% por lado (0.055% round-trip)**.
2. **Estrategia Bidireccional Inteligente:**
   - **Si el Funding es POSITIVO ($F > 0$):** Los longs pagan a los shorts.
     $\rightarrow$ Entramos en **SHORT en la Exchange** (para cobrar funding) y en **LONG en Quantfury** (para cubrir la posición spot).
   - **Si el Funding es NEGATIVO ($F < 0$):** Los shorts pagan a los longs.
     $\rightarrow$ Entramos en **LONG en la Exchange** (para cobrar funding) y en **SHORT en Quantfury** (para cubrir la posición spot).

En ambos casos, el riesgo direccional del precio de mercado queda neutralizado a cero.

---

## 2. Anatomía Matemática y Desglose de Fórmulas

Para evaluar si una operación es rentable, existen **3 fuerzas de fricción/ingreso**:

$$\mathbf{\text{Ganancia Neta}} = \mathbf{\text{Spread Total}} + \mathbf{\text{Comisiones Exchange}} + \mathbf{\text{Cobro de Funding}}$$

---

### Caso A: Funding Positivo ($F > 0$)
> **Posición:** SHORT en Exchange / LONG en Quantfury.

1. **Entrada (Apertura):**
   - Venta Perp al Bid: Cobras $\text{Bid}_{\text{Perp}}$.
   - Compra QF al Ask: Pagas $\text{Ask}_{\text{QF}}$.
   $$\text{Spread Entrada} = \text{Bid}_{\text{Perp}} - \text{Ask}_{\text{QF}}$$
2. **Salida (Cierre):**
   - Recompra Perp al Ask: Pagas $\text{Ask}_{\text{Perp}}$.
   - Venta QF al Bid: Cobras $\text{Bid}_{\text{QF}}$.
   $$\text{Spread Salida} = \text{Bid}_{\text{QF}} - \text{Ask}_{\text{Perp}}$$
3. **Spread Total Round-Trip:**
   $$\text{Spread Total} = \text{Spread Entrada} + \text{Spread Salida}$$
   *(Representa el costo de cruzar los libros de órdenes en ambos lados).*
4. **Comisiones de Exchange:**
   $$\text{Comisión} = -2 \times \text{Taker Fee} \times (1 - \text{Descuento}) \times \text{Precio}$$
   *(En BingX: $-2 \times 0.050\% \times 0.55 = -0.055\%$ del nocional).*
5. **Cobro de Funding:**
   $$\text{Funding Bruto} = +\text{Precio} \times F$$

---

### Caso B: Funding Negativo ($F < 0$)
> **Posición:** LONG en Exchange / SHORT en Quantfury.

1. **Entrada (Apertura):**
   - Compra Perp al Ask: Pagas $\text{Ask}_{\text{Perp}}$.
   - Venta Short QF al Bid: Cobras $\text{Bid}_{\text{QF}}$.
   $$\text{Spread Entrada} = \text{Bid}_{\text{QF}} - \text{Ask}_{\text{Perp}}$$
2. **Salida (Cierre):**
   - Venta Perp al Bid: Cobras $\text{Bid}_{\text{Perp}}$.
   - Recompra QF al Ask: Pagas $\text{Ask}_{\text{QF}}$.
   $$\text{Spread Salida} = \text{Bid}_{\text{Perp}} - \text{Ask}_{\text{QF}}$$
3. **Spread Total Round-Trip:**
   $$\text{Spread Total} = \text{Spread Entrada} + \text{Spread Salida}$$
4. **Comisiones de Exchange:**
   $$\text{Comisión} = -2 \times \text{Taker Fee} \times (1 - \text{Descuento}) \times \text{Precio}$$
5. **Cobro de Funding:**
   $$\text{Funding Bruto} = +\text{Precio} \times |F|$$
   *(Como estás LONG en la exchange y el funding es negativo, la exchange te paga a ti la tasa).*

---

## 3. Ejemplo Práctico Real: `ETHUSDT` en BingX

* **Datos de Mercado:**
  - BingX Perp: Bid = $\$2,575.11$ | Ask = $\$2,575.12$ | Funding = $+0.0100\%$ cada 8h.
  - Quantfury: Bid = $\$2,576.76$ | Ask = $\$2,576.77$.
  - Descuento de referido: $45\%$ en BingX (Comisión efectiva round-trip = $0.055\%$).
  - Capital simulado: $\$10,000$ USD ($3.8833$ ETH).

### Paso 1: Spread de Entrada
Venta Perp a $\$2,575.11$ - Compra QF a $\$2,576.77$ = **$-\$1.66$ USD por ETH**.

### Paso 2: Spread de Salida
Venta QF a $\$2,576.76$ - Recompra Perp a $\$2,575.12$ = **$+\$1.64$ USD por ETH**.

### Paso 3: Spread Total Round-Trip
$$(-1.66) + (+1.64) = \mathbf{-0.02 \text{ USD por ETH}} \ (-0.001\%)$$

### Paso 4: Comisiones de Exchange
$$2,575.11 \times 0.055\% = \mathbf{-1.42 \text{ USD por ETH}}$$

### Paso 5: Cobro de Funding (1 ciclo de 8h)
$$2,575.11 \times 0.0100\% = \mathbf{+0.26 \text{ USD por ETH}}$$

### Resultado Final:
$$\text{Resultado 1 Ciclo} = -0.02 - 1.42 + 0.26 = \mathbf{-1.18 \text{ USD por ETH}}$$
* En cuenta de $\$10,000$ USD ($3.8833$ ETH):
  $$3.8833 \times (-1.18) = \mathbf{-\$4.58 \text{ USD}}$$

### ¿Y si se mantiene 3 Ciclos (24 Horas / 1 Día)?
En 24 horas recibes **3 cobros de funding** mientras que el spread y las comisiones se pagan **una sola vez**:
$$\text{Resultado 3 Ciclos} = -0.02 - 1.42 + (3 \times 0.26) = \mathbf{-0.66 \text{ USD por ETH}}$$
* En cuenta de $\$10,000$ USD:
  $$3.8833 \times (-0.66) = \mathbf{-\$2.58 \text{ USD}}$$

### ¿Cuándo entra en Ganancia (Break-Even)?
Para amortizar los gastos fijos de spread y comisiones ($\$0.02 + \$1.42 = \$1.44$):
$$\text{Cortes necesarios} = \frac{1.44}{0.26} = \mathbf{5.5 \approx 6 \text{ cortes (48 horas)}}$$
A partir del **séptimo cobro de funding** (día 3), la posición entra en **ganancia neta acumulada pura** libre de riesgo.

---

## 4. Guía de Columnas de la Tabla

| Columna | Significado | ¿Qué buscar? |
| :--- | :--- | :--- |
| **Activo / Exchanges** | Muestra el par y los contratos cruzados con su dirección sugerida (Short Perp / Long QF o Long Perp / Short QF). | Identificar el activo y la exchange más líquida. |
| **Funding Rate** | Tasa porcentual del ciclo y cuenta regresiva al corte. | Cuanto más alto sea el valor absoluto, mayor el beneficio. |
| **Perp (Bid / Ask)** | Cotizaciones en vivo del contrato perpetuo. | Evaluar la liquidez del libro de órdenes. |
| **Quantfury (Bid / Ask)** | Cotizaciones en vivo de Quantfury (0% comisión). | Verificar que el spread de QF sea ajustado (1 centavo en crypto). |
| **Spread Total** | Costo combinado de entrada y salida ($\Delta_{\text{in}} + \Delta_{\text{out}}$). | Si es cercano a $0.00$ o positivo, la oportunidad es excelente. |
| **Comisión Exchange** | Costo total de entrada y salida con descuento de referido. | Gasto fijo inevitable del exchange. |
| **Funding Bruto (1C)** | El dinero que recibirás por concepto de funding en el próximo corte. | **Regla de Oro:** Debe ser mayor que `|Spread Total| + |Comisión|` para ser rentable de inmediato. |
| **⚡ Ganancia 1 Ciclo (8h)** | Beneficio neto de entrar minutos antes del corte y salir minutos después (Sniping). | **Si está en VERDE (+), es una oportunidad de sniping inmediata.** |
| **📈 Ganancia 3 Ciclos (24h)** | Beneficio neto si la posición se mantiene abierta durante 1 día completo. | Muestra si el activo es rentable como carry trade intradía. |
| **Retorno Total ($)** | Ganancia en dólares reales proyectada según el capital configurado en la cabecera. | Cuánto dinero limpio ganas en tu cuenta. |
| **Break-Even** | Número de cobros de funding de 8h necesarios para recuperar los costos. | Valores de 1 o 2 cortes son ideales para carry trade de corto plazo. |

---

## 5. El "Sweet Spot": ¿Cómo Encontrar Activos Ganadores?

1. **Picos de Funding Extraordinarios (Sniping 1 Ciclo):**
   - En crypto durante momentos de squeeze, o en acciones de Wall Street (como `MCD`, `TSLA`, `NVDA`), la tasa de funding puede subir a **`0.20%` - `0.50%` por ciclo**.
   - En esos casos, el funding bruto supera inmediatamente el spread y las comisiones:
     - Funding cobrado: $+0.300\% \rightarrow +\$7.27$
     - Comisiones y Spread: $-\$1.50$
     - **Ganancia Neta Inmediata:** $+\$5.77$ por acción en 8 horas.
2. **Spread de Entrada Favorable (Prima en el Perp):**
   - Cuando el perpetuo cotiza con prima sobre spot (Bid del Perp $>$ Ask de QF), capturas una ganancia por spread al entrar además del cobro de funding.
3. **Carry Trade Sostenido:**
   - Si un activo paga tasas consistentes de $+0.03\%$ o $+0.05\%$, mantener la posición 1 o 2 semanas (21 a 42 cortes) diluye el costo de comisiones inicial y genera rendimientos anualizados del 30% al 60% APR sin riesgo direccional.
