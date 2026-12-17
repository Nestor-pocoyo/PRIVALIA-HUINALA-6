# Bloqueos y trabajo independiente

Revisar cada dependencia al inicio de la ejecución. Actualizar o retirar una fila cuando exista evidencia que la resuelva.

| Dependencia | Condición para retomar | Trabajo disponible mientras tanto |
| --- | --- | --- |
| Autenticación alojada | Entorno aislado autorizado y verificación de sesión con permisos mínimos | Probar revocación, cierre de sesión y cambios de vivienda durante consultas pendientes |
| INDEX y comprobantes | Corte autorizado, vinculación verificable y lectura privada del original | Probar conciliación por movimiento, reimportación, folios repetidos y diferencias de un centavo |
| Avisos en teléfono | Configuración autorizada de entrega y dispositivos de prueba | Probar vencimientos, prórrogas y deduplicación persistente |
| Validación final | Dispositivos físicos y entorno autorizado para carga | Revisar accesibilidad, estados vacíos, recuperación y reversión con datos sintéticos |

Si una ejecución no logra consultar GitHub, registrar el error concreto y revisar el trabajo local disponible. No atribuir el fallo a un permiso sin comprobarlo. Evitar escrituras remotas hasta reconciliar la base. Mantener intactos producción, main, Vercel y los archivos originales.
