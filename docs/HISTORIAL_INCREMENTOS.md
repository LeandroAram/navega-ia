> Historial: este era el README de los incrementos 0.1–0.2.1. El estado vigente está en el README principal.

# NAVEGA-IA

Proyecto de asistencia adaptativa durante el uso de servicios digitales reales: turnos médicos, trámites y otros sitios compatibles. NAVEGA-Lab es un laboratorio de evaluación; no sustituye el objetivo de asistencia externa.

La [tabla de correspondencia con el TEFI](docs/CORRESPONDENCIA_TEFI.md) relaciona el anteproyecto con los cambios acordados, la evidencia actual y los pendientes. Incluye la observación voluntaria implementada y los pendientes de investigación.

## Incremento 0.2.1 — medición voluntaria y continuidad entre secciones

Al aceptar **Medir una sesión de prueba**, se registran tiempo activo, intervalos sin interacción y cantidades de clics, ediciones y grupos de desplazamientos. Se suspenden los tiempos al usar el panel, elegir un control, ocultar la pestaña o quitarle el foco. Una espera no se interpreta como dificultad. Se puede pausar, borrar y descargar un resumen JSON, validable con `python python/validate_observation.py <archivo.json>`.

Se corrigió el reinicio que el usuario detectó al navegar: una sesión iniciada continúa en la misma pestaña y el mismo origen (protocolo, dominio y puerto). El panel vuelve a abrirse al terminar de cargar la sección; conserva contadores, tiempos acumulados y pausa manual. El intervalo actual comienza de nuevo; la carga no se contabiliza. Las adaptaciones manuales de controles pertenecen a cada documento y no se trasladan a otros botones.

La extensión usa `storage.session`, en memoria temporal del navegador, y el permiso `storage`. Conserva únicamente el resumen numérico, el origen sin rutas ni búsquedas y los identificadores técnicos de pestaña/documento. No usa almacenamiento del sitio, sincronización ni servidores. Cerrar la ayuda, borrar la medición, cerrar la pestaña o salir a otro origen elimina la sesión. Reiniciar el navegador o recargar/desactivar la extensión también borra esa memoria. Una pestaña nueva no hereda la sesión. Los sitios que abren WhatsApp u otra aplicación quedan fuera.

Se guarda un punto de recuperación cada segundo y al interactuar, pausar o abandonar la página. Un cierre abrupto puede perder datos posteriores al último guardado completado; no es un registro infalible. No se conserva un historial de páginas. La exportación no incluye el origen web y no es un dataset etiquetado para entrenar.

**Actualizar y comprobar en Edge:**

1. En `edge://extensions`, pulsar **Volver a cargar** y comprobar versión **0.2.1**.
2. Recargar la página del servicio y activar NAVEGA-IA. Aceptar e iniciar una nueva medición.
3. Hacer clic fuera del panel, esperar unos segundos y navegar con un enlace normal a otra sección del mismo sitio. No activar **Elegir un control** para esta prueba de navegación.
4. Comprobar que el panel reaparece y que el tiempo acumulado y los contadores continúan. La selección manual de un control es una acción diferente.
5. Repetir con la medición pausada; debe seguir pausada. Comprobar recarga y Atrás/Adelante.
6. Detener y borrar; recargar y comprobar que no se inicia ninguna medición. No enviar trámites durante esta comprobación.

Validación automatizada: pruebas de ayudas manuales, observación, interfaz y continuidad con dobles del navegador; 10 pruebas Python. Se comprueban consentimiento, exclusión del contenido de campos, restauración, pausa, reinicio del trabajador de la extensión, rechazo de mensajes de documentos anteriores, límite entre sitios y borrado. Pendiente: verificar esta corrección instalada en Edge. No se presenta como prueba de compatibilidad general o de eficacia.

## Incremento 0.1.2 — panel compacto y cambio de lado

El panel reduce textos repetidos y coloca las instrucciones completas en **Cómo usar y privacidad**. La cabecera mantiene **Mover a izquierda/derecha** y **Minimizar**. El área de contenido tiene desplazamiento independiente y el cierre queda fuera de esa área. Los controles conservan un mínimo de 44 píxeles de altura.

El cambio de lado conserva la selección; minimizar cancela la búsqueda de un control, conservando las adaptaciones hasta restaurarlas. Se comprobaron estos estados mediante las pruebas de lógica. El usuario mostró el panel actualizado en Edge y confirmó el cambio de lado y minimizar/mostrar. Esta comprobación es de funcionamiento, no de eficacia ni compatibilidad general.

Para actualizar: cerrar y restaurar, pulsar **Volver a cargar** en la tarjeta de la extensión, comprobar **0.1.2**, recargar la página y activar la ayuda de nuevo.

## Incremento 0.1.1 — selección más clara

El modo de selección muestra un aviso destacado que pide elegir un control fuera del panel. Un borde punteado anticipa el control al pasar el cursor o enfocarlo con el teclado. Escape, Cancelar, Minimizar y Cerrar limpian la indicación. No se añadieron permisos, transmisión de datos ni decisiones automáticas.

Para actualizar una instalación local: cerrar y restaurar la ayuda en la página, pulsar **Volver a cargar** en la tarjeta de la extensión, recargar la página de prueba y activar NAVEGA-IA de nuevo. La tarjeta debe mostrar 0.1.1.

Pruebas de lógica: `node tests/test_extension.cjs`. Cubren instrucciones, preselección, exclusión del panel y controles deshabilitados, Escape, restauración y eliminación de listeners. Usan un doble de DOM; no sustituyen una prueba visual en Edge.

La versión 0.1.0 fue probada manualmente por el usuario en Edge sobre el enlace Inicio de Hospital Virtual Jujuy: informó selección, ampliación y restauración correctas. En 0.1.1, una captura del usuario mostró el aviso destacado y el borde punteado en Servicios. Es evidencia limitada a esos controles, no validación general de sitios.

## Componentes

- `extension/`: primera prueba de extensión para Chrome/Edge. JavaScript, HTML y CSS permiten actuar sobre controles de la página. Activación manual en la pestaña actual mediante `activeTab`, sin acceso permanente a todos los sitios. Permite seleccionar un control, agrandarlo y restaurarlo. Prueba manual limitada según el registro anterior; compatibilidad general pendiente.
- `lab/`: laboratorio web, hasta selección de servicio, día y horario ficticios. Guarda eventos solo en memoria; aún no exporta el formato de Python.
- `python/`: validador inicial de registros numéricos para preparar datos. Python será el componente de preparación, entrenamiento y evaluación. No hay un modelo entrenado ni inferencia conectada todavía.
- `tests/`: pruebas del contrato de datos y sus restricciones.

## Ejecutar Python

Requiere Python 3.10 o posterior. Este módulo utiliza solo la biblioteca estándar.

```sh
python python/validate_sessions.py python/example.synthetic.json
python -m unittest discover -s tests -v
```

El ejemplo es sintético y no demuestra eficacia. El validador rechaza campos adicionales para impedir que entren textos de formularios, contraseñas o diagnósticos por este contrato. Esto no reemplaza la revisión de privacidad del sistema completo.

## Probar la extensión en computadora

1. Descargar o clonar este repositorio en una carpeta.
2. Abrir la página de extensiones de Chrome o Edge y habilitar el modo de desarrollador.
3. Elegir **Cargar descomprimida** y seleccionar `extension/`.
4. Abrir una página pública de prueba, pulsar NAVEGA-IA y **Activar en esta página**.
5. Elegir un control y luego agrandarlo. **Cerrar y restaurar** revierte los cambios y elimina los listeners.

En esta prueba no completar datos personales ni enviar formularios. El modo de selección intercepta el clic normal, pero no garantiza bloquear acciones de sitios que reaccionen antes a eventos de puntero. No usarlo todavía sobre pagos, envío de solicitudes o botones de confirmación real.

La extensión no oculta controles, no realiza reservas, no lee valores de campos y no transmite contenido. La medición consentida conserva un resumen temporal y permite continuar entre secciones del mismo origen; sin una sesión iniciada, cambiar de documento exige reactivar la ayuda. Marcos incrustados, controles dentro de Shadow DOM y aplicaciones nativas quedan fuera de esta primera implementación. Un diseño con tamaños rígidos puede necesitar ajustes específicos.

## iPhone

La ruta prevista es Safari Web Extension. Apple permite reutilizar tecnologías web, pero se necesita empaquetado, revisión de compatibilidad y pruebas en Safari/iPhone. Esta carpeta no es una aplicación iOS instalable y no se probó en iPhone. No controla aplicaciones nativas como WhatsApp.

## Evidencia y próximos pasos

Se inspeccionaron las páginas públicas de Hospital Virtual Jujuy y trámites de EJESA en el navegador: se observaron un selector HTML de hospitales y un enlace con manejador de clic para categorías comerciales. El flujo de salud consultado deriva a WhatsApp. Inspección no equivale a validación de la extensión ni a completar un turno.

1. Validar la extensión instalada en dos servicios reales y comprobar restauración y navegación, sin enviar trámites.
2. Corregir compatibilidad y evaluar ayudas de orientación y simplificación sin ocultar información necesaria.
3. Definir consentimiento, variables, etiquetas y exportación compatible con Python.
4. Comparar modelos en Python con particiones por participante y conectar la inferencia.
5. Preparar y probar Safari/iPhone; documentar por separado Android y aplicaciones nativas.

Fuentes técnicas: https://developer.chrome.com/docs/extensions/develop/concepts/content-scripts y https://developer.apple.com/documentation/safariservices/safari-web-extensions

## 0.4.0 — Recorrido de turnos (en revisión)

Objetivo del incremento: demostrar que, si una persona tiene dificultades para sacar un turno, NAVEGA-IA ofrece ayuda y, al aceptarla, la orienta con un paso concreto en la página real. No se agregaron otras funciones.

- Objetivo explícito («Quiero sacar un turno», botón o texto libre) y siguiente paso: control pertinente resaltado, explicación del destino y de los límites (otro sitio, WhatsApp, envío). Si no hay un paso claro, lo dice y deja elegir.
- En el formulario de turno: siguiente campo obligatorio vacío, hasta antes del envío final, que decide la persona.
- El objetivo se conserva entre páginas del mismo sitio y termina al salir del sitio o cerrar el panel.
- Política de oferta: una pausa nunca cuenta como evidencia; hacen falta dos señales de acción distintas.
- Pruebas: simulación de un centro de salud (`tests/e2e/turnos/`) y lectura en argentina.gob.ar/turnos. Sin evaluación con personas.

## 0.5.0 — Recorrido real en argentina.gob.ar hasta Mi Argentina (en revisión)

- Estados del sitio: cargando (con espera limitada y medición suspendida), error, lista vacía y lista disponible.
- Lista de trámites: la persona elige el trámite; el panel no decide.
- Recorrido real: argentina.gob.ar/turnos → turnos.argentina.gob.ar → ingreso de Mi Argentina. La asistencia se interrumpe al cambiar de dominio y se explica cómo reactivarla.
- Grupos de opciones: se resalta el grupo completo y se aclara que cualquiera de las opciones disponibles sirve.
- La simulación se mantiene como prueba de regresión. Llegar al inicio de sesión no es obtener un turno.

## 0.6.0 — Guía de un paso por vez (en revisión)

- Instrucción breve junto al elemento resaltado, que no lo tapa ni bloquea su uso.
- Avance automático según el estado real de la página; las elecciones las hace la persona.
- Los errores de validación del sitio o del navegador se explican primero.
- Panel reducido durante el acompañamiento, con pausa, salida y «Más ayudas».
- El resaltado se actualiza si cambia la página, desaparece el elemento o la persona vuelve atrás.
- Comparación antes/después reproducible: `tests/e2e/compare_guide.py` (solo simulación).
- La medición y su formato no cambiaron: las exportaciones siguen con `extension_version` 0.5.0, y no se modificaron `ml/`, `python/` ni el Lab (entregables de Minería de Datos).
