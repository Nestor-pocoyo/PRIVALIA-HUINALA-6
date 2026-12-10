# Backend de residentes — propuesta no desplegada

PostgreSQL compatible con Supabase. El esquema sector6 es independiente de la web publicada. La app seguirá en modo demo hasta completar y validar el entorno privado.

## Principios
- Autenticación real por cuenta y asociación de vivienda aprobada por administración; conocer calle y número no concede acceso.
- Membresías revocables; no se permite que un residente se asigne una vivienda.
- RLS en todas las tablas. Solo lectura de datos de viviendas activas y solicitudes propias. No se exponen rutas de archivos, credenciales ni auditoría.
- Importes en centavos de MXN, cargos separados de pagos y aplicaciones; referencias únicas por vivienda para deduplicación.
- Un comprobante puede corresponder a un pago con varias aplicaciones. Un servicio deberá comprobar anulaciones y permisos antes de emitir una URL temporal de descarga.
- El servicio de sincronización futuro se ejecutará con identidad exclusiva y privilegios mínimos, nunca con una clave de servicio en HTML, Excel, GitHub ni en el APK.

## Pendiente antes de producción
Validar el esquema frente al INDEX y sus reglas de mensualidades/regularizaciones; definir idempotencia por lote, conflictos y reversión, y validar sumas de aplicaciones dentro de transacciones con bloqueos. No calcular elegibilidad anual ni saldo definitivo hasta validar dichas reglas. Configurar un proyecto privado de pruebas, autenticación, invitaciones, roles de tesorero y auditor, almacenamiento privado, alertas y registro de eventos, copias de seguridad y política de privacidad. No exponer el esquema en una API pública hasta revisar los permisos de cada endpoint. Las solicitudes no admiten escritura directa: falta un endpoint validado. Los registros de auditoría aún no se generan automáticamente.

## Pruebas
El workflow crea PostgreSQL desechable y simula auth.uid() con una variable de sesión. Comprueba las políticas SQL, no la autenticación JWT ni la integración de Supabase real. No se utilizan secretos de producción ni datos de viviendas reales. Ejecutar bootstrap.sql, 001_resident_schema.sql e isolation.sql en ese orden, únicamente en una BD nueva de pruebas.
