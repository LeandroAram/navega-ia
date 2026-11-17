# Cambio de alcance (0.2.1 → 0.3.0)

## Antes
Hasta 0.2.1 el trabajo visible giraba en torno a NAVEGA-Lab, una práctica ficticia de selección de servicio, día y horario, y a una extensión que principalmente **medía** eventos con consentimiento. No había modelo entrenado, oferta automática ni perfil.

## Ahora
NAVEGA-IA es **una tecnología que ayuda a usar páginas y aplicaciones que ya existen**. El producto es el asistente que se activa sobre sitios reales compatibles. Concretamente:

| Área | 0.2.1 | 0.3.0 |
|---|---|---|
| Dónde ayuda | Principalmente en el Lab | Cualquier página compatible que la persona abra |
| Ayudas | Selección y resaltado | Resumen de pantalla, búsqueda, guía de formularios, lectura en voz, adaptaciones reversibles |
| Medición | Clics, ediciones, scroll, foco, pausas | + clics repetidos, sin efecto, retrocesos, secciones/SPA, inversiones de scroll, errores de validación, pausa en campos sensibles |
| IA | Ninguna | Modelo exportado desde Python, inferencia local, política de oferta con evidencia mínima y cooldown |
| Perfil | Ninguno | Perfil funcional no clínico, con consentimiento, ver/exportar/borrar |
| Lab | Práctica | Laboratorio de evaluación: etiquetas autoinformadas y exportación `navega-windows` |

## Lo que no cambió
- La persona decide y actúa. NAVEGA-IA explica, resalta, lee y adapta; no completa, no pulsa, no envía, no confirma, no reserva.
- Sin diagnóstico ni clasificación de personas por condiciones de salud.
- Sin servidor externo: todo corre en el navegador. La API FastAPI es opcional y local, para análisis.

## Rol de NAVEGA-Lab
NAVEGA-Lab queda como **laboratorio de investigación**: un entorno controlado para generar sesiones etiquetadas por la propia persona ("fácil", "dudé", "me trabé"), probar ayudas y alimentar el entrenamiento. Sus resultados son de laboratorio y no se presentan como eficacia en sitios reales.
