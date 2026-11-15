# Android: arquitectura y plan (NO implementado)

> Estado: **no existe código Android en este repositorio.** Este documento define cómo se construiría, reutilizando lo hecho en la web. Nada de lo aquí descrito debe presentarse como funcionando.

## Arquitectura propuesta
| Pieza | Tecnología | Equivalente web |
|---|---|---|
| Servicio de asistencia | `AccessibilityService` (Kotlin) con `canRetrieveWindowContent` | content scripts |
| Mapa de pantalla | Recorrido de `AccessibilityNodeInfo`: texto, `contentDescription`, clase, `isClickable`, `isEditable`, `isPassword` | `pageMap()` |
| Señales | `TYPE_VIEW_CLICKED`, `TYPE_VIEW_SCROLLED`, `TYPE_WINDOW_STATE_CHANGED` (pantallas), contadores sin texto; pausa si `isPassword` o paquete de banca en lista de exclusión | `observation-ui.js` |
| Features + modelo | Mismo contrato de 13 features; `model.json` leído en Kotlin (logística = producto punto + softmax) | `features.js`, `predictor.js` |
| Ayudas | Overlay `TYPE_ACCESSIBILITY_OVERLAY` para resaltar nodos, TTS de Android, guía de campos | `assist.js` |
| Perfil | DataStore cifrado local, mismo esquema que `profile.js` | `chrome.storage.local` |
| Consentimiento | Pantalla propia + activación explícita del servicio en Ajustes de Accesibilidad | panel |

Restricciones: no usar `performAction` para pulsar o escribir por la persona; respetar `FLAG_SECURE`; declarar el uso ante Google Play (política de AccessibilityService) solo si se publica.

## Plan concreto
1. **Esqueleto** (1–2 semanas): proyecto Kotlin, servicio de accesibilidad, pantalla de consentimiento, log local de contadores. Prueba: emulador con app de ejemplo.
2. **Mapa y ayudas** (2–3 semanas): resumen de pantalla, búsqueda y resaltado, TTS. Prueba: instrumentación con apps propias de prueba.
3. **Modelo** (1 semana): cargar `model.json`, test de paridad contra `ml/navega_ml/policy.py` con los mismos vectores.
4. **Perfil y ofertas** (1–2 semanas): DataStore, política de oferta idéntica a la web.
5. **Evaluación** (a definir): sesiones autorizadas; sin apps bancarias ni de salud en pruebas.

Criterio para declararlo implementado: APK compilado, tests de instrumentación en CI y prueba manual documentada en al menos dos apps reales.
