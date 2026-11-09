# NAVEGA-IA

Proyecto de asistencia adaptativa durante el uso de servicios digitales reales: turnos médicos, trámites y otros sitios compatibles. NAVEGA-Lab es un laboratorio de evaluación; no sustituye el objetivo de asistencia externa.

La [tabla de correspondencia con el TEFI](docs/CORRESPONDENCIA_TEFI.md) relaciona el anteproyecto con los cambios acordados, la evidencia actual y los pendientes. Incluye el próximo incremento propuesto de observación voluntaria; esa función todavía no está implementada.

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

La extensión no oculta controles, no realiza reservas, no guarda registros, no lee valores de campos y no transmite contenido. Cambiar de página exige reactivarla. Marcos incrustados, controles dentro de Shadow DOM y aplicaciones nativas quedan fuera de esta primera implementación. Un diseño con tamaños rígidos puede necesitar ajustes específicos.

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
