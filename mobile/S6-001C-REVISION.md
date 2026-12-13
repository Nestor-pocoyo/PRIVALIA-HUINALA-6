# S6-001C — evidencia y pendientes de fase 1

Base: `bf7adc02b5b56e08b7b8342e62f9f60b3a7eda06`, rama `sector6-app-dev`. El parche S6-001C es **acumulativo**: contiene S6-001B y sus modificaciones S6-001C desde esa base. No contiene los avances de S6-002A. Sin push, cambios alojados, datos reales ni despliegue.

## Implementación y límites

- El verificador privado de sesión comprueba usuario, identificador de sesión y `not_after`; el servidor no tiene SELECT directo sobre `auth.sessions`. Exige una declaración explícita del operador sobre políticas adicionales. Nestor y ChatGPT comunicaron sesión única desactivada, timebox e inactividad en cero y JWT de 3600 s: esa información es compatible con el diseño, pero **no demuestra funcionamiento** ni sustituye la revisión de configuración en el momento de la prueba alojada. No se ha aplicado al proyecto alojado.
- La vivienda piloto es única tanto en SQL (`pilot_home` singleton y referencia foránea) como en el servicio (`maxHomes=1`), con concesiones individuales por usuario y membresía activa. Las comprobaciones repetidas reducen la ventana de revocación, pero no impiden una revocación inmediatamente posterior a la última comprobación.
- El puente de INDEX lee solo una proyección SQL de la publicación sintética, comprueba la correspondencia de vivienda y no modifica fuentes ni presenta la publicación como conciliada. La integración con el publicador y esquema reales aún requiere revisión autorizada. Recibos originales y conciliación completa siguen en fase 2.
- El pool de lectura limita la adquisición y cada operación, descarta conexiones tardías o con operaciones que exceden el límite, establece `statement_timeout` y opera en transacciones de solo lectura. `tls-pool-config.mjs` exige CA, verificación de certificados y nombre, TLS >=1.2 y pool acotado. La destrucción real por el driver, timeouts de socket y comportamiento ante pérdida de red requieren validación de extremo a extremo en el entorno de destino.
- El manejador de recuperación acepta solo el callback HTTPS exacto, un único código y un intercambio PKCE sin carreras; se usa una instancia Auth dedicada. El adaptador nativo propuesto exige Android/iOS y almacenamiento nativo, desactiva sincronización de iCloud por operación y solicita clase de Keychain de dispositivo. Está preparado para `@aparajita/capacitor-secure-storage` 8.0.1, **pero el plugin no está instalado ni auditado y el adaptador no está integrado en una aplicación nativa**. Su navegador usa almacenamiento inseguro y se rechaza. Verificar retención, limpieza de verificadores abandonados, reinstalación, Android Keystore, iOS Keychain, enlaces universales/app links y dispositivos antes de usarlo.
- No se han creado archivos de migración Supabase formales. Los `*-lab.sql` y `phase1-rollback-review.sql` son borradores revisables, no instrucciones para ejecutar en producción. La CLI, los permisos efectivos y el esquema del destino no se han verificado en el entorno objetivo.

## Resultados reproducibles

- `npm run check`, Node 22.24.0: 165 pruebas, 162 aprobadas, 0 fallidas y 3 omitidas. Windows omite las tres pruebas obligatorias POSIX de disco. No se rebajaron sus controles. La salida completa se entrega por separado en `S6-001C-test-node22.log`.
- PostgreSQL 17.12 real en Windows, distribución EDB verificada por SHA-256: `bootstrap.sql`, `001_resident_schema.sql` y las 16 pruebas SQL del workflow, incluidas aislamiento, puente INDEX, piloto, sesión y concesiones, ejecutadas con datos sintéticos. La configuración de Auth dentro de esa base es un esquema ficticio, no GoTrue.
- `tests/postgres-concurrency-lab.mjs`: 12 clientes PostgreSQL reales solapados, revocación de membresía entre conexiones en `READ COMMITTED` y cancelación del servidor por `statement_timeout`. No es una prueba de carga de 160 usuarios ni demuestra ausencia total de carreras.
- `tests/postgres-tls-lab.mjs` con `pg` 8.16.3, CA efímera y servidor local: conexión TLS verificada, rechazo de nombre incorrecto, máximo de dos conexiones, lectura de sesión por rol restringido y denegación de SELECT directo. No prueba la CA, red ni pooler alojados. Una primera versión de la prueba negativa no forzaba el nombre incorrecto porque `pg` lo sustituye para hosts DNS; se corrigió la prueba y pasó con SNI incorrecto sobre loopback.
- `tests/phase1-embedded-lab.mjs`: SQL y HTTP con datos sintéticos, Auth simulado y PGlite; no sustituye las conexiones reales anteriores ni GoTrue.
- `tests/recovery-sdk-lab.mjs`: SDK Supabase 2.120.0 y flujo PKCE con red/almacén simulados; `tests/password-recovery-browser.mjs`: UI en Chrome con Auth simulado. `tests/native-recovery-storage.test.mjs`: contrato con plugin simulado. Ninguno acredita Keychain, Keystore, correo ni app links reales.
- GitHub Actions de este diff no se ejecutaron. Docker, WSL/Linux, Android SDK, Xcode y Supabase CLI no estaban disponibles; no se ejecutó GoTrue ni las tres pruebas POSIX. La batería SQL real usó roles y credenciales temporales exclusivamente sintéticos, nunca las credenciales alojadas. El servidor PostgreSQL se cerró al terminar.

Los dos scripts de PostgreSQL real exigen `S6_SYNTHETIC_LAB=I_CONFIRM_DISPOSABLE_DATABASE`, base `sector6_synthetic_test` y host loopback. El script TLS exige además rol `s6_tls_lab` y una CA local. Son barreras contra errores, no prueba de que un entorno elegido sea descartable. Crear un clúster nuevo y exclusivo; no ejecutar sobre un servidor con datos ajenos. Para reproducir la suite SQL, seguir la lista de archivos de `.github/workflows/mobile-db.yml`, añadiendo después `postgres-concurrency-lab.mjs` y la prueba TLS con certificados efímeros; destruir el proceso o detenerlo al finalizar.

## Matriz de ACCEPTANCE.md, fase 1

| Criterio | Evidencia | Estado |
| --- | --- | --- |
| Auth real y acceso seguro | Gateway y SDK con pruebas simuladas; verificador real contra PostgreSQL sintético. | Pendiente GoTrue real y conexión alojada. |
| Revocación de sesión | Fila de sesión sintética, caso de sesión revocada y permisos SQL, probado en PostgreSQL 17.12. | Falta login/logout y expiración de JWT con Auth real. |
| Revocación de membresía y aislamiento por usuario/vivienda | Funciones/RLS, misma vivienda y revocación probadas; 12 conexiones solapadas y revocación comprometida entre transacciones. | Laboratorio parcial; falta integración alojada y análisis de la ventana posterior a la comprobación. |
| Recuperación y credenciales | SDK PKCE y callback con proveedor simulado; interfaz navegador; adaptador nativo con plugin simulado. | Falta integración nativa y verificación física de correo, enlaces, Keychain/Keystore y revocación. |
| Integración INDEX y vivienda | Proyección y mapeo sintéticos, sin escritura en originales. | Pendiente contrato y fuente/publicador autorizados. |
| Sin claves privilegiadas en cliente | Código cliente sin clave privilegiada; acceso restringido probado en base sintética. | Pendiente auditoría de configuración e integración reales. |
| Integración alojada autorizada y verificada | Preparación de procedimientos y pruebas. | No realizada; requiere autorización posterior. |

## Migración, verificación y reversión propuestas — no ejecutar todavía

1. Revisar el diff, el publicador de INDEX y las tablas/funciones existentes. Confirmar configuración Auth comunicada, propiedad, privilegios del creador de `session_exists` y compatibilidad real de `auth.sessions`; no dar SELECT de esa tabla al servidor o clientes. Determinar cómo se crea el login de servidor con privilegios mínimos y rotación de secretos sin incluirlos en el repositorio.
2. En una instalación de Supabase CLI disponible, generar migraciones mediante la CLI, comparar contra el esquema aislado, ejecutar asesores y revisar explícitamente las dependencias y el propietario de cada `SECURITY DEFINER`. Los borradores existentes no son migraciones formales ni se deben ejecutar directamente en el proyecto alojado.
3. Tras revisión y autorización específicas, ejecutar en entorno aislado con usuarios/viviendas ficticias: login incorrecto/correcto, JWT caducado, logout y sesión revocada, revocación de membresía y concesión, accesos cruzados, fallos de Auth/BD, publicación y correspondencia. No utilizar información real ni cambiar INDEX/Excel.
4. Probar TLS y CA reales, límites de conexiones, cancelación del driver y recuperación PKCE en Android/iOS; ejecutar CI y tres pruebas POSIX. Medir carga y condiciones de carrera en un entorno aprobado, sin afirmar la meta de 160 usuarios a partir de las 12 conexiones de laboratorio.
5. Reversión propuesta: detener el servicio, revocar EXECUTE mediante `phase1-rollback-review.sql` después de verificar propietarios/roles y contar con respaldo autorizado; comprobar que las solicitudes se deniegan. No borrar concesiones ni usar `DROP CASCADE`. La conversión de la tabla de alcance requiere revisión y respaldo: la reversión de estructura no debe descartar concesiones silenciosamente.

## Archivos incluidos

El patch incluye cambios acumulativos en:

- `.github/workflows/mobile-db.yml`, `.github/workflows/mobile-local-auth.yml`.
- `mobile/S6-001B-REVISION.md`, `mobile/S6-001C-REVISION.md`.
- `mobile/backend/phase1-rollback-review.sql`, `pilot-multi-scope-lab.sql`, `pilot-read-service.mjs`, `portal-publication-reader.mjs`, `readonly-pool.mjs`, `session-check-lab.sql`, `sql-session-checker.mjs`, `tls-pool-config.mjs`.
- `mobile/backend/tests/pilot-multi-scope.sql`, `session-check.sql`.
- `mobile/tests/local-auth-integration.mjs`, `native-recovery-storage.test.mjs`, `password-recovery-browser.mjs`, `password-recovery.test.mjs`, `phase1-embedded-lab.mjs`, `pilot-read-service.test.mjs`, `portal-publication-reader.test.mjs`, `postgres-concurrency-lab.mjs`, `postgres-tls-lab.mjs`, `readonly-pool.test.mjs`, `recovery-links.test.mjs`, `recovery-pkce-storage.test.mjs`, `recovery-sdk-lab.mjs`, `resident-session-http.test.mjs`, `run-local-auth.sh`, `sql-session-checker.test.mjs`, `tls-pool-config.test.mjs`.
- `mobile/web/native-recovery-storage.mjs`, `password-recovery.mjs`, `recovery-links.mjs`, `recovery-pkce-storage.mjs`, `resident-private-runtime.mjs`, `resident-private-ui.mjs`, `resident-session.mjs`.

La aceptación final de fase 1 corresponde a ChatGPT y requiere la evidencia pendiente, no solo este laboratorio.
