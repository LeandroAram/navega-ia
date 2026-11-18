# Privacidad, seguridad y riesgos

## Qué se guarda
| Dato | Dónde | Cuándo se borra |
|---|---|---|
| Contadores de medición y tiempos | `chrome.storage.session`, por pestaña | Al cerrar la pestaña, cambiar de origen, pulsar "Borrar" o cerrar el navegador |
| Identificadores de sección | Hash con sal aleatoria por sesión (no reversible a la ruta) | Igual que la medición |
| Origen técnico de la pestaña | Solo para validar el límite de mismo origen; nunca se exporta | Igual que la medición |
| Perfil funcional | `chrome.storage.local`, solo con consentimiento propio | "Borrar perfil" o desinstalar |

## Qué nunca se lee ni se guarda
Valores de campos, texto escrito, contraseñas, códigos, datos bancarios o de tarjeta, mensajes, información médica, URLs completas, búsquedas, contenido de la página. `assist.js` lee la **estructura** (encabezados y nombres de controles) solo para mostrársela a la persona en el momento; no la almacena ni la transmite. La exportación (`exportSummary`) y los validadores rechazan cualquier campo fuera del esquema. El objetivo escrito por la persona («Quiero sacar un turno») no se guarda: solo se conserva el código reconocido (`turno`) en la memoria de sesión de la pestaña mientras siga en el mismo sitio. Para indicar el siguiente campo de un formulario, `assist.js` usa las marcas de validez del navegador (`validity.valueMissing`, `aria-invalid`), que dicen si un campo obligatorio está vacío o con error, nunca qué contiene. En opciones (radio, casilla) usa solo si hay alguna marcada. En campos marcados únicamente con `aria-required`, donde el navegador no da esa marca, los considera respondidos cuando la persona los editó en esta página (el evento, no su contenido). Las direcciones de los enlaces se leen solo para explicar a dónde llevan; no se siguen ni se guardan.

## Lo que NAVEGA-IA no hace
No completa ni envía formularios, no pulsa controles, no ingresa credenciales, no confirma trámites ni reservas, no opera con dinero, no simula ser la persona, no diagnostica ni clasifica por salud, no se conecta a bases gubernamentales.

## Seguridad
- Permisos mínimos: `activeTab`, `scripting`, `storage`. Sin `host_permissions` en la extensión publicada (la copia de pruebas E2E los agrega solo para automatizar).
- El service worker valida remitente, pestaña, frame, `documentId`, ciclo de vida y origen; descarta escrituras viejas y snapshots inválidos.
- Panel en Shadow DOM; los eventos del panel no cuentan como medición.
- Sin red: no hay `fetch` a servidores; la API FastAPI escucha solo en `127.0.0.1` y es opcional.

## Riesgos y mitigaciones
| Riesgo | Mitigación actual | Pendiente |
|---|---|---|
| Ofertas molestas o en mal momento | Evidencia mínima, cooldown, "No ofrecer en esta pestaña", ajuste por perfil | Validar con personas |
| Modelo sin validez real | Marcado `synthetic_only`; documentado | Datos de Lab autorizados |
| Sitios que cambian su DOM | La ayuda se recalcula en cada uso | Monitorear sitios objetivo |
| Interpretación del perfil como diagnóstico | Solo contadores de uso de ayudas; sin etiquetas clínicas | Revisión ética externa |
| Falsa sensación de compatibilidad | Lista explícita de sitios probados | Pruebas por sitio antes de afirmar soporte |
