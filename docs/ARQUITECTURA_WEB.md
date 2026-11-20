# Arquitectura web (extensión 0.3.0)

## Componentes

```
popup.html/js ──(activeTab + scripting)──► pestaña: NAVEGA_SCRIPTS (scripts.js)
  features.js     contrato de ventana de 30 s y 13 features (idéntico a ml/navega_ml/features.py)
  model.js        modelo exportado por ml/navega_ml/train.py (meta.synthetic_only)
  predictor.js    probabilidades (logística / árbol / mayoritaria), umbral ajustado por perfil, decide()
  profile.js      perfil funcional: empty/valid/apply/utility/rank
  observation.js  tracker de tiempo activo, contadores, secciones saladas, snapshot schema 2 y su validación
  observation-ui.js  escucha DOM: clics, repetidos, sin efecto, scroll, invalid, popstate, foco, campos sensibles
  intent.js       objetivo de la persona (p. ej. turno), pertinencia de controles, destino de enlaces y límites,
                  textos de carga/error/lista vacía y reglas específicas de sitio (SITE_RULES)
  assist.js       mapa de página, búsqueda, guía de formulario, voz, adaptaciones, oferta, siguiente paso del objetivo
                  (la guía sigue el formulario que la persona usó por última vez; si hay varios y ninguno en uso, pregunta cuál)
  content.js      panel en Shadow DOM, consentimiento, integración de todo lo anterior
background.js (service worker)
  chrome.storage.session  medición por pestaña (se borra al cerrar o cambiar de origen)
  chrome.storage.local    perfil funcional (solo si hay consentimiento)
  reinyección en el mismo origen tras navegación completa; no reinyecta si el documento sigue vivo (SPA/fragmento)
```

## Flujo
1. La persona abre la asistencia (clic en el ícono). Las ayudas manuales funcionan de inmediato.
2. Si consiente la medición, `observation-ui.js` registra solo cantidades. Cada segundo `onTick` arma la ventana de 30 s (`rawWindow`), calcula features y llama a `decide()`.
3. `decide()` ofrece ayuda solo si: ventana ≥ 15 s, ≥ 2 indicadores distintos, pasaron ≥ 90 s desde la última oferta, la oferta no fue desactivada en la pestaña y la probabilidad de necesidad supera el umbral (base del modelo + ajuste del perfil, acotado a 0,35–0,95).
4. La oferta muestra hasta dos ayudas, ordenadas por el perfil (`rank`) y el contexto (por ejemplo, guía de formulario si hay errores de validación).
5. Aceptar, rechazar, desactivar y marcar "me sirvió / no me sirvió" actualizan el perfil (si existe) y el ajuste de sensibilidad.

## Perfil adaptativo
- Contenido: preferencias de adaptación, contadores `offered/accepted/useful/not_useful` por ayuda, `offer_adjust`.
- Rechazos repetidos suben el umbral (menos ofertas); aceptaciones útiles lo bajan, siempre dentro de −0,10…+0,20.
- No guarda sitios, URLs, contenido, diagnósticos ni etiquetas clínicas. `valid()` rechaza cualquier campo adicional.

## Accesibilidad del propio panel
- Shadow DOM aislado, navegable por teclado, encabezado enfocable, `role="status"` para mensajes, `Escape` para cerrar la selección.
- Botones con texto explícito; adaptaciones con estado y botón "Restaurar".
- La oferta no roba el foco ni bloquea la página.
- Lectura con la voz del sistema; si `speechSynthesis` no existe, el panel lo indica.

## Límites técnicos
- `activeTab` solo da acceso a la pestaña tras el gesto de la persona; páginas `chrome://`, la Web Store y algunos visores no permiten scripts.
- iframes de otro origen no se analizan.
- Los nombres accesibles dependen de la calidad del marcado del sitio: un sitio sin etiquetas da resultados pobres.

## Estado de la página y reglas específicas de sitio (0.5.0)

- **Estado del sitio (general):** antes de decir «no encontramos un paso», `assist.js` distingue entre página cargando (`aria-busy`, `role=progressbar`, pantallas cortas con «Cargando…» o cambios recientes del DOM), error de carga, lista vacía y lista disponible. Mientras el sitio carga, la medición se suspende, así esa espera no cuenta como dificultad. La espera tiene un límite de 15 s; después el panel lo dice y ofrece opciones.
- **Varias opciones con el mismo nombre (general):** por ejemplo, un «Sacar turno» por fila. El panel pide elegir mostrando el texto de cada fila, con un filtro propio y, si existe, el filtro del sitio. NAVEGA-IA no decide el trámite.
- **Inicio de sesión (general):** si hay un campo de contraseña visible, el tramo termina ahí. La persona inicia sesión; NAVEGA-IA no escribe credenciales.
- **Reglas específicas (`SITE_RULES`, observadas el 18-11-2026; no implican compatibilidad con otros sitios):**
  - `www.argentina.gob.ar/turnos`: avisa que «Sacar turno» abre turnos.argentina.gob.ar, que lleva al ingreso de Mi Argentina.
  - `id.argentina.gob.ar/ingresar`: nombra la pantalla como ingreso de «Mi Argentina».
  - Si el sitio cambia, estas notas pueden quedar desactualizadas.

## Guía de un paso por vez (0.6.0)

- **Instrucción junto al elemento:** al aceptar la ayuda, `assist.js` resalta el elemento y muestra al lado una instrucción breve (por ejemplo «Completá «DNI»»). Está en un shadow DOM propio con `pointer-events: none`: no recibe clics ni tapa el elemento. Se ubica a la derecha, a la izquierda, abajo o arriba, en el primer lugar libre que no cubra el elemento ni el panel. Si el panel cubre un control o el texto de una etiqueta del elemento, y el otro lado está libre, el panel se mueve una vez.
- **Avance según el estado real:** la guía vuelve a leer la página en `change`, `focusout`, `invalid`, `popstate` y `hashchange`, y cuando el sitio marca o quita `aria-invalid`, oculta un elemento o cambia la página (`MutationObserver`). Ya no hace falta «Siguiente paso» después de cada campo. En listas y grupos, avanza solo cuando la persona elige.
- **Errores primero:** un campo con `aria-invalid="true"`, `:user-invalid` o que el navegador rechaza (formato, patrón, longitud) se explica antes que los demás, con el mensaje del sitio (`aria-errormessage`/`aria-describedby`) o el del navegador. Tener texto no alcanza para dar un campo por respondido.
- **Panel reducido:** durante la guía, el panel muestra una instrucción principal, «Pausar guía», «Salir de la guía», «Más ayudas» y «Necesito ayuda». Las demás herramientas siguen disponibles dentro de «Más ayudas».
- **Lo que no hace:** no oculta ni elimina controles del sitio, no completa datos, no elige opciones y no envía.
