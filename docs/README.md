# 📚 Documentación Técnica de la Plataforma

Este directorio alberga la documentación de arquitectura, ingeniería de datos, especificaciones matemáticas y manuales de interfaz del sistema.

---

## 🗺️ Índice de Documentación

| Documento | Categoría | Descripción |
| :--- | :--- | :--- |
| [**`guia_columnas_y_calculos_matematicos.md`**](/home/lu/proyectos/trabajo/market/docs/guia_columnas_y_calculos_matematicos.md) | Cuantitativa / Finanzas | Fórmulas matemáticas canónicas del screener: APR anualizado, intervalos de liquidación (1h/4h/8h), Carry Quality Score, Downside Deviation, Decay Ratio y horas de breakeven de comisiones. |
| [**`data_pipeline_architecture.md`**](/home/lu/proyectos/trabajo/market/docs/data_pipeline_architecture.md) | Data Engineering | Arquitectura del programador en segundo plano (APScheduler UTC), pipelines de ingesta incremental (Bybit, BingX, Dividends), auditoría en `pipeline_runs` y endpoints REST de telemetría. |
| [**`funding_comparator_and_charts.md`**](/home/lu/proyectos/trabajo/market/docs/funding_comparator_and_charts.md) | Frontend / UI | Especificación del motor de visualización con TradingView Lightweight Charts, línea de horizonte cero (`#64748b`), manejo de estados de contratos BingX (`Trading` vs `Paused`) y accesos rápidos. |

---

## 🗄️ Histórico y Borradores de Diseño

- **[`archive/`](/home/lu/proyectos/trabajo/market/docs/archive)**: Planes de arquitectura y borradores de diseño de sprints previos archivados para trazabilidad histórica (`grid_backtesting_engine_plan.md`, `kline_data_architecture_plan.md`, `arbitraje_delta_neutral_guia.md`).
