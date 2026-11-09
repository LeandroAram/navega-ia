# Correspondencia del TEFI con el desarrollo de NAVEGA-IA

Fecha de revisión: 8 de noviembre de 2026. Extensión revisada: 0.1.2.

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
| Plataformas, §6.4 | Kotlin y Android Studio; AccessibilityService como ampliación. | Inicio técnico con extensión web en computadora; iPhone como plataforma deseada. | Extensión instalada y probada parcialmente en Edge. No hay implementación Kotlin, servicio Android ni aplicación Safari/iOS preparada. No se considera que una extensión de escritorio sustituya esos entregables automáticamente. |
| Observación, §§3, 4.1 y 5.2 | Pausas, reintentos, retrocesos y ciclos; precisión táctil detallada en Lab. | Observar solo durante sesiones autorizadas; distinguir pausa de dificultad. | La extensión no mide ni conserva estas señales. Lab registra eventos con tiempo transcurrido en memoria; no calcula pausas ni exporta sesiones. |
| Preparación de datos, §§5.2 y 6.4 | Diccionario, validación, transformaciones y ventanas previas a la ayuda. | Python se mantiene como componente de datos y modelos. | Existe un validador de registros agregados y dos ejemplos sintéticos. No hay ETL integrado, ventanas temporales ni exportación compatible desde Lab/extensión. |
| Trazabilidad, §§4.6 y 5.2 | Código de participante y sesión, versión, procedencia y etiqueta. | Se conserva la separación por participante y la identificación de datos sintéticos. | El contrato Python actual tiene código de sesión y origen; faltan participante, versión, etiqueta, contexto de ayuda y separación antes/después. No es todavía un dataset para entrenar. |
| Etiquetado, §4.5 | Rúbrica con autoinforme, observación y revisión de casos inciertos; tres estados operativos. | Se mantiene; una demora no será etiqueta automática de dificultad. | Rúbrica y piloto pendientes. Los clics y capturas de desarrollo no son ejemplos etiquetados. |
| Modelos, §4.4 | Regresión logística y árbol de decisión frente a clase mayoritaria; Random Forest opcional. | Se conserva esta comparación mínima. | No se entrenó ningún modelo. El validador y las ayudas manuales no son IA. |
| Oferta de ayuda, §§4.1 y 4.4 | Predicción previa, umbral validado y aceptación o rechazo por el usuario. | Primero se verificará la observación; una regla experimental podrá servir como referencia. | No existe oferta automática. Una regla por tiempo no sustituirá la comparación de modelos ni se presentará como evidencia de dificultad. |
| Ayudas, §§4.1 y 6.1 | Controles más grandes o separados y guía paso a paso; reversibles. | Se prueban ajustes locales de controles en páginas compatibles. | Extensión: selección, ampliación y restauración manual; borde anticipado y panel movible. Lab: controles grandes y guía manual. Falta asistencia contextual externa y evaluación del efecto. |
| Simplificación, §6.1 | Reducir opciones y lectura por voz son ampliaciones. | Interés en mostrar menos opciones según la tarea, conservando información necesaria. | No se implementó ocultamiento de opciones ni voz. Reconocer la intención del trámite es distinto de detectar dificultad. |
| Perfil, §§4.3 y 4.6 | Puntuación por tarea/ayuda, cantidad de observaciones y reinicio; bandit futuro. | Se conserva un perfil funcional sin etiquetas clínicas. | No hay persistencia de preferencias ni aprendizaje del efecto de ayudas. Mover el panel durante una página no constituye un perfil. |
| Evaluación, §4.6 | Particiones por participante, F1 macro, métricas por clase, errores de oferta; pares de tareas equivalentes. | Se conserva el método y se documentará por separado la compatibilidad externa. | Sin evaluación de modelos ni estudio de eficacia. Las pruebas de software verifican comportamiento técnico únicamente. |
| Muestra, §5.1 | Piloto de 3 adultos y 12 adultos principales; 72 sesiones previstas, sujeto a revisión. | No se acordó reemplazar esas cantidades. | Son planificación, no participantes reclutados ni resultados. Revisar viabilidad si se cambia el escenario de evaluación. |
| Privacidad, §5.4 | Consentimiento, metadatos mínimos, exclusión de contenido sensible y opciones de pausa y borrado. | Se mantiene y se aplicará al registro externo. | La extensión no persiste ni transmite eventos; Lab pide aceptación de prueba y guarda en memoria. Falta protocolo de investigación, conservación y consentimiento de participantes. El permiso del navegador no lo reemplaza. |
| Lab, §§5.1 y 6.1 | Tres tareas reproducibles, dos condiciones y ciclo completo. | Se conserva como entorno controlado para comparar y validar. | Hay recorrido hasta servicio, día y horario ficticios. Faltan revisión final, confirmación, condiciones comparables y ciclo integrado. |
| Integración, §§6.3 y 6.4 | Python/FastAPI local, SQLite y demostración sin depender de Internet. | Arquitectura definitiva pendiente de alcance y mediciones. | No hay API, base de datos ni inferencia conectada. La prueba de sitios reales depende de su disponibilidad; debe distinguirse del respaldo local de Lab. |
| Entrega, §§7 y 8 | Cinco fases, 13 semanas desde T0, defensa y evidencia reproducible. | Trabajo por incrementos con objetivo y prueba. | Repositorio privado en GitHub y pruebas iniciales. Sin T0 confirmado, no corresponde afirmar cumplimiento del cronograma ni porcentaje de avance total. |
| Exclusiones, §§4.2 y 6.2 | Sin diagnósticos, transacciones autónomas, integración provincial o compatibilidad universal. | Se mantienen; aspiración multiservicio con compatibilidad documentada. | No hay convenio ni integración con servidores de EJESA u hospitales. Cambiar la apariencia local no equivale a integrar la reserva de turnos. |

## Decisiones para revisar con el tutor

1. **Objetivo y pregunta de investigación:** ajustar §§2, 3.1 y 3.2 si la asistencia externa pasa a ser un entregable imprescindible. Separar la pregunta de detección de dificultad de la comprobación de compatibilidad en páginas reales.
2. **Plataforma obligatoria:** resolver si la extensión en computadora será la implementación principal o complementará Android. Definir qué evidencia de iPhone se exige en esta entrega, sin prometer igualdad de funciones entre plataformas.
3. **Límite externo verificable:** elegir dos servicios y tareas concretas. Para pruebas técnicas, no completar operaciones reales ni utilizar datos personales. Distinguir asistencia dentro del navegador de la salida a WhatsApp u otra aplicación.
4. **Evaluación controlada:** conservar Lab para comparar condiciones y evitar atribuir mejoras a la IA solo por práctica. Los resultados en Lab no prueban transferencia automática a otros sitios.
5. **Plan y prioridades:** actualizar §§4.2, 6, 6.4, 7, 8 y 9 conforme a esas decisiones. Registrar qué se posterga y cómo se conserva un ciclo completo demostrable.

Estos puntos son propuestas de ajuste, no una aprobación institucional registrada. El Word original permanece como referencia; esta tabla permite preparar una revisión explícita.

## Próximo incremento propuesto: observación voluntaria de pausas

**Objetivo:** medir intervalos sin interacción durante una sesión de prueba en la página actual. Todavía no clasificar personas ni ofrecer ayudas automáticas.

**Alcance acotado:** aviso de datos registrados, inicio voluntario, pausa/reanudación, contador visible y borrado. Mantener solo contadores y tiempos en memoria; no registrar textos, valores de campos, URL, mensajes, diagnósticos ni capturas.

**Definición que habrá que implementar y documentar:** una pausa es un intervalo sin los eventos de interacción especificados mientras la página permanece visible. Es una señal operativa, no prueba de dificultad ni medida exacta de atención. Una pestaña oculta o una sesión pausada no debe contarse como dificultad. El primer incremento se limitará a la página actual; no prometerá seguimiento entre sitios o aplicaciones.

**Criterios de aceptación:**

- Antes de aceptar no se cuentan ni conservan interacciones.
- El contador responde a una espera controlada y a los eventos definidos.
- Pausar, ocultar la pestaña y reanudar tienen un comportamiento explícito y comprobado.
- Borrar o cerrar elimina los registros de esa sesión y detiene la observación.
- La ayuda manual sigue funcionando y no se escriben ni envían formularios.
- Se prueba que valores de campos y texto de la página no entran en el registro.

El umbral de una futura oferta automática se determinará mediante piloto y validación; no se fija ahora un número de segundos como señal universal de dificultad.

## Cómo presentar el avance

La evidencia disponible demuestra una ayuda manual reversible sobre controles concretos de una página real en Edge. El aporte de Machine Learning, la observación externa, el perfil funcional y la evaluación de utilidad permanecen pendientes. El próximo incremento aborda observación; los posteriores incorporarán datos trazables, etiquetado, modelos, inferencia y evaluación.
