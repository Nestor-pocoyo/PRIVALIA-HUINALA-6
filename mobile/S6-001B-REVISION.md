# S6-001B — preparación integral de fase 1

Base: `bf7adc02b5b56e08b7b8342e62f9f60b3a7eda06`, rama `sector6-app-dev`. Desarrollo aislado de S6-002A; sin push, despliegue, credenciales privilegiadas ni datos reales. Este documento y los SQL son propuestas de revisión, no autorización de ejecución alojada. La fase 1 sigue abierta hasta cumplir ACCEPTANCE, CI, validación alojada autorizada y revisión de ChatGPT.

## Verificación de sesión y aislamiento

`session-check-lab.sql` crea una función de lectura, en esquema privado, que devuelve solo un booleano sobre la existencia de una sesión para el usuario verificado y `not_after`; no concede SELECT sobre `auth.sessions` al servidor ni a clientes. `sql-session-checker.mjs` usa una sola consulta parametrizada y rechaza respuestas ambiguas, errores y esperas agotadas. El servicio piloto sigue verificando el token con Auth antes de decodificar sus claims, y vuelve a comprobar sesión y vivienda antes de entregar la publicación.

**Limitación obligatoria:** en Supabase la fila de sesión puede permanecer después de expirar por inactividad o tiempo máximo, y la política de sesión única también requiere evaluación específica. El adaptador no modela esas políticas: exige una configuración explícita `confirmed-no-extra-session-policies`, que solo puede usarse si un operador autorizado ha comprobado que están desactivadas y que el comportamiento de `not_after` corresponde a la versión desplegada. La cadena de configuración es una declaración del operador, no una comprobación automática. Si hay políticas activas o no se conocen, no habilitar el servicio: falta un verificador compatible. El timeout JavaScript limita la espera, pero no cancela por sí solo una consulta ya enviada; el pool debe aplicar `statement_timeout`, límites de conexiones y cancelación.

`readonly-pool.mjs` acepta un pool inyectado y solo permite tres sentencias parametrizadas: sesión, viviendas y publicación. Cada consulta usa una transacción `READ ONLY`, `statement_timeout` local y timeout de adquisición; una conexión que llega tarde se descarta. S6-001C agregó límites para cada operación y descarte de la conexión ante timeout; el driver y la red todavía deben verificar la cancelación real. `tls-pool-config.mjs` prepara configuración TLS estricta y límites, pero no crea ni configura el pool de producción. La infraestructura real y la política de retención siguen pendientes de revisión.

Composición prevista, exclusivamente con dependencias ya aprobadas en un laboratorio: crear `db` con `createReadOnlyPool({pool})`, crear `checkSession` con `createSqlSessionChecker({db,policy})` tras verificar la política, y pasar ambos a `createPilotReadService`. S6-001C fija `maxHomes` en 1. No usar un pool privilegiado ni una política declarada sin comprobar.

`pilot-multi-scope-lab.sql` permite concesiones explícitas a varios usuarios de una única vivienda, impuesta también por restricción SQL; una membresía compartida no concede por sí sola el alcance piloto. S6-001C impide ampliar el piloto por configuración. Se prueban separación entre viviendas, residentes de la misma vivienda sin concesión, revocación de membresía y de concesión. Los cambios de permisos se comprueban nuevamente, pero no hay garantía atómica frente a una revocación posterior a la última comprobación.

## INDEX y recuperación

La lectura reutiliza la publicación existente; no escribe INDEX ni Excel, no interpreta la publicación como saldo conciliado ni entrega rutas privadas. El lector rechaza estados de pago no reconocidos y metadatos inválidos. La fuente, identificadores persistentes, RLS, integridad de publicación y el publicador real aún deben validarse en un entorno autorizado; conciliación completa y comprobantes originales corresponden a fase 2.

La recuperación opcional usa un controlador y pantalla privados; no cambia la entrada demo. La solicitud devuelve un mensaje genérico y la actualización usa el token de recuperación capturado, no una cuenta seleccionada posteriormente. Tras actualizar se intenta cerrar la sesión de recuperación; si falla, el resultado es incierto y se pide iniciar sesión o solicitar otro enlace. El controlador debe usar una **instancia de Auth exclusiva** para recuperación. No se ha integrado un SDK real en la aplicación ni configurado un enlace de producción.

El flujo PKCE necesita conservar el verificador al abrir el correo. `recovery-pkce-storage.mjs` persiste solo las claves de verificador e índice, con caducidad comprobada al leer, a través de un almacén seguro inyectado; las sesiones permanecen en memoria. La eliminación al caducar es diferida: una clave abandonada que nunca se lea puede permanecer en el almacén; se necesita retención/borrado garantizado por la plataforma antes de su uso real. Para que el SDK use el adaptador debe configurarse con `persistSession:true`, `storage` y `storageKey` iguales a los del adaptador, `flowType:'pkce'` y una instancia separada; esto no implica persistir la sesión en el almacén seguro. Faltan implementación OS-backed para Android/iOS, gestión de reinstalación/cambio de dispositivo, protección de enlaces y pruebas físicas. No usar localStorage como almacén seguro. La recuperación se probó con SDK 2.120.0 y red simulada, no con correo ni Auth alojado. Revisar la semántica de revocación del proveedor para operaciones directas de recuperación y no mezclar este cliente con la sesión ordinaria.

## Pruebas reproducibles

- `npm run check` con Node 22.24.0 en Windows: 152 casos, 149 aprobados, 0 fallos y 3 pruebas de disco POSIX omitidas; esas pruebas permanecen obligatorias en Linux.
- `PGLITE_ENTRY=<ruta a @electric-sql/pglite@0.3.14/dist/index.js> node tests/phase1-embedded-lab.mjs`: SQL, funciones de alcance, rol restringido y HTTP con Auth simulado. PostgreSQL embebido serializa llamadas: no certifica carreras multi-conexión.
- `SUPABASE_ENTRY=<ruta a @supabase/supabase-js@2.120.0/dist/index.mjs> node tests/recovery-sdk-lab.mjs`: SDK y PKCE reales con red y almacén seguro simulados, sin correo real.
- `PLAYWRIGHT_ENTRY=<ruta a playwright-core@1.56.1/index.mjs> CHROME_PATH=<ruta a Chrome> node tests/password-recovery-browser.mjs`: UI local y Auth simulado.
- Los workflows de SQL y Auth real de laboratorio incluyen los nuevos archivos, pero no se ejecutaron en este diff. El runner de Auth existente crea credenciales temporales ficticias para su fixture y usa una conexión administrativa solo para preparar datos: no es una conexión de aplicación ni se ha ejecutado en esta intervención.

Las tres pruebas opcionales de PostgreSQL embebido, SDK con red simulada y navegador local finalizaron correctamente. Se verificó la sintaxis JavaScript de `local-auth-integration.mjs`; no hay Bash, Docker ni `psql` local para ejecutar el flujo de Auth real. La CI anterior corresponde a otro commit y no valida este diff.

## Estado frente a aceptación de fase 1

| Criterio | Evidencia y estado |
|---|---|
| Identidad y recuperación | Controlador y UI opcionales, SDK PKCE y navegador con Auth simulado; faltan Auth/correo real en laboratorio, almacenamiento seguro nativo y enlaces físicos. |
| Revocación de sesión | Consulta restringida, expiración `not_after` y logout probados con tabla sintética; falta verificar configuración y permisos de Supabase alojado. |
| Membresía y aislamiento | Concesiones explícitas por usuario/vivienda y lectura SQL con rol restringido probadas con datos ficticios; faltan pruebas con conexiones PostgreSQL independientes y entorno alojado. |
| INDEX de solo lectura | Proyección y rechazo de metadatos inválidos probados sobre publicación sintética; faltan revisión del publicador y correspondencia de fuente autorizada. |
| CI y aceptación | Cambios de workflow preparados; pendientes ejecución de CI tras revisión, validación aislada autorizada y aprobación final de ChatGPT. |

## Preparación de migración y validación alojada — detenerse antes de ejecutar

1. ChatGPT revisa el diff, `SECURITY DEFINER`, RLS, el propietario y los privilegios mínimos. Confirmar sin leer datos reales que el rol creador puede acceder a las columnas requeridas de `auth.sessions`, que `anon`/`authenticated` no pueden acceder al esquema privado y que el servidor no tiene SELECT directo. No conceder permisos administrados de Auth ni claves privilegiadas al cliente.
2. Confirmar versión y configuración efectiva de sesiones; si existe inactividad, timebox o sesión única, mantener deshabilitado el adaptador hasta implementar y probar un verificador que cubra esa configuración. Revisar que los esquemas, tablas y publicador de INDEX reales correspondan al contrato; ante dudas, detener.
3. En una futura tarea autorizada, generar una migración formal con la CLI de Supabase en un entorno aislado y revisar su SQL, propietario, RLS, funciones y rollback. Los archivos `*-lab.sql` son borradores, no migraciones listas para producción. No crear recursos de pago.
4. Tras autorización expresa, validar con cuentas y viviendas ficticias: login válido/inválido, expiración, recuperación PKCE, logout y revocación de sesión, membresía y concesión, misma vivienda con y sin concesión, consulta cruzada, errores de Auth/BD y ausencia de caché o rutas privadas. Revisar que nada se escriba en INDEX/Excel ni registros reales.
5. Configurar y auditar pool limitado, TLS, timeouts, límites de tasa, origen/CSP privado, almacenamiento seguro y enlaces universales de recuperación. Validar SDK y lockfile fijados y probar Android/iOS. Registrar resultados y versión de commit sin publicar identificadores, claves ni datos privados.

## Reversión

Detener la entrada privada y revocar el acceso de ejecución del servidor con el borrador `phase1-rollback-review.sql` únicamente tras autorización; no toca registros de origen y falla cerrado. El cambio de singleton a múltiples concesiones **no** debe revertirse suprimiendo concesiones: detener acceso, respaldar y revisar cualquier conversión de alcance antes de reinstalar la restricción anterior. No ejecutar `DROP CASCADE`, borrar viviendas, sesiones, INDEX, Excel ni publicaciones. Verificar denegación después del rollback y mantener el portal existente intacto.
