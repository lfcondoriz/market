# 📘 Estrategia 02: Arbitraje de Dislocación de Dividendos y Convergencia de Base

Este documento formaliza la arquitectura matemática y operativa para arbitrar dividendos de acciones entre exchanges tradicionales (Quantfury, Thinkorswim) y exchanges de derivados perpetuos cripto (BingX, Bybit). Incluye la matriz de decisión direccional, el análisis forense de microestructura, la evaluación cuantitativa de **DELL** y el análisis de paridad de opciones en **Thinkorswim (TOS)**.

---

## 1. Resumen Ejecutivo: La Estrategia Dual

Históricamente, los traders intentaban explotar la ineficiencia de dividendos mediante una sola vía:
* **Dirección A (Estrategia Tradicional):** Comprar Acción Spot en Quantfury (para cobrar el dividendo al 0% de comisión) y simultáneamente entrar en Short en el Futuro Perpetuo de BingX/Bybit como cobertura delta-neutral.

Sin embargo, como ocurrió recientemente en **ACN, ABT y DAL**, la Dirección A colapsó debido a la **saturación algorítmica (*crowded trade*)**. Para continuar extrayendo alfa del mercado, se implementa un **marco dual asimétrico**:

```
                                  [ EVENTO DE DIVIDENDO INMINENTE ]
                                                 │
                                                 ▼
                         ¿Cumple criterios de viabilidad matemática?
                         (Yield > 0.80% | Fricción Spreads < Carry)
                                       /                   \
                                     NO                     SÍ
                                    /                         \
                                   ▼                           ▼
                         [ ZONA NO-OPERACIÓN ]       ¿Tasa de Funding (8h)
                            (Ejemplo: DELL)          en víspera del Ex-Date?
                                                            /         \
                                           Funding >= -0.05%           Funding <= -0.80%
                                           (Mercado Neutral)           (Dislocación Masiva)
                                                  │                              │
                                                  ▼                              ▼
                                            DIRECCIÓN A                    DIRECCIÓN B
                                     [ Caza Tradicional ]            [ Caza de Dislocación ]
                                     • Long Spot (QF)                • Long Perp (BingX)
                                     • Short Perp (BingX)            • Cobro Funding (+1.5% a +2%)
                                     • Beneficio: Dividendo Neto     • Convergencia de Base
```

---

## 2. Microestructura: ¿Por qué falló la Dirección A en ACN, ABT y DAL?

### El Mecanismo del Colapso:
1. **Descuento Mecánico en Wall Street:** En la fecha Ex-Dividendo, el precio de apertura de la acción descuenta el dividendo en efectivo por mandato del mercado ($P_{\text{ex}} = P_{\text{close}} - D$).
2. **Venta Anticipada en Cripto Perps:** Los participantes y bots de arbitraje saben que la acción caerá. Dado que los contratos perpetuos no pagan dividendos de forma natural a los tenedores Long, el libro de órdenes del futuro sufre una venta masiva anticipada la noche previa (T-1).
3. **Aparición de un Basis Negativo Extremo:** El precio del perp se despega del precio real de Wall Street (en ACN cotizaba a ~$205 mientras la acción cerró en ~$215).
4. **Castigo Algorítmico del Exchange:** Para forzar al futuro a volver a cotizar cerca del índice spot, el algoritmo de BingX/Bybit eleva el **Funding Fee a niveles negativos récord** ($-1.16\%$ hasta el tope de $-2.00\%$ por corte de 8h).
5. **Impacto Fatal en el Short:** Al estar en posición **SHORT** en el perp, el exchange te cobra a ti ese $-1.16\%$, descontándolo directamente de tu saldo.

### Demostración con ACN:
* **Dividendo cobrado en QF:** $+1.71\text{ USD}$ ($+0.796\%$)
* **Funding pagado en BingX (Short a $-1.16\%$):** $-\$2.49\text{ USD}$
* **Spreads de entrada/salida combinados:** $-\$0.43\text{ USD}$
* **Resultado Neto:** $\$1.71 - \$2.49 - \$0.43 = \mathbf{-\$1.21\text{ USD de pérdida neta por acción}}$.

---

## 3. Matriz Cuantitativa de Decisión: ¿Cuándo entrar en cada sentido?

Para no depender de intuiciones, se definen umbrales matemáticos estrictos:

| Métrica Cuantitativa | Dirección A (Caza de Dividendo) | Dirección B (Caza de Dislocación) | Zona de No-Operación (Skip) |
| :--- | :--- | :--- | :--- |
| **Dividend Yield Bruto ($D / P$)** | $\ge 0.80\%$ | Irrelevante (a mayor $D$, mayor pánico) | $< 0.50\%$ |
| **Funding Rate Perp (corte 8h)** | $\ge -0.05\%$ (Neutral o Positivo) | $\le -0.80\%$ (Óptimo entre $-1.5\%$ y $-2.0\%$) | Entre $-0.05\%$ y $-0.50\%$ |
| **Excess Discount de Base** | $|P_{\text{perp}} - P_{\text{spot}}| \le 0.20\%$ | $P_{\text{perp}} - P_{\text{spot}} < -(D + \$2.00)$ | Descuento que no cubre spreads |
| **Ratio L/S Top Traders** | $> 1.0$ (Balanceado) | $< 0.80$ (Exceso de shorts atrapados) | Variable |
| **Estructura Operativa** | **Long Spot (QF) + Short Perp** | **Long Perp + (Opt.) Short TOS Overnight** | **Ninguna posición abierta** |

---

## 4. Caso de Estudio Práctico: DELL Technologies (Ex-Date: 2026-10-20)

### Datos de Mercado Reales:
* **Activo:** Dell Technologies Inc. (`DELL`)
* **Precio Spot:** $\approx \$475.00\text{ USD}$
* **Monto de Dividendo:** $\$0.63\text{ USD}$ por acción.
* **Fecha Ex-Dividendo:** 20 de Octubre de 2026.
* **Dividend Yield Bruto:**
  $$\text{Yield} = \frac{\$0.63}{\$475.00} = \mathbf{0.1326\%}$$
* **Fricción por Spreads (Roundtrip QF + BingX):** $\sim 0.20\%$

### Evaluación Cuantitativa de DELL:

#### 1. ¿Conviene entrar en Dirección A (Long Spot QF + Short Perp)?
* **Dividendo Bruto:** $+0.133\%$ ($+\$0.63$)
* **Costo de Spreads:** $-0.200\%$ ($-\$0.95$)
* **Funding Rate (incluso neutral a $0.00\%$):** $\$0.00$
* **Retorno Neto Teórico:** $0.133\% - 0.200\% = \mathbf{-0.067\%\text{ (Pérdida de -\$0.32 USD/acción)}}$.
* **Si el Funding se vuelve ligeramente negativo ($-0.10\%$):** Pérdida de **$-0.167\%$ ($-0.79 USD/acción)**.
* **Veredicto:** **TOTALMENTE INVIABLE**. El dividendo de DELL es tan pequeño que los spreads se comen el 100% del pago antes de empezar.

#### 2. ¿Conviene entrar en Dirección B (Long Perp Dislocation)?
* Para que la Dirección B sea rentable, el futuro debe sufrir un colapso de precio inducido por una estampida de venta de futuros.
* Sin embargo, como el dividendo de DELL es de solo $0.13\%$, **ningún bot ni trader institucional va a sobre-vender el futuro de forma histérica**. No habrá dislocación masiva ni funding rate al $-2.00\%$.
* **Veredicto para DELL:** **ZONA DE NO-OPERACIÓN (DEAD ZONE)**. Se debe descartar y no abrir posición delta-neutral.

---

## 5. Análisis Profesional de Thinkorswim (TOS) y Opciones Financieras

### Pregunta del Operador:
> *"¿Se podría alternar esta estrategia con Thinkorswim usando Opciones (por ejemplo un Short Sintético comprando Put y vendiendo Call, o comprando Puts) para cubrirme sin pagar el dividendo en mi contra, o el mercado lo descuenta antes?"*

### Análisis de Derivados Institucionales:

#### 1. La Paridad Put-Call y el Arrastre de Dividendo (*Dividend Drag*)
En derivados financieros, el precio forward libre de arbitraje de una acción sujeta a un dividendo discreto $D$ es:
$$F = S_0 - D \cdot e^{-r \cdot t_d}$$

La ecuación universal de Paridad Put-Call con dividendo es:
$$C(S_0, K, T) - P(S_0, K, T) = S_0 - D \cdot e^{-r \cdot t_d} - K \cdot e^{-rT}$$

Si intentas crear una posición **Corta Sintética** en Thinkorswim vendiendo un Call y comprando un Put al mismo strike $K$:
$$\text{Valor Posición Sintética} = P - C = K \cdot e^{-rT} - (S_0 - D \cdot e^{-r \cdot t_d})$$

* **El Mercado ya descontó el dividendo en las primas:**
  - El precio del **Call cotiza artificialmente más barato** por exactamente el valor presente de $D$.
  - El precio del **Put cotiza artificialmente más caro** porque el modelo de valoración descuenta que la acción abrirá más baja tras el ex-date.
* **Resultado:** Al comprar el Put y vender el Call, **ingresas exactamente $D$ dólares menos** en la prima neta. No hay ganancia libre de riesgo.

#### 2. El Riesgo Crítico de Asignación Temprana (*Early Exercise*) en Opciones Americanas
Las opciones sobre acciones individuales de EE.UU. en Thinkorswim son de **estilo americano** (pueden ser ejercidas en cualquier momento antes del vencimiento).

* **Regla de Ejercicio Óptimo del Comprador de Call:**
  La noche previa a la fecha ex-dividendo, cualquier operador institucional o market maker con Calls *In-The-Money* (ITM) ejercerá su opción si:
  $$D > \text{Valor Temporal del Put}(K, T)$$
* **La Trampa para el Vendedor de Call:**
  Si tú estás vendido en ese Call, **la cámara de compensación (OCC) te asignará automáticamente esa misma noche**.
  Amanecerás con una posición corta de acciones reales en Thinkorswim, y el broker **DEBITARÁ EL 100% DEL DIVIDENDO EN EFECTIVO DE TU CUENTA** (*Cash in lieu of dividend*) para entregárselo al dueño de las acciones prestadas.

#### 3. ¿Cómo SÍ se puede utilizar Thinkorswim de forma profesional?
Thinkorswim no sirve para "burlar" el dividendo con opciones, pero **es la mejor herramienta institucional para complementar la DIRECCIÓN B**:

* **Operación de Arbitraje Puro de Base Nocturna:**
  1. En BingX/Bybit el perp de una acción con dividendo grande (como ACN) se desploma a **$205.76** por pánico minorista.
  2. En Thinkorswim, mediante la sesión extendida nocturna (**Overnight Trading Session / 24-Hour Trading**), vendes en corto la acción real a **$214.80**.
  3. En Thinkorswim pagarás el dividendo de **-$1.71**, pero tu beneficio bruto es:
     $$\text{Spread de Precios} = \$214.80 - \$205.76 = +\$9.04\text{ USD}$$
     $$\text{Beneficio Neto Garantizado} = \$9.04 - \$1.71 = \mathbf{+\$7.33\text{ USD por acción}}$$
  4. **Riesgo direccional: CERO.** Eres 100% delta-neutral, no dependes de adivinar hacia dónde irá el mercado y capturas la ineficiencia entre el mundo cripto y Wall Street.

---

## 6. Recursos y Herramientas del Proyecto

* **Cuaderno Interactivo Validado:**
  `/home/lu/proyectos/trabajo/market/notebook/analisis_arbitraje_dividendos_dell.ipynb`
* **Gráfica de Sensibilidad y Breakeven Generada:**
  `/home/lu/proyectos/trabajo/market/notebook/comparativa_dividendos_dell_vs_acn.png`
* **Implementación Cuantitativa de Arbitraje:**
  `/home/lu/proyectos/trabajo/market/backend/app/quant/arbitrage_calc.py`
