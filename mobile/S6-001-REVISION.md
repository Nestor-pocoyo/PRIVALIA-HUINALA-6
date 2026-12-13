# S6-001 — revisión local (activo)

Base local: `a1c478dbe04e4a89ddef3210b9085531adffedff`, rama `sector6-app-dev`. Esta revisión no autoriza despliegues, cambios alojados ni push. La evidencia histórica de CI citada en HANDOFF corresponde a otra base y no valida estos cambios.

## Pruebas y entorno

- `.nvmrc` selecciona Node 22 para gestores compatibles; `package.json` ya exigía Node >=22 y los workflows usan Node 22. No cambia el Node global.
- En Windows se usó el ejecutable portátil oficial Node v22.24.0 en el directorio temporal, SHA-256 `f691be7921d1e32d13307f3ed4ef16958d2ea36b69586c5a51043cbd220ca825`, cotejado con la [publicación oficial](https://nodejs.org/en/blog/release/v22.24.0). No se instaló globalmente.
- Con ese ejecutable se ejecutaron `node --check web/app.js` y `node --test 'tests/*.test.mjs'`: 129 pruebas, 126 aprobadas, 0 fallos, 3 omitidas explícitamente por requerir POSIX. También se ejecutó `npm.cmd run check` con Node 22 en el PATH del proceso: el mismo resultado. El PATH persistente no se modificó.
- `node --test --test-reporter=spec tests/pilot-read-service.test.mjs`: 7 aprobadas, 0 fallos; son pruebas sintéticas de laboratorio.
- `npm.cmd run check` con el Node global 26, antes de agregar los dos últimos casos de sesión, pasó 124 y omitió 3; no constituye comprobación con Node 22.
- El archivo `community-image-storage-posix.test.mjs` conserva las tres pruebas originales de disco. Sólo se omiten en Windows. El glob de `npm run check`, utilizado obligatoriamente por CI Ubuntu, las incluye sin omisión por plataforma. En Windows se añadieron pruebas independientes del servicio con almacenamiento simulado. Es necesario comprobar la ejecución real POSIX en CI Linux antes de aceptar la revisión.
- No hay Docker ni `psql` disponibles y WSL no está instalado; no se ejecutaron SQL/Auth real ni pruebas Linux. No se modificaron configuraciones del equipo para resolverlo.

## Segunda comprobación de sesión

En una lista de viviendas exitosa se verifican dos veces Auth y la sesión activa. Para una publicación se verifican tres veces y se consulta dos veces la base: la segunda consulta comprueba nuevamente el alcance y la membresía antes de devolver el resultado. Las pruebas simulan revocación o indisponibilidad entre consulta y respuesta, cambio de identidad, rechazo o fallo de Auth y pérdida de membresía, y comprueban códigos de error genéricos. Estas pruebas no demuestran ausencia total de fallos ni atomicidad: una revocación o cambio posterior a la última comprobación todavía puede competir con la respuesta.

Frente a una única comprobación inicial, el coste adicional en una publicación son dos solicitudes Auth, dos verificaciones de estado de sesión y una consulta SQL de alcance. No hay mediciones representativas de latencia alojada, saturación o disponibilidad. Auth usa timeout de 10 s por llamada; el adaptador `checkSession` debe imponer su propio límite. Antes de cualquier despliegue, medir p50/p95/p99, errores y carga en laboratorio, establecer presupuesto de latencia y disponibilidad, y probar timeouts y revocaciones reales.

## Opciones concretas para sesión alojada

1. **Función privada de alcance mínimo, candidata a investigar.** Supabase [documenta](https://supabase.com/kb/troubleshooting/permission-errors-when-granting-custom-roles-access-to-the-auth-schema-9e32e7) una función `SECURITY DEFINER` en esquema no expuesto que devuelve sólo un booleano y concede EXECUTE exclusivamente a un rol concreto. Adaptar el diseño a usuario y `session_id` verificados, nunca aceptar identificadores no autenticados como autoridad, fijar `search_path`, cualificar objetos y revocar ejecución de PUBLIC, anon, authenticated y service_role. Requiere estudiar propietario, privilegios gestionados, aislamiento, timeouts, auditoría, concurrencia y revocación; no se ha implementado ni probado en Supabase alojado. No se debe ampliar permisos como parche sin aprobación.
2. **Autorización y lectura unificadas en base de datos.** Investigar una función privada acotada que compruebe sesión, membresía y datos en una transacción bajo privilegios mínimos, con identidad verificada y pruebas de concurrencia. Reduce ventanas entre comprobaciones y lecturas, pero una instantánea de transacción no garantiza revocación antes de enviar la respuesta; comprobar aislamiento y carreras. La viabilidad y los permisos de `auth.sessions` aún no están verificados.
3. **JWT de vida corta, sin consulta inmediata de sesiones.** Supabase sugiere considerar expiración reducida cuando no se necesita revocación inmediata. Tiene menos dependencia de Auth por solicitud, pero un JWT ya emitido puede seguir válido hasta expirar; incumple el requisito actual de revocación inmediata y no sustituye el verificador sin cambiar los criterios de aceptación.

La [documentación de sesiones](https://supabase.com/docs/guides/auth/sessions) indica que `session_id` identifica una fila de `auth.sessions` y que su ausencia tras sign out indica revocación. La existencia de la fila no basta para concluir que la sesión permanece activa: expiración máxima e inactividad pueden no eliminarla inmediatamente. El fixture local consulta `not_after`, pero no demuestra cubrir todas las políticas alojadas. `getUser()` y el JWT por sí solos no se han validado aquí como sustitutos equivalentes para todos los casos. Un token de Management API limitado gestiona recursos de plataforma; no debe confundirse con una identidad de runtime para datos o Auth.

## Pendiente

Revisión técnica del diff completo de los tres archivos originales y de los archivos adicionales; ejecutar pruebas POSIX y SQL/Auth real con Node 22 en Linux aislado; validar la semántica de expiración y revocación con la versión/configuración elegida; medir latencia; decidir un verificador alojado de mínimo privilegio. El encargo permanece activo.

## Actualización de pruebas locales

Tras añadir la nueva comprobación de membresía y el rechazo explícito del adaptador POSIX en Windows, `npm.cmd run check` con Node v26.15.0 produjo 131 pruebas: 128 aprobadas, 0 fallos y 3 omitidas por requerir POSIX. Las cifras de Node 22 anteriores corresponden a un estado anterior a esta actualización. Las tres pruebas de disco permanecen incluidas en el glob de Linux, pero su ejecución en Linux y la integración real Auth/SQL siguen pendientes.
