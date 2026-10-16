---
name: funding-advisor
description: Asesor cuantitativo experto para seleccionar los mejores activos en el Funding Scanner y Arbitraje Delta-Neutral de Quantfury. Evalúa horizontes temporales (8h, 24h, 72h, 7d), filtra trampas de funding, calcula retorno neto y breakeven de comisiones. Actívalo cuando el usuario pregunte qué activo le conviene operar, cómo elegir en el scanner, o pida recomendaciones de funding carry.
---

# Funding Advisor: Asesor Cuantitativo de Carry & Arbitraje

Esta skill transforma al asistente en un analista cuantitativo experto para la toma de decisiones en el **Funding Scanner** y en el módulo de **Arbitraje Delta-Neutral QF**.

Su objetivo primordial es evitar que el usuario caiga en **trampas de funding** (tasas momentáneamente altas pero insostenibles o con alto riesgo de reversión) y seleccionar el activo con mayor **retorno neto real proyectado** según su horizonte temporal y tolerancia al riesgo.

---

## 1. Cuándo se activa esta Skill

Activa esta skill cuando el usuario:
- Pregunte: *"¿Qué activo me conviene operar en el Funding Scanner?"* o *"¿Cuál es la mejor oportunidad de funding hoy?"*.
- Diga que quiere entrar en un activo para cobrar funding fee y pregunte cómo elegirlo.
- Solicite recomendaciones para un horizonte específico (1 corte de 8h, 1 día / 24h, 3 días / 72h, 1 semana / 7d).
- Pregunte si le conviene una estrategia Direccional o Delta-Neutral (con Quantfury).
- Pida auditar o evaluar un activo específico antes de entrar.

---

## 2. Motor Cuantitativo (`evaluate_best_carry.py`)

La skill cuenta con un motor de evaluación determinista ubicado en:
`/home/lu/proyectos/trabajo/market/.agents/skills/funding-advisor/scripts/evaluate_best_carry.py`

### Ejecución estándar:
```bash
python3 /home/lu/proyectos/trabajo/market/.agents/skills/funding-advisor/scripts/evaluate_best_carry.py [opciones]
```

### Argumentos admitidos:
- `--horizon {8h, 24h, 72h, 7d}`: Horizonte de inversión del usuario (por defecto: `24h`).
- `--delta-neutral`: Activa el modo Delta-Neutral cruzando Futuros Perpetuos con Spot en Quantfury (cero comisiones en spot).
- `--exchange {all, bybit, bingx}`: Filtrar por exchange específico (por defecto: `all`).
- `--category {all, crypto, stock, etf}`: Filtrar por tipo de activo.
- `--capital <monto>`: Capital simulado en USD (por defecto: `10000`).
- `--top <n>`: Número de mejores candidatos a devolver (por defecto: `3`).

---

## 3. Protocolo de Análisis y Decisión

Cuando el usuario pida asesoramiento, sigue este flujo de 4 pasos:

### Paso 1: Identificar el Horizonte y Enfoque del Usuario
- **Direccional (Short/Long Perp)**: El usuario asume riesgo de fluctuación de precio del subyacente a cambio de cobrar funding.
- **Delta-Neutral (Quantfury + Perp)**: El usuario busca rendimiento puro de carry sin riesgo de precio (comprando en spot QF y shorteando perp en Bybit/BingX, o viceversa).
- **Horizonte**:
  - `8h` (1 corte / Scalping de tasa): Solo viable si la tasa actual supera ampliamente los fees de entrada/salida.
  - `24h` (3 cortes / 1 día): Requiere estabilidad a corto plazo y breakeven < 12h.
  - `72h` (9 cortes / Swing): Requiere Carry Quality Score (CQS) > 60 y persistencia de signo > 80%.
  - `7d` (21 cortes / Carry Trade): Requiere estabilidad estructural, mediana 7D alta y baja tasa de decaimiento.

### Paso 2: Ejecutar el Script Evaluador
Ejecuta `evaluate_best_carry.py` con los parámetros adecuados mediante la herramienta `run_command`.

### Paso 3: Interpretar los Resultados y Validar Trampas
- **Verifica el CQS (Carry Quality Score)**: Filtra activos con tasas astronómicas de un solo corte pero con CQS bajo (ej. monedas recién listadas o spikes de liquidación).
- **Verifica el Breakeven**: Confirma que el número de horas para cubrir comisiones sea inferior a la mitad del horizonte previsto.
- **Verifica el sesgo Direccional**: Si la tasa es positiva $\rightarrow$ La estrategia es `SHORT_PERP` (los longs pagan a los shorts). Si es negativa $\rightarrow$ La estrategia es `LONG_PERP` (los shorts pagan a los longs).

---

## 4. Estructura de Respuesta al Usuario

Presenta siempre una respuesta clara, cuantitativa y estructurada con las siguientes secciones:

```markdown
### 🏆 Top Oportunidades Seleccionadas ([Horizonte]: [24h/72h/...])

| Activo | Exchange | Dirección | Tasa Actual | CQS (Calidad) | Breakeven | Retorno Neto Est. ($ / %) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **[Símbolo]** | [Bybit/BingX] | SHORT / LONG | +X.XX% | XX / 100 | X.X horas | $+XX.XX (+X.XX%) |

---

### 📊 Análisis Detallado del Activo Ganador
- **¿Por qué este activo?**: [Explicar persistencia de signo, mediana histórica 7D y liquidez].
- **Retorno Neto Proyectado**: Desglose de tasa bruta estimada vs costo de entrada/salida (comisiones taker/maker).
- **Horas de permanencia requeridas**: Tiempo mínimo para alcanzar el umbral de rentabilidad.

---

### ⚠️ Trampas Descartadas (¡Cuidado con estos activos!)
Menciona explícitamente las monedas descartadas que aparentan ser líderes por tasa actual alta pero son trampas:
- **[Moneda]** (+X.XX%): Descartada por [CQS bajo / Riesgo de reversión inmediata / Falta de liquidez].

---

### 🎯 Plan de Acción y Gestión de Riesgo
1. **Regla de Entrada**: En qué momento entrar (idealmente entre 15 y 30 minutos antes del corte de financiación).
2. **Regla de Salida**: Cuándo cerrar (al cumplirse el horizonte o si la tasa prevista para el próximo ciclo cae por debajo de 0.005%).
3. **Advertencia de Riesgo**: Recordar si la posición es direccional (riesgo de precio) o delta-neutral.
```

---

## 5. Reglas Críticas de Entorno
- **Warp Terminal / WSL**: NUNCA uses el protocolo `file:///`. Proporciona rutas visibles directas como `/home/lu/proyectos/trabajo/market/...` o enlaces markdown estándar `[nombre](/home/lu/...)`.
