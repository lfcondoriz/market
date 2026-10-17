# 📓 Entorno de Investigación Cuantitativa & Notebooks

Este directorio contiene los cuadernos Jupyter (`.ipynb`), datasets descargados (`data/`) y modelos de Machine Learning (`ml/`) utilizados para el análisis econométrico, exploración de APIs de exchanges y prototipado algorítmico de la plataforma.

---

## 🗺️ Índice de Notebooks

### 1. Cuadernos de Investigación Cuantitativa

| Notebook | Descripción | Enfoque Principal |
| :--- | :--- | :--- |
| [`funding_rates_statistical_analysis.ipynb`](/home/lu/proyectos/trabajo/market/notebook/funding_rates_statistical_analysis.ipynb) | Análisis estadístico sobre PostgreSQL/TimescaleDB. | Cálculo de funding medio, APR, volatilidad, downside semivarianza, intervalos de confianza al 95% y formulación del **Carry Quality Score**. |
| [`funding_ml_dl_prototype.ipynb`](/home/lu/proyectos/trabajo/market/notebook/funding_ml_dl_prototype.ipynb) | Prototipo de Machine Learning supervisado. | Feature engineering (lags, rolling stats), entrenamiento de **LightGBM** para predecir signo y persistencia de tasas de fondeo. |
| [`arbitraje_dividendos_dell_vs_acn.ipynb`](/home/lu/proyectos/trabajo/market/notebook/arbitraje_dividendos_dell_vs_acn.ipynb) | Estudio empírico de eventos de dividendos. | Evaluación forense de DELL vs ACN: por qué falló la captura tradicional de dividendo en ACN (-1.16% funding short) vs DELL (carry positivo). |

### 2. Guías de Referencia y Conectividad con APIs de Exchanges

| Notebook | Exchange / API | Contenido y Alcance |
| :--- | :--- | :--- |
| [`bybit_api_reference.ipynb`](/home/lu/proyectos/trabajo/market/notebook/bybit_api_reference.ipynb) | Bybit v5 (`pybit`) | Conexión pública, catálogo de perpetuos USDT/USDC, xStocks (acciones Spot), histórico de fondeo con paginación y descarga de Klines OHLCV. |
| [`bingx_api_reference.ipynb`](/home/lu/proyectos/trabajo/market/notebook/bingx_api_reference.ipynb) | BingX Swap Open API | Ingesta de contratos Swap, parseo regex de activos TradFi (`NCSK`, `NCCO`, `NCFX`, `NCSI`) y exportación canónica de catálogos. |
| [`quantfury_api_reference.ipynb`](/home/lu/proyectos/trabajo/market/notebook/quantfury_api_reference.ipynb) | Quantfury Backend | Cliente con huella TLS (`curl_cffi`) para consultar noticias en vivo (`/news`), ideas institucionales (`/marketInsights`) y flujo de trades (`/trades/lastTrades`). |

---

## 📂 Subdirectorios

- **[`data/`](/home/lu/proyectos/trabajo/market/notebook/data)**: Dumps estructurados en CSV del catálogo de BingX (`bingx_stocks.csv`, `bingx_commodities.csv`, `bingx_forex.csv`, `bingx_indices.csv`, etc.).
- **[`ml/`](/home/lu/proyectos/trabajo/market/notebook/ml)**: Scripts productivos de entrenamiento e inferencia (`train_and_save_model.py`, `run_category_inference.py`) y modelo serializado (`ml/models/lgb_funding_model.joblib`).
