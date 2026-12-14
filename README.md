# NAVEGA-IA · Trabajo Final Integrador 2026

**Pedro Mauricio Leandro Aramayo** · IES Nº 7 «Populorum Progressio – In. Te. La.» · Jujuy

[Descargar informe con video adjunto](https://raw.githubusercontent.com/LeandroAram/navega-ia/entrega-tefi-2026/Informe_NAVEGA-IA_TEFI.pdf) · [Video de Doctoralia Argentina (MP4, 1 min 18 s)](https://raw.githubusercontent.com/LeandroAram/navega-ia/entrega-tefi-2026/Doctoralia_Argentina.mp4) · [104 comprobaciones en Edge](docs/evidencia-tefi/edge.json) · [Métricas del modelo](ml/artifacts/report.json)

**Entrega del 14 de diciembre · Extensión 0.6.2 · Código 8b37626.** Esta rama contiene la corrección de cobertura posterior al paquete 15f09d9. Las notas de versiones anteriores en docs/ son antecedentes históricos.

NAVEGA-IA ofrece ayuda cuando detecta una posible dificultad en una página compatible. En el ejemplo, una persona intenta continuar con un DNI mal formateado. El asistente explica el requisito y avanza al siguiente campo al corregirlo. La persona decide si envía el formulario.

El informe ampliado de 31 páginas incluye el diccionario de variables, la comparación de modelos y la evaluación de las reglas de ayuda. Para reproducir las páginas 11 y 20, instalá las dependencias con `python -m pip install -r ml/requirements.txt` en un entorno virtual y ejecutá [la auditoría](ml/auditoria_tefi.py) con `python ml/auditoria_tefi.py`. Las cifras del presupuesto son estimaciones de planificación.

## Demostración local en Edge

Si recibiste el archivo **NAVEGA-IA-TEFI-2026.zip**, extraelo y abrí la carpeta **NAVEGA-IA-TEFI**. Podés omitir la descarga de GitHub. La entrega comprimida incluye **Doctoralia_Argentina.mp4** junto a este archivo. La grabación muestra el recorrido hasta la autenticación, sin reserva. También se incluye como adjunto del PDF. Para descargarlo desde el informe, usá el botón verde de las páginas 3, 22 o 31.

1. Descargar esta rama con **Code → Download ZIP** y extraerla. Desactivar copias anteriores. En `edge://extensions`, habilitar el modo de desarrollador, pulsar **Cargar descomprimida** y elegir `extension/`.
2. Desde la carpeta raíz del proyecto ejecutar `python -m http.server 8000 --bind 127.0.0.1` y abrir [el formulario ficticio](http://127.0.0.1:8000/tests/e2e/turnos/solicitar.html). La extensión usa el modelo incluido y no requiere iniciar la API.
3. Abrir la extensión. Para la guía directa elegir **Sacar un turno**. Para probar la oferta automática, iniciar en una pestaña nueva, desplegar **Medir una sesión de prueba**, aceptar e iniciar la medición sin pedir guía. Volver al formulario.
4. Esperar 16 segundos, elegir especialidad, día y modalidad, y escribir un nombre ficticio. Probar el DNI con puntos o espacios, salir del campo y reintentar continuar varias veces en esta simulación. La oferta depende de las señales registradas. El ensayo automatizado reproduce los tiempos precisos.
5. Aceptar la ayuda, corregir con `00000000`, salir del campo y completar teléfono ficticio y obra social. Detenerse en la revisión. Para apagar el servidor usar Ctrl+C.

[Oferta ante el error](docs/evidencia-tefi/proactiva-1-oferta-dni.png) · [Guía tras aceptar](docs/evidencia-tefi/proactiva-2-guia-dni.png) · [Revisión final](docs/evidencia-tefi/proactiva-3-continuacion.png)

## Evidencia y límites

Se ejecutaron 104 comprobaciones locales en Edge con perfil aislado, incluidos los casos de cobertura ausente, desactivada y disponible. El arnés de automatización usa una copia temporal con permisos ampliados para simular la activación. El manifiesto distribuido conserva permisos opcionales por sitio. La grabación previa en Doctoralia llegó al ingreso a la cuenta. No se verificó el tramo posterior, no se hizo una reserva y no hubo evaluación con personas. Los 60 perfiles son sintéticos.

Para reproducir la verificación desde PowerShell con Python, Node.js y Edge instalados, ejecutar en la raíz del proyecto

```powershell
python -m venv .venv
.venv/Scripts/python.exe -m pip install -r ml/requirements.txt
node --test tests/*.cjs
.venv/Scripts/python.exe -m unittest discover -s tests -p "test_*.py"
.venv/Scripts/python.exe tests/e2e/run_e2e.py --headless --chrome "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"
```

## Qué hace hoy (extensión Chrome/Chromium, Manifest V3)

La primera activación es manual. El permiso opcional por sitio permite reanudar automáticamente la guía en ese origen.

| Ayuda | Cómo funciona | Reversible |
|---|---|---|
| **Qué hay en esta pantalla** | Lista título, secciones (encabezados), cantidad de enlaces/botones/campos y los botones con nombre; cada elemento se puede resaltar. | Sí |
| **Buscar en la página** | Busca por nombre accesible entre encabezados, enlaces, botones, campos y grupos de opciones; resalta y lleva al elemento. | Sí |
| **Guía del formulario** | Recorre los campos uno a uno indicando qué pide cada uno y si es obligatorio. Avisa cuando un campo es sensible (contraseña, tarjeta) y que debe completarlo la persona. **No escribe ni envía.** | Sí |
| **Leer en voz alta** | `speechSynthesis` del navegador, si está disponible. | Sí |
| **Adaptaciones** | Texto grande, alto contraste, controles grandes, más espaciado y menos movimiento. | Sí, con "Restaurar" |
| **Objetivo («Quiero sacar un turno»)** | La persona indica qué quiere hacer (botón o con sus palabras). NAVEGA-IA busca en la página actual el control pertinente, lo resalta y explica el siguiente paso y a dónde lleva (otra sección, otro sitio, WhatsApp, teléfono, envío). En un formulario de turno señala el siguiente campo obligatorio vacío y se detiene antes del envío. Si no encuentra un paso claro, lo dice y deja elegir. Al cambiar de origen, el objetivo reciente se puede retomar durante 30 minutos desde su actualización. **No pulsa, no completa datos y no confirma.** | Sí, «Cambiar objetivo» o «Cerrar» |
| **Oferta automática** | Si el modelo local estima dificultad sostenida con al menos dos señales de acción distintas (una pausa sola nunca cuenta), el panel ofrece ayuda con *Sí*, *Ahora no* y *No ofrecer en esta pestaña*. Con un objetivo indicado, aceptar muestra directamente el siguiente paso. | — |
| **Pedido manual** | El botón "Necesito ayuda" está siempre disponible, haya o no oferta. | — |
| **Selección de elementos** | Modo de selección con teclado o puntero para destacar un control (heredado de 0.1). | Sí |

### Medición voluntaria (solo con consentimiento explícito)
Señales numéricas y estructurales, nunca contenido: clics, **clics repetidos** sobre el mismo control, **clics sin efecto visible**, ediciones (sin el texto), grupos de scroll e **inversiones de dirección**, **retrocesos** (`popstate`), **cambios y vueltas de sección** (incluye rutas SPA y fragmentos, identificadas con hash salado sin guardar la ruta), **errores de validación** (`invalid`/`aria-invalid`), cambios de foco y pausas largas. La medición **se pausa sola** en campos de contraseña, códigos de un solo uso, tarjetas y similares, y cuando la pestaña no está visible. Con permiso, continúa entre páginas del mismo origen y se borra al cambiar de sitio, cerrar la pestaña o pulsar "Borrar".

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
