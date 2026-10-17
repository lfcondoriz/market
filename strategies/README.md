# 🏛️ Catálogo Central de Estrategias Cuantitativas

Este directorio centraliza todas las estrategias de trading cuantitativo, arbitraje y gestión de carry de la plataforma. Cada estrategia cuenta con su especificación formal, fundamentación matemática, modelado de fricciones (comisiones y spreads), protocolo operativo de ejecución y reglas de control de riesgo.

---

## 🗺️ Mapa de Estrategias y Taxonomía

| ID | Estrategia | Tipo de Arbitraje | Instrumentos y Exchanges | Perfil de Riesgo | Horizonte Temporal | Estado |
| :---: | :--- | :--- | :--- | :---: | :---: | :---: |
| **01** | [**Arbitraje Delta-Neutral de Funding Fee**](/home/lu/proyectos/trabajo/market/strategies/01_delta_neutral_funding_qf_vs_perps.md) | Asimetría de Comisiones & Funding Carry | Spot (Quantfury) vs Perpetuos (BingX / Bybit) | 🟢 Muy Bajo (Delta-Neutral) | Intradía (8h - 24h) a Multidía (Semanas) | **Activa / Canónica** |
| **02** | [**Arbitraje de Dislocación de Dividendos y Base**](/home/lu/proyectos/trabajo/market/strategies/02_arbitraje_convergencia_dividendos.md) | Dislocación de Base & Funding Extremo | Long Perp (BingX/Bybit) vs Short Spot (TOS Overnight) | 🟡 Bajo a Medio | Nocturno (12h - 24h) | **Activa / Canónica** |
| **03** | **Captura Tradicional de Dividendos** | Carry de Dividendos con Cobertura Perp | Long Spot (Quantfury) vs Short Perp (BingX/Bybit) | 🔴 Condicional (Saturada en alto yield) | T-1 a Apertura Ex-Date | **Restringida por Reglas** |
| **04** | **Grid Trading Delta-Neutral y Coberturas** | Market Making / Mean Reversion en Rango | Futuros Perpetuos (BingX / Bybit) | 🟡 Medio | Swing en Rango | **En Especificación** |

---

## 🎯 Árbol de Decisión Rápido para el Trader

```mermaid
flowchart TD
    START["Oportunidad Detectada en Scanner"] --> Q1{"¿El activo tiene un evento<br/>de dividendo inminente en 24h?"}

    Q1 -->|NO: Arbitraje Puro de Fondeo| Q2{"¿Tasa de fondeo absoluta<br/>|FR| > 0.03% por ciclo de 8h?"}
    Q2 -->|SÍ| STRAT01["Estrategia 01: Arbitraje Delta-Neutral de Funding Fee<br/>• Si FR > 0: Short Perp + Long Spot QF<br/>• Si FR < 0: Long Perp + Short Spot QF"]
    Q2 -->|NO| SKIP1["Descartar: Retorno insuficiente frente a spreads"]

    Q1 -->|SÍ: Evento de Dividendo| Q3{"¿Dividend Yield Bruto > 0.80%<br/>y Funding Rate <= -0.80%?"}
    Q3 -->|SÍ: Colapso de Base| STRAT02["Estrategia 02: Dislocación de Base<br/>• Long Perp BingX (cobro +1.5% a +2%)<br/>• Opcional: Short TOS Overnight para delta-neutralidad"]
    Q3 -->|NO: Rendimiento Bajo < 0.50%| SKIP2["Zona de No Operación (Skip)<br/>Ejemplo: DELL (0.13% yield)"]
```

---

## 📚 Enlaces a Playbooks Operativos

1. [**01. Arbitraje Delta-Neutral de Funding Fee (Quantfury vs BingX/Bybit)**](/home/lu/proyectos/trabajo/market/strategies/01_delta_neutral_funding_qf_vs_perps.md)
   - Explicación matemática completa de spreads de entrada/salida y comisiones con enlace de referido (0.055% total).
   - Fórmulas de Breakeven de cortes, retornos 1C/3C y cálculo de unidades según capital.
   - Playbook de ejecución paso a paso y gestión de liquidaciones.
2. [**02. Arbitraje de Dislocación de Dividendos y Convergencia de Base**](/home/lu/proyectos/trabajo/market/strategies/02_arbitraje_convergencia_dividendos.md)
   - Explotación de descuentos masivos nocturnos en equity perps y paridad de opciones en Thinkorswim.
