# Machine Learning

## Pipeline (`ml/navega_ml`)
| Paso | Implementación |
|---|---|
| Recolección autorizada | Extensión (consentimiento, schema 2) y NAVEGA-Lab modo investigación (consentimiento + código de participante sin identidad) |
| Formato | `navega-windows` v1: `{schema, version, origin: synthetic|lab|extension-dev, windows:[{participant, session, raw, label, outcome}]}` validado por `schema.validate_dataset` (rechaza texto, URLs, campos extra e identidades) |
| Features | `features.py` = `extension/features.js`: 13 tasas/proporciones calculadas solo de la ventana previa a cualquier oferta. Las columnas `outcome_*` (lo que pasó después de la ayuda) se excluyen y hay una aserción que lo impide |
| Datos sintéticos | `synthetic.py`: participantes simulados con estados fluido/duda/bloqueo. **No son datos humanos** |
| Entrenamiento | `train.py`: `DummyClassifier` (mayoritaria), regresión logística (C=0,1/1/10), árboles (profundidad 3–6) |
| Validación | `GroupShuffleSplit` por participante (45 entrenamiento / 15 prueba) + `GroupKFold(5)` dentro de entrenamiento. Ningún participante aparece en ambos lados |
| Selección | Mayor F1 macro en validación cruzada; umbral de oferta elegido en entrenamiento limitando falsos avisos |
| Exportación | `ml/artifacts/model.json`, `report.json` y `extension/model.js` |
| Inferencia | `extension/predictor.js` (local). Paridad JS/Python verificada en `tests/test_ml_pipeline.py` |
| Actualización del perfil | `extension/profile.js` ajusta el umbral según aceptaciones y rechazos |
| API opcional | `uvicorn navega_ml.api:app --host 127.0.0.1 --port 8765` (`GET /model`, `POST /predict`, `POST /validate`); la extensión no la usa |

## Resultados actuales (datos sintéticos, seed 7, 60 participantes, 1837 ventanas)

| Modelo | F1 macro (CV) | Falsos avisos (CV) |
|---|---|---|
| Clase mayoritaria | 0,272 | 0,000 |
| **Logística C=0,1 (seleccionado)** | **0,687** | 0,045 |
| Logística C=1 | 0,679 | 0,046 |
| Árbol prof. 5 | 0,572 | 0,100 |

Prueba (15 participantes no vistos): F1 macro **0,673** (mayoritaria 0,280); falsos avisos 4,9 % (16 de 327 ventanas fluidas); dificultades no detectadas 31,2 % (39 de 125), de las cuales 11 bloqueos.

Matriz de confusión (filas = real, columnas = predicho; fluido, duda, bloqueo):
```
fluido   273  47   7
duda      16  36  15
bloqueo    7   9  42
```

**Interpretación honesta:** estos números miden qué tan bien el modelo recupera las reglas con las que se generaron los datos sintéticos. No dicen nada sobre personas reales. Su función es probar que el pipeline, la exportación y la inferencia local funcionan de punta a punta.

## Próximo paso para que el modelo tenga valor
1. Sesiones autorizadas en NAVEGA-Lab con etiquetas autoinformadas (exportación ya disponible y probada). Cada ventana etiquetada cubre la interacción con la tarea desde la respuesta anterior hasta que la persona pasa a responder; mientras responde, la medición queda suspendida, así ese tiempo no cuenta como pausa ni demora, y las ventanas no se superponen.
2. Reentrenar con `python3 -m navega_ml.train --data lab1.json lab2.json ...`; el reporte lista los orígenes en `meta.origins`; `synthetic_only` es `true` solo si todo es sintético e `includes_synthetic` es `true` si hay alguna ventana sintética (un modelo mixto no se presenta como entrenado solo con personas).
3. Comparar contra la línea de base y revisar falsos avisos antes de reemplazar `extension/model.js`.
