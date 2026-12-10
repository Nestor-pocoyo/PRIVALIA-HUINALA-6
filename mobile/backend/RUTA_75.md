# Ruta crítica hacia el 75% funcional
Objetivo: autenticación real, autorización por vivienda y consulta de saldos, pagos y comprobantes reales autorizados. No es una fecha ni porcentaje calculado por commits.
No intervenir main, producción Vercel, INDEX ni Excel originales. No subir datos de residentes, PDFs, secretos ni respaldos a GitHub público. No contratar servicios ni asumir que se permite un entorno externo.

## Decisión de arquitectura
Conservar Capacitor y PostgreSQL; evaluar el Supabase ya usado por el portal en modo de solo lectura antes de decidir si su modelo puede reutilizarse. No conceder a la app permisos administrativos ni usar RPC públicas por domicilio como autenticación. No construir un backend paralelo definitivo sin conocer las políticas y tablas actuales. El código de laboratorio puede continuar en PostgreSQL temporal y fixtures sintéticos.
El INDEX y sus reglas de cobertura siguen siendo la fuente autorizada. Reutilizar el publicador existente si es adecuado; no crear una segunda fuente de verdad. Mantener versiones de políticas y validar las diferencias con el simulador de GitHub.

## Orden de trabajo y criterio de salida
1. Inspección segura de publicador, esquema, RLS, RPC, storage y modelo de convenios (faltan tesoreria-cloud-config.js sin secretos y integracion-nube/tesoreria-cloud-sync.js). Solo metadatos o esquema redactado; nunca copiar claves o datos a GitHub.
2. En paralelo, preparar contrato v2 sintético para cobertura histórica, fechas, conceptos, anualidades, convenios, estados y recibos. Identificador estable, trazabilidad y conciliación. No representar cobertura histórica como ingreso actual.
3. Autenticación y asociación de cuentas aprobadas a viviendas; probar sesión revocada, anonimato, acceso cruzado y lectura exclusiva. Definir entorno privado autorizado antes de desplegar.
4. Importación transaccional y reconciliación: reenvíos, cambios/anulaciones, cobertura, parcialidades y fallos. No activar escritura hasta validar estrategia contra publicador existente. No imponer una nueva cuota o límite sin validar política.
5. Integrar una sola vivienda de prueba de extremo a extremo: autenticación, consulta de datos, folio y PDF privado con autorización de servidor. Fallo cerrado sin mostrar datos de otras viviendas ni usar demo como fallback de producción.
6. Extender pruebas a casos sintéticos de otras viviendas y diferencias financieras, luego piloto autorizado con datos reales en entorno privado. Validar contra INDEX, no contra supuestos.
7. Hito 75%: evidencia de autenticación y consulta real autorizada, saldos conciliados, descarga de comprobante privado, aislamiento y sincronización verificables. Detener cambios automatizados al alcanzar el hito.

## Ejecución eficiente
Agrupar archivos relacionados en un solo commit, revisar rama antes de escribir y no duplicar trabajos en curso. Pruebas rápidas de Node para reglas/contratos, SQL para integridad y RLS, navegador para UI; Android/iOS para cambios empaquetados y hitos. No usar minutos de macOS en cada ajuste exclusivo de backend. No reducir pruebas de seguridad para acelerar. No crear recursos de pago ni afirmar ahorros medidos antes de contar con resultados.
