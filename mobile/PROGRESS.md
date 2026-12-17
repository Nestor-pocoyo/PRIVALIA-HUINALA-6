# Registro de avance

## Corte del 17 de diciembre de 2026

Base funcional revisada [bf6cc3c](https://github.com/Nestor-pocoyo/PRIVALIA-HUINALA-6/commit/bf6cc3c14d3347101b23e3af5fbac9ccc4525016). La rama de desarrollo contiene actualización de viviendas, soporte configurable para dos viviendas y lectura mensual condicionada a conciliación exacta.

Las seis verificaciones de GitHub pasaron en esa revisión. Cubren código, aislamiento de base de datos, autenticación local, interfaz, Android de depuración e iOS en simulador. En la copia local, `npm run check` registró 270 pruebas aprobadas, una omitida y cero fallidas.

La estimación comunicada se mantiene en 20 %. Las pruebas de laboratorio no acreditan integración alojada ni disponibilidad para residentes. Consultar [bloqueos](BLOCKERS.md) y [criterios de aceptación](ACCEPTANCE.md).

## Segunda revisión del 17 de diciembre de 2026

Base dc602bd. Se probaron la revocación de una vivienda durante una descarga, la conservación de la segunda vivienda y el descarte de respuestas tardías. La conciliación reconoce las variantes de mayúsculas de los estados admitidos y rechaza estados desconocidos. Los conceptos incompatibles con mensualidades pasan a revisión.

En laboratorio, `npm run check` registró 282 pruebas aprobadas, una omitida y cero fallidas. El recorrido privado pasó en Chromium con datos sintéticos y una ruta local al ejecutable. Quedan pendientes la verificación remota del cambio y el escenario combinado con autenticación local y PostgreSQL. Sin cambio de porcentaje por esta ronda.

## Inicio y dos viviendas · 17 de diciembre de 2026

Base 81acf0e. Pruebas de navegación de Inicio en Chromium a 320, 390 y 430 píxeles. La prueba embebida de PostgreSQL con identidad simulada y el ensayo de límites de membresía pasaron. Se añadió una prueba de dos viviendas al flujo de autenticación local con TLS. Verificar su resultado en GitHub antes de declararla aprobada. La configuración de dos viviendas queda limitada al laboratorio. Comprobaciones locales de Node con 282 pruebas aprobadas, una omitida y cero fallidas.

## Validación de dos viviendas y cabecera de Inicio · 17 de diciembre

Las cinco verificaciones activadas para 2d892dc pasaron, incluidas Android, simulador iOS y [autenticación local por TLS](https://github.com/Nestor-pocoyo/PRIVALIA-HUINALA-6/actions/runs/50175539375). Se validaron dos viviendas, revocación de membresía y retirada independiente del permiso del piloto. Esta prueba usa cuentas sintéticas.

La revisión posterior incorpora el logotipo oficial, el saludo, la campana, el porcentaje de cobertura y una portada del sector. Se comprobó la identidad del PNG original con SHA-256. El recorrido de Chromium y las 282 pruebas locales pasaron, con una prueba adicional omitida. Validación remota de esta segunda revisión pendiente al registrar el corte.

## Para cada nuevo corte

Registrar fecha, revisión funcional, fase, cambio observable, comandos ejecutados, resultados, pruebas pendientes y próximo caso. Si no hubo cambio funcional, indicarlo. Actualizar porcentajes solo con evidencia comparable. Evitar duplicar el registro con cada ejecución sin novedades.
