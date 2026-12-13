# Ruta integral vigente
Fecha objetivo de planificación: 21 enero 2027; no garantía de entrega. Priorizar cierre verificable de fases 1–3 sin abandonar 4–7. La aceptación de cada fase se define en ACCEPTANCE.md.
| Fase | Entregable | Situación inicial |
|---|---|---|
| 1 | Auth real, sesiones y revocación, autorización por vivienda, integración segura INDEX | Laboratorio aprobado parcialmente; integración alojada pendiente |
| 2 | Conciliación completa, cobertura, saldos y comprobantes originales | Comparadores e importación parcial; evidencia real pendiente |
| 3 | Solicitudes, propuestas, administración, avisos, mejoras, imágenes y notificaciones | Modelos y servicios de laboratorio; API y panel pendientes |
| 4 | Regularización, anualidad y servicios residenciales | Reglas parciales y demo; integración pendiente |
| 5 | Identidad y diseño aprobados, Sistema de Bienvenida y Aprendizaje Interactivo | Prototipo parcial, activos oficiales pendientes |
| 6 | Beta integral, pruebas físicas, seguridad, accesibilidad, rendimiento, privacidad y validación del recorrido guiado | Pruebas aisladas; beta pendiente |
| 7 | Release candidate firmado, documentación, distribución | Pendiente; publicación sólo con autorización |
Los planes anteriores son antecedentes. No usar cantidad de commits como porcentaje de avance.

## Ampliación aprobada de alcance — 12 diciembre 2026
### Sistema de Bienvenida y Aprendizaje Interactivo (S6-004; fases 5 y 6)
Entregable obligatorio de la primera versión; recorrido opcional para cada residente. Implementar después de estabilizar la autenticación, la autorización por vivienda y las pantallas reales. No interrumpir S6-001 ni adelantar este módulo a los bloqueos de seguridad.
- Activar una bienvenida al primer acceso con vivienda autorizada; recorrido contextual tipo spotlight sobre los controles reales de Inicio, Vivienda, Pagos, Recibos, Perfil, regularización, mejoras, propuestas, solicitudes y notificaciones cuando existan y el usuario tenga permiso. No inventar botones, ni alterar la navegación de cinco destinos.
- Explicaciones breves en español, meta de 60 segundos; destacar elementos sin ocultar información imprescindible. Permitir avanzar, retroceder, omitir, reanudar y repetir desde Perfil/Ayuda. Ayuda contextual y novedades versionadas sin repetir el recorrido completo.
- Registrar progreso por usuario y versión con almacenamiento mínimo; no recopilar datos financieros, imágenes, datos personales innecesarios ni telemetría sin revisión de privacidad. No convertir la guía en una barrera de acceso ni generar llamadas adicionales innecesarias al servidor.
- Las acciones del recorrido no envían solicitudes, no realizan pagos, no cambian permisos ni modifican datos reales. Respetar autorización en servidor, estados de sesión, tamaños de pantalla, lectores de pantalla, contraste, foco y preferencia de movimiento reducido.
- Criterios complementarios de aceptación: verificar primer acceso autorizado, omisión, reanudación, repetición, cambio de cuenta, sesión revocada, funciones no disponibles, navegación sin acciones reales y novedades por versión. Probar Android/iOS en dispositivos físicos y con residentes de prueba de distintos niveles de experiencia; medir duración y fluidez sin degradar rendimiento. Sin defectos críticos ni bloqueos de accesibilidad antes de lanzamiento. Los resultados deben registrarse en fase 6.
No se altera la fecha objetivo de planificación por esta incorporación documental; revisar viabilidad con evidencia, sin desplazar los requisitos críticos ni afirmar que el módulo está implementado.
