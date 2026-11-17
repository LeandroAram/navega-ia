# Correspondencia del TEFI con el desarrollo de NAVEGA-IA

Fecha de revisión: 15 de noviembre de 2026. Extensión revisada: 0.3.0.

Esta revisión relaciona el anteproyecto, las decisiones acordadas durante el desarrollo y el código existente. El proyecto conserva la finalidad de accesibilidad adaptativa mediante Machine Learning, pero cambió la prioridad de la asistencia externa y la plataforma inicial. El ciclo inteligente completo aún no está implementado.

## Fuentes y criterio de evidencia

- Anteproyecto suministrado: **NAVEGA-IA_Anteproyecto_diseno_academico.docx**, fechado el 14 de octubre de 2026. Se citan sus secciones, sin atribuir números de página no verificados.
- Código: `extension/`, `lab/`, `python/` y `tests/` de este repositorio.
- Pruebas manuales: comentarios y capturas del responsable del proyecto en Edge sobre Hospital Virtual Jujuy. No constituyen un estudio de usuarios ni demuestran mejora de desempeño.
- Acuerdos de desarrollo: asistencia durante servicios reales de distintos sectores; computadoras e iPhone además de la orientación inicial Android; incrementos pequeños y verificables.

El reglamento institucional citado por el Word no se revisó directamente en este incremento. No se afirma aprobación académica del cambio de alcance ni se fija una fecha de aprobación T0.

## Tabla de correspondencia

| Componente y sección del Word | Lo previsto en el anteproyecto | Acuerdo o decisión de desarrollo | Estado comprobado y diferencia pendiente |
| --- | --- | --- | --- |
| Finalidad, §§3.2 y 4.1 | Observar, estimar dificultad, ofrecer ayuda, registrar resultado y actualizar perfil. | Se conserva el ciclo y el control del usuario. | Solo está implementada parte de la asistencia manual; no hay ciclo inteligente completo. |
| Alcance externo, §§4.2, 6 y 6.1 | MVP Android dentro de Lab; una prueba externa complementaria. | La asistencia sobre servicios reales pasa a ser central; se propone verificar dos servicios de sectores diferentes. | Cambio sustancial para revisar con el tutor. Hay una prueba manual limitada en un sitio de salud; EJESA fue inspeccionado, sin prueba manual completa de la extensión. |
| Plataformas, §6.4 | Kotlin y Android Studio; AccessibilityService como ampliación. | Inicio técnico con extensión web en computadora; iPhone como plataforma deseada. | Extensión Chrome/Chromium 0.3.0 probada en Chrome for Testing 156 (E2E automatizado). No hay implementación Kotlin, servicio Android ni Safari/iOS: existe arquitectura y plan en `docs/ANDROID.md`, sin código. |
| Observación, §§3, 4.1 y 5.2 | Pausas, reintentos, retrocesos y ciclos; precisión táctil detallada en Lab. | Observar solo durante sesiones autorizadas; distinguir pausa de dificultad. | Implementadas señales sin contenido: clics, repetidos, sin efecto, retrocesos, cambios y vueltas de sección (SPA incluidas, hash salado), inversiones de scroll, errores de validación, foco y pausas. Pausa automática en campos sensibles. Probado en unitarias y E2E. |
| Preparación de datos, §§5.2 y 6.4 | Diccionario, validación, transformaciones y ventanas previas a la ayuda. | Python se mantiene como componente de datos y modelos. | `ml/navega_ml`: esquema `navega-windows`, validación, ventanas de 30 s, 13 features previas a la ayuda (paridad JS/Python probada); outcome excluido de features. Lab exporta el formato (probado E2E). |
| Trazabilidad, §§4.6 y 5.2 | Código de participante y sesión, versión, procedencia y etiqueta. | Se conserva la separación por participante y la identificación de datos sintéticos. | El contrato Python actual tiene código de sesión y origen; faltan participante, versión, etiqueta, contexto de ayuda y separación antes/después. No es todavía un dataset para entrenar. |
| Etiquetado, §4.5 | Rúbrica con autoinforme, observación y revisión de casos inciertos; tres estados operativos. | Se mantiene; una demora no será etiqueta automática de dificultad. | Lab permite autoinforme fácil/dudé/me trabé por ventana. Rúbrica con observación y revisión de casos inciertos, y piloto, pendientes. Los datos actuales del modelo son sintéticos. |
| Modelos, §4.4 | Regresión logística y árbol de decisión frente a clase mayoritaria; Random Forest opcional. | Se conserva esta comparación mínima. | Implementado: mayoritaria, logística (C 0,1/1/10) y árboles (prof. 3–6), selección por F1 macro en GroupKFold. Seleccionado logística C=0,1. **Solo datos sintéticos**; Random Forest no incluido. |
| Oferta de ayuda, §§4.1 y 4.4 | Predicción previa, umbral validado y aceptación o rechazo por el usuario. | Primero se verificará la observación; una regla experimental podrá servir como referencia. | Oferta automática con inferencia local, umbral exportado, evidencia mínima (15 s, 2 indicadores), cooldown 90 s, aceptar/rechazar/desactivar y pedido manual. Umbral no validado con personas. |
| Ayudas, §§4.1 y 6.1 | Controles más grandes o separados y guía paso a paso; reversibles. | Se prueban ajustes locales de controles en páginas compatibles. | Resumen de pantalla, búsqueda y resaltado, guía de formulario (sin completar ni enviar), texto grande, contraste, controles grandes, espaciado, menos movimiento; todas reversibles. Probadas en fixture y cuatro sitios públicos. |
| Simplificación, §6.1 | Reducir opciones y lectura por voz son ampliaciones. | Interés en mostrar menos opciones según la tarea, conservando información necesaria. | Lectura por voz implementada (speechSynthesis). Reducir opciones de la página no implementado: el resumen lista elementos sin ocultar nada del sitio. |
| Perfil, §§4.3 y 4.6 | Puntuación por tarea/ayuda, cantidad de observaciones y reinicio; bandit futuro. | Se conserva un perfil funcional sin etiquetas clínicas. | Perfil funcional con consentimiento en `chrome.storage.local`: preferencias, ofrecida/aceptada/útil por ayuda, ajuste de umbral acotado; ver, exportar, borrar. Sin etiquetas clínicas. Bandit no implementado. |
| Evaluación, §4.6 | Particiones por participante, F1 macro, métricas por clase, errores de oferta; pares de tareas equivalentes. | Se conserva el método y se documentará por separado la compatibilidad externa. | Implementado para datos sintéticos: partición por participante, F1 macro, métricas por clase, matriz de confusión, falsos avisos y no detectadas (`ml/artifacts/report.json`). Sin evaluación con personas. |
| Muestra, §5.1 | Piloto de 3 adultos y 12 adultos principales; 72 sesiones previstas, sujeto a revisión. | No se acordó reemplazar esas cantidades. | Son planificación, no participantes reclutados ni resultados. Revisar viabilidad si se cambia el escenario de evaluación. |
| Privacidad, §5.4 | Consentimiento, metadatos mínimos, exclusión de contenido sensible y opciones de pausa y borrado. | Se mantiene y se aplicará al registro externo. | Consentimiento separado para medición y perfil; sin valores ni texto; pausa en campos sensibles; borrado por pestaña/origen/manual; validadores rechazan campos extra. Ver `docs/PRIVACIDAD_Y_SEGURIDAD.md`. |
| Lab, §§5.1 y 6.1 | Tres tareas reproducibles, dos condiciones y ciclo completo. | Se conserva como entorno controlado para comparar y validar. | Laboratorio de evaluación con modo investigación (código de participante, autoinforme, exportación `navega-windows`). No es el producto; sus resultados no se presentan como eficacia en sitios reales. |
| Integración, §§6.3 y 6.4 | Python/FastAPI local, SQLite y demostración sin depender de Internet. | Arquitectura definitiva pendiente de alcance y mediciones. | Inferencia local en la extensión, sin Internet. FastAPI local opcional (`/model`, `/predict`, `/validate`). Sin SQLite: los datos se exportan como JSON. |
| Entrega, §§7 y 8 | Cinco fases, 13 semanas desde T0, defensa y evidencia reproducible. | Trabajo por incrementos con objetivo y prueba. | Repositorio privado en GitHub y pruebas iniciales. Sin T0 confirmado, no corresponde afirmar cumplimiento del cronograma ni porcentaje de avance total. |
| Exclusiones, §§4.2 y 6.2 | Sin diagnósticos, transacciones autónomas, integración provincial o compatibilidad universal. | Se mantienen; aspiración multiservicio con compatibilidad documentada. | No hay convenio ni integración con servidores de EJESA u hospitales. Cambiar la apariencia local no equivale a integrar la reserva de turnos. |

## Decisiones para revisar con el tutor

1. **Objetivo y pregunta de investigación:** ajustar §§2, 3.1 y 3.2 si la asistencia externa pasa a ser un entregable imprescindible. Separar la pregunta de detección de dificultad de la comprobación de compatibilidad en páginas reales.
2. **Plataforma obligatoria:** resolver si la extensión en computadora será la implementación principal o complementará Android. Definir qué evidencia de iPhone se exige en esta entrega, sin prometer igualdad de funciones entre plataformas.
3. **Límite externo verificable:** elegir dos servicios y tareas concretas. Para pruebas técnicas, no completar operaciones reales ni utilizar datos personales. Distinguir asistencia dentro del navegador de la salida a WhatsApp u otra aplicación.
4. **Evaluación controlada:** conservar Lab para comparar condiciones y evitar atribuir mejoras a la IA solo por práctica. Los resultados en Lab no prueban transferencia automática a otros sitios.
5. **Plan y prioridades:** actualizar §§4.2, 6, 6.4, 7, 8 y 9 conforme a esas decisiones. Registrar qué se posterga y cómo se conserva un ciclo completo demostrable.

Estos puntos son propuestas de ajuste, no una aprobación institucional registrada. El Word original permanece como referencia; esta tabla permite preparar una revisión explícita.

## Incremento implementado: observación voluntaria y continuidad (0.2.1)

Se implementaron consentimiento explícito, contadores numéricos, tiempos sin interacción, pausa/reanudación, borrado y descarga JSON. Se excluyen el uso del panel, la selección manual, pestañas ocultas y ventanas sin foco. No se leen valores de campos.

La prueba del usuario detectó que navegar a otra sección borraba la medición. La corrección conserva el resumen en memoria de sesión de la extensión, limitado a la misma pestaña y origen web. El origen sin ruta se conserva únicamente para aplicar ese límite y no se incluye en la exportación. Se excluye el tiempo de carga y se respeta la pausa manual. Los controles adaptados no se trasladan entre documentos. Ver el procedimiento y los límites de recuperación en README.

Pruebas automatizadas de lógica e interfaz con dobles del navegador aprobadas; verificación de esta corrección en Edge pendiente. El usuario confirmó el medidor anterior, pero eso no verifica aún la continuidad corregida. No hay clasificación, oferta automática ni estudio de eficacia. El umbral de ayuda se determinará mediante piloto y validación.

## Incremento implementado: asistente sobre sitios reales (0.3.0)

Cambio de alcance documentado en `CAMBIO_DE_ALCANCE.md`: NAVEGA-IA ayuda a usar páginas existentes; Lab queda como laboratorio. Se implementaron señales ampliadas, pipeline ML en Python con inferencia local, política de oferta, ayudas contextuales, perfil funcional y exportación del Lab. Pruebas: unitarias JS y Python, E2E en Chrome real con la extensión cargada sobre fixture local, Lab y cuatro sitios públicos sin enviar formularios (`PRUEBAS.md`).

## Cómo presentar el avance

La evidencia disponible demuestra que el ciclo técnico completo funciona de punta a punta (observar → estimar → ofrecer → ayudar → registrar en el perfil) en un navegador real y sobre sitios públicos. No demuestra utilidad para personas: el modelo se entrenó con datos sintéticos y no hubo piloto. El siguiente incremento debe ser la evaluación autorizada con Lab y sitios elegidos, y el reentrenamiento con esos datos.
