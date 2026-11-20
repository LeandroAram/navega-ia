# NAVEGA-IA

**Asistente inteligente de accesibilidad adaptativa que acompaña a las personas mientras usan páginas web reales compatibles.** No es una página de turnos ni un simulador: la finalidad es facilitar la autonomía digital, no reemplazar a la persona. NAVEGA-IA nunca completa formularios, nunca pulsa ni envía nada por la persona, no ingresa credenciales y no confirma trámites.

Versión actual: **0.6.0 (prueba de desarrollo)**. Lo que sigue describe solo lo implementado y probado técnicamente; lo que no fue validado con personas se indica como tal.

## Qué hace hoy (extensión Chrome/Chromium, Manifest V3)

Se activa con un clic en el ícono, sobre la pestaña actual (`activeTab`): no se ejecuta en ningún sitio que la persona no haya abierto ella misma con la extensión.

| Ayuda | Cómo funciona | Reversible |
|---|---|---|
| **Qué hay en esta pantalla** | Lista título, secciones (encabezados), cantidad de enlaces/botones/campos y los botones con nombre; cada elemento se puede resaltar. | Sí |
| **Buscar en la página** | Busca por nombre accesible entre encabezados, enlaces, botones, campos y grupos de opciones; resalta y lleva al elemento. | Sí |
| **Guía del formulario** | Recorre los campos uno a uno indicando qué pide cada uno y si es obligatorio. Avisa cuando un campo es sensible (contraseña, tarjeta) y que debe completarlo la persona. **No escribe ni envía.** | Sí |
| **Leer en voz alta** | `speechSynthesis` del navegador, si está disponible. | Sí |
| **Adaptaciones** | Texto grande, alto contraste, controles grandes, más espaciado y menos movimiento. | Sí, con "Restaurar" |
| **Objetivo («Quiero sacar un turno»)** | La persona indica qué quiere hacer (botón o con sus palabras). NAVEGA-IA busca en la página actual el control pertinente, lo resalta y explica el siguiente paso y a dónde lleva (otra sección, otro sitio, WhatsApp, teléfono, envío). En un formulario de turno señala el siguiente campo obligatorio vacío y se detiene antes del envío. Si no encuentra un paso claro, lo dice y deja elegir. El objetivo se conserva entre páginas del mismo sitio; al salir a otro sitio termina. **No pulsa, no completa datos y no confirma.** | Sí, «Cambiar objetivo» o «Cerrar» |
| **Oferta automática** | Si el modelo local estima dificultad sostenida con al menos dos señales de acción distintas (una pausa sola nunca cuenta), el panel ofrece ayuda con *Sí*, *Ahora no* y *No ofrecer en esta pestaña*. Con un objetivo indicado, aceptar muestra directamente el siguiente paso. | — |
| **Pedido manual** | El botón "Necesito ayuda" está siempre disponible, haya o no oferta. | — |
| **Selección de elementos** | Modo de selección con teclado o puntero para destacar un control (heredado de 0.1). | Sí |

### Medición voluntaria (solo con consentimiento explícito)
Señales numéricas y estructurales, nunca contenido: clics, **clics repetidos** sobre el mismo control, **clics sin efecto visible**, ediciones (sin el texto), grupos de scroll e **inversiones de dirección**, **retrocesos** (`popstate`), **cambios y vueltas de sección** (incluye rutas SPA y fragmentos, identificadas con hash salado sin guardar la ruta), **errores de validación** (`invalid`/`aria-invalid`), cambios de foco y pausas largas. La medición **se pausa sola** en campos de contraseña, códigos de un solo uso, tarjetas y similares, y cuando la pestaña no está visible. Continúa entre páginas del mismo origen y se borra al cambiar de sitio, cerrar la pestaña o pulsar "Borrar".

### Modelo de ML local
`extension/model.js` es un modelo exportado desde `ml/` (regresión logística seleccionada frente a clase mayoritaria y árboles de decisión). La inferencia corre **dentro del navegador**, sin servidor. La política exige al menos 15 s de ventana, al menos dos indicadores distintos y 90 s entre ofertas. **El modelo fue entrenado solo con datos sintéticos** (`synthetic_only: true`): sirve para probar la integración, no demuestra eficacia con personas. Ver [docs/ML.md](docs/ML.md).

### Perfil funcional (opcional, con consentimiento)
Guarda en `chrome.storage.local` preferencias no clínicas (adaptaciones que la persona activa), cuántas veces se ofreció, aceptó o se marcó como útil cada ayuda, y un ajuste de sensibilidad de las ofertas. Con eso ordena qué ayudas sugerir primero y ajusta el umbral (−0,10 a +0,20). Se puede ver, exportar en JSON y borrar desde el panel. No contiene diagnósticos, condiciones de salud, contenido de páginas ni sitios visitados.

### Compatibilidad
Probada técnicamente en Chrome for Testing 156 sobre: argentina.gob.ar, la demo de accesibilidad de W3C (BAD), el formulario público de httpbin.org y Wikipedia en español (sin enviar ni escribir nada). No se afirma compatibilidad universal. Las páginas `chrome://`, la Chrome Web Store, visores PDF y sitios que bloquean scripts de extensiones no son compatibles; el panel lo explica cuando no puede intervenir. Hospital Virtual Jujuy no respondió desde el entorno de pruebas y **no** fue probado.

## Estructura

```
extension/   Extensión MV3: features.js, model.js, predictor.js, profile.js, observation*.js, assist.js, content.js, background.js, popup.*
ml/          Pipeline Python: navega_ml/{schema,features,synthetic,train,policy,api}.py y artifacts/{model,report}.json
lab/         NAVEGA-Lab: laboratorio de práctica y evaluación (no es el producto). Modo investigación con exportación navega-windows.
python/      Validador de exportaciones de la extensión (esquemas 1 y 2)
tests/       Pruebas unitarias JS (Node) y Python; tests/e2e: navegador real con la extensión cargada
docs/        Documentación técnica y académica
```

## Uso

1. Chrome → `chrome://extensions` → Modo desarrollador → *Cargar descomprimida* → carpeta `extension/`.
2. Abrir una página compatible → clic en el ícono → *Activar en esta página*.
3. Las ayudas funcionan sin medición. Para la oferta automática: aceptar el consentimiento de medición. Para el perfil: aceptar su consentimiento por separado.

## Pruebas

```bash
for f in tests/*.cjs; do node "$f"; done                 # unitarias JS
python3 -m unittest discover -s tests -p 'test_*.py'      # validador + pipeline ML + API
python3 tests/e2e/run_e2e.py --chrome /ruta/a/chrome      # Chrome real, fixture local + NAVEGA-Lab
python3 tests/e2e/run_e2e.py --external --chrome ...      # además, sitios públicos (solo lectura)
python3 tests/e2e/run_e2e.py --only-turnos [--external] --chrome ...  # solo el recorrido de turnos (simulación y argentina.gob.ar)
cd ml && python3 -m navega_ml.train                       # reentrena y regenera extension/model.js
```

Requisitos de Python en `ml/requirements.txt` (pandas, numpy, scikit-learn, fastapi; playwright solo para E2E). Detalle y resultados en [docs/PRUEBAS.md](docs/PRUEBAS.md).

## Documentación

- [Cambio de alcance](docs/CAMBIO_DE_ALCANCE.md) — de simulador de turnos a asistente sobre sitios reales
- [Arquitectura web](docs/ARQUITECTURA_WEB.md) — componentes, flujo de datos, perfil adaptativo y accesibilidad
- [Machine Learning](docs/ML.md) — datos, features, modelos, métricas y límites
- [Privacidad y seguridad](docs/PRIVACIDAD_Y_SEGURIDAD.md) — datos, consentimiento, amenazas y riesgos
- [Pruebas y evaluación](docs/PRUEBAS.md) — qué se probó, resultados, limitaciones y mejoras futuras
- [Android](docs/ANDROID.md) — arquitectura y plan (**no implementado**)
- [Correspondencia con TEFI](docs/CORRESPONDENCIA_TEFI.md) · [Historial de incrementos](docs/HISTORIAL_INCREMENTOS.md)

## Qué no está hecho

- No hay evaluación con personas: no se sabe todavía si las ofertas llegan en el momento correcto ni si las ayudas resultan útiles.
- El modelo solo vio datos sintéticos; necesita datos reales de evaluación autorizada (NAVEGA-Lab ya los puede exportar).
- La aplicación Android no existe; solo hay arquitectura y plan.
- No está publicada en la Chrome Web Store.
