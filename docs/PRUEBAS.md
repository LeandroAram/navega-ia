# Pruebas y evaluación (0.4.0)

## 0.4.0 — Recorrido de turnos (18-11-2026)

**Versión probada: `bf4ff39c9e6cfdcc1c82dcb476c4095f2dae2884`.** Todos los resultados y la grabación de esta sección corresponden a esa revisión. Los commits posteriores a ella, si los hay, solo modifican documentación. Las cifras de corridas anteriores (85/85 en 5ade20f) quedan reemplazadas por estas.

Las tres clases de evidencia se informan por separado. Ninguna de ellas es evaluación con personas.

### 1. Simulación (`tests/e2e/turnos/`, servida localmente)
«Centro de Salud Ejemplo» es un sitio **simulado**, rotulado como tal en cada página. No envía nada: los envíos se cuentan y se cancelan. Tiene secciones Inicio, Servicios, Turnos, Mis turnos y Solicitar turno, un buscador del sitio y enlaces a WhatsApp, a teléfono y a otro sitio. Con la extensión cargada: **31/31 comprobaciones** en Chrome for Testing 156 y en Microsoft Edge 157.0.4341.60 (`run_e2e.py --only-turnos`, incluidas en la corrida completa).
- **Lectura tranquila:** desplazamiento lento, vuelta atrás para releer y una pausa de 14 s (mayor intervalo, 24 s). No aparece oferta.
- **Sin paso claro:** con el objetivo indicado en Inicio, el panel dice «No encontramos… No vamos a adivinar» y ofrece opciones. No resalta nada.
- **Navegación entre secciones:** el objetivo se conserva al pasar a Servicios. Ahí se resalta «Turnos», no «Turnos de otros organismos», ni WhatsApp, ni el botón deshabilitado «Sacar turno (sin cupos hoy)», con la explicación «otra sección de este sitio».
- **Rechazo:** señales combinadas (clics sin respuesta, idas y vueltas entre secciones, retroceso, desplazamiento arriba y abajo) generan la oferta sobre el objetivo. «Ahora no» la cierra, no reaparece enseguida y «Necesito ayuda» sigue dando el siguiente paso. Después se prueban «Pausar medición» y «Cerrar», que quita el panel, el resaltado y el objetivo guardado.
- **Aceptación y recorrido completo:**
  - Objetivo escrito con las palabras de la persona; solo se guarda el código `turno`.
  - Oferta → «Sí, mostrame el siguiente paso» → «Turnos» resaltado → «Pedir turno online». No se resalta «Consultar» ni «Cancelar»; WhatsApp aparece como otra opción y, al elegirlo, se explica que la extensión no puede acompañar dentro de WhatsApp.
  - En Solicitar turno se guía ese formulario, no el buscador. Saltea el campo de solo lectura «Centro», que ya viene completado. Señala los campos en orden: Especialidad → Día → Modalidad → Nombre y apellido → DNI → Teléfono → Obra social. Cada campo estaba vacío cuando se resaltó; la «persona» del test escribe datos ficticios.
  - «Modalidad» y «Obra social» están marcados solo con `aria-required`: se recomiendan como siguiente paso y no se omiten. En «Modalidad» se resalta una opción disponible («Presencial»), nunca la deshabilitada «A domicilio».
  - Termina en «Confirmar turno» resaltado, con «vos decidís» y «no lo pulsa». `__submits = 0`.
  - Si el botón de envío está deshabilitado, no se resalta y el panel dice que todavía no está disponible.

**Grabación (bf4ff39):** recorrido visible en Microsoft Edge 157.0.4341.60 al 100 % de zoom, con la revisión y la versión de Edge mostradas al inicio. El recorrido fue: oferta automática → aceptación → «Turnos» → «Pedir turno online» → formulario completo con datos ficticios → parada en «Confirmar turno» sin pulsarlo, con `window.__submits === 0`. «Siguiente paso» quedó visible sin desplazar el panel. Para activar la medición sí hay que desplazarlo.

### 2. Sitio real (solo lectura, `--external`)
**6/6 comprobaciones.** No se escribió ni se envió nada.
- **argentina.gob.ar/turnos:** con «Quiero sacar un turno» resalta el enlace «Sacar turno» y explica que lleva a otro sitio (turnos.argentina.gob.ar), en pestaña nueva, donde hay que volver a activar NAVEGA-IA.
- **Salida del sitio:** al seguir el enlace, el panel y el objetivo no continúan, como se explicó.
- **turnos.argentina.gob.ar, reactivado:** responde «No encontramos en esta pantalla un control claro para sacar un turno. No vamos a adivinar», con opciones para elegir. Esto muestra un límite real: la lista de trámites de esa página no se reconoce como paso hacia el turno.

### 3. Evaluación con personas
**No realizada.** El modelo sigue siendo experimental y entrenado con datos sintéticos. Que la oferta aparezca en la simulación prueba el mecanismo, no que llegue en el momento correcto para una persona. Tampoco se probó que la orientación ayude a completar un turno real.

### Unitarias nuevas
- `tests/test_intent.cjs`: reconocimiento del objetivo, pertinencia de controles y destinos (mismo sitio, otro sitio, WhatsApp, teléfono, descarga, envío) con sus límites.
- `tests/test_navigation.cjs`: el objetivo se guarda solo como código, se conserva en el mismo sitio y se borra al salir, al cerrar o al cerrar la pestaña.
- `tests/test_assistant_core.cjs`: lectura tranquila con pausas largas y desplazamientos de ida y vuelta da `insufficient_evidence`.

### Corrida completa sobre bf4ff39 (18-11-2026)
- **JS:** 8 suites, PASS.
- **Python:** 23 tests OK.
- **Chrome for Testing 156:** E2E con `--external` (headless), 91/91 (68 locales y 23 externos).
- **Microsoft Edge 157.0.4341.60:** E2E con `--external` (headless), 91/91.

## 0.3.0


## Automatizadas
| Suite | Qué cubre | Resultado |
|---|---|---|
| `tests/*.cjs` (7 archivos, Node) | features, modelo local, política de oferta (evidencia, cooldown, supresión), perfil, señales nuevas, secciones saladas, exportación; selección; worker (consentimiento, reinicio, mismo origen, SPA sin reinyección, borrado); UI de observación; Lab: el tiempo de respuesta queda fuera de la ventana etiquetada | PASS |
| `python3 -m unittest discover -s tests -p 'test_*.py'` | validador schemas 1/2; dataset, privacidad, separación por participante, métricas, candidatos, artefacto sintético, paridad JS/Python de features y decisiones, API FastAPI | 23 OK |
| `tests/e2e/run_e2e.py` | Chrome for Testing 156 con la extensión cargada sobre fixture local y NAVEGA-Lab | 37/37 |
| `tests/e2e/run_e2e.py --external` | Además: argentina.gob.ar, W3C BAD, httpbin.org/forms/post, es.wikipedia.org | 54/54 (37 locales + 17 externos) |

### E2E local (fixture + Lab)
Panel inyectado; sin medición antes del consentimiento; arranque; pausa automática en contraseña y reanudación; señales (repetidos, sin efecto, sección, revisita, retroceso, scroll); oferta automática, rechazo y cooldown; ayuda manual; resumen con nombres de botones; búsqueda; guía de formulario sin escribir ni enviar (`__submits = 0`); con un buscador del sitio antes del formulario, la guía sigue el formulario que la persona estaba usando; sin formulario en uso pregunta cuál, conserva el elegido y el paso al reabrirla y permite cambiar; adaptaciones y restauración; perfil con consentimiento, exportación y borrado; snapshot sin contraseñas, texto, URL ni nombres de sección; persistencia entre páginas del mismo origen; borrado y cierre; Lab exporta ventanas etiquetadas aceptadas por `validate_dataset` y sin el servicio/día/hora elegidos; el tiempo dedicado a responder «¿Cómo te resultó?» no aparece como pausa en la ventana y la ventana siguiente empieza después de la respuesta.

### E2E externo (solo lectura)
Resultado 54/54 (17-11-2026). En cada sitio: inyección, resumen, búsqueda, guía de formulario donde hay formulario, adaptaciones reversibles, ausencia de envío. Ningún formulario fue completado ni enviado. Hospital Virtual Jujuy no respondió desde la VM y no fue probado.

## Lo que estas pruebas NO demuestran
- Utilidad para personas reales, adecuación del momento de las ofertas o reducción de abandono.
- Validez del modelo fuera de datos sintéticos.
- Compatibilidad con sitios no listados, lectores de pantalla externos (NVDA, JAWS, TalkBack) o Firefox/Safari.

## Evaluación propuesta con personas
Sesiones autorizadas en NAVEGA-Lab y en sitios públicos elegidos, con consentimiento informado, código de participante, etiquetas autoinformadas, métricas de tarea (completitud, tiempo, ayudas aceptadas/útiles) y comparación con y sin oferta automática. Requiere aval ético antes de iniciar.

## Mejoras futuras
Datos reales y reentrenamiento; calibración de probabilidades; lectura de iframes del mismo origen; soporte Firefox; pruebas con lectores de pantalla; app Android según [ANDROID.md](ANDROID.md); publicación en la Web Store solo tras evaluación.
