# Pruebas y evaluación (0.3.0)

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
