# Transferencia técnica y coordinación

## Punto de partida · 17 de diciembre de 2026

Leer [AGENTS.md](AGENTS.md) y las decisiones vigentes antes de trabajar. La sección histórica al final documenta el contexto anterior. Para el alcance vigente consultar [ROADMAP.md](ROADMAP.md), [TASKS.md](TASKS.md) y [ACCEPTANCE.md](ACCEPTANCE.md).

1. Comprobar la punta de sector6-app-dev, cambios locales y pruebas remotas. Comparar con [PROGRESS.md](PROGRESS.md) y conservar todo cambio ajeno. Evitar compilaciones duplicadas.
2. Revisar [BLOCKERS.md](BLOCKERS.md). Priorizar sesión, revocación y aislamiento por vivienda. Cuando falte un entorno autorizado, continuar en laboratorio con el siguiente caso pendiente.
3. Para Tesorería, aplicar [BUSINESS_RULES.md](BUSINESS_RULES.md). Para pantallas, comparar con [DESIGN.md](DESIGN.md) y la referencia oficial.
4. Ejecutar las pruebas pertinentes, revisar el cambio y registrar evidencia, límites y próximo caso en el relevo. Si queda tiempo, continuar con el siguiente trabajo autorizado sin esperar una confirmación rutinaria. Mantener un único escritor remoto y respetar los permisos establecidos.

### Próximo caso verificable

Revisar si ya existe una prueba que combine dos viviendas, lectura mensual, consulta de comprobantes y revocación durante una descarga. Si falta, añadirla con registros ficticios. Comprobar que la otra vivienda conserve su acceso y que una respuesta tardía no restaure datos revocados. Después continuar con la conciliación por movimiento de S6-003.

## Historial del 12 de diciembre

Estado inicial verificado: 12 diciembre 2026. Base de código be3b661895bace306f6fd63ffac5d961dff017d2 (76 commits por delante de main antes de esta documentación); CI de código e aislamiento SQL aprobadas para esa base: runs 48883866297 y 48883866276. No equivalen a validación de producción.
S6-001 cerrado por revisión técnica: commit dbcdd40e2c929d05af1c6d3163a1246ef608d6d1; CI código 49046461721, SQL 49046461776 y Auth local 49046461753 exitosas. No acredita producción. Fase 1 abierta: verificador alojado de sesión de mínimo privilegio pendiente.
Encargo prioritario S6-001B (autorizado 12 diciembre 2026): cierre integral de fase 1 conforme a TASKS.md y ACCEPTANCE.md. Codex trabaja localmente con autonomía para cambios menores y pruebas sintéticas; ChatGPT revisa y coordina validación alojada. S6-002A queda en espera; conservar todo avance local sin mezclarlo con S6-001B. No cambios remotos simultáneos. El usuario iniciará el encargo en Codex y compartirá resultados. La documentación no acredita ejecución. Antes de iniciar, verificar HEAD y preservar cambios locales. No crear otra rama remota ni push sin revisión. No desplegar ni modificar Supabase alojado sin revisión previa; autorización limitada a pruebas controladas con datos ficticios.
Formato de entrega: base SHA; archivos y diff; comandos y resultados; pruebas no ejecutadas; problemas pendientes; recomendaciones; commit local si procede. Los resultados privados deben permanecer fuera del repositorio público. La aceptación y la integración remota son pasos separados.
