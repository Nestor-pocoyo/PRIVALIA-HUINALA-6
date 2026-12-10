# Sector VI — aplicación móvil

Base técnica 0.1.0, aislada del portal web en la raíz. No se modifica el INDEX principal ni se empaquetan los archivos del portal administrativo.

## Desarrollo
- Capacitor 8, Node 22 o superior.
- El contenido provisional empaquetado vive exclusivamente en `web/`.
- `npm install`, `npm run check`, `npm run android:prepare`, y desde `android/`, `./gradlew assembleDebug`.
- Para iOS: macOS con Xcode compatible, `npm install`, `npm run ios:prepare`.
- Las carpetas nativas se generan en esta etapa; antes de integrar plugins o personalizaciones nativas se deben versionar los proyectos nativos revisados.
- La versión debug no es apta para las tiendas. El identificador mx.privaliahuinala.sector6 es provisional hasta verificar disponibilidad y titularidad.
- Falta fijar el archivo de bloqueo de dependencias antes de una entrega reproducible.

## Privacidad y alcance
No hay datos reales, credenciales, conexiones a servicios ni autenticación simulada. No copiar archivos de Tesorería ni claves privadas al repositorio público. La integración futura requiere autenticación, autorización por vivienda en servidor, almacenamiento privado, validación de pagos y pruebas. Diseño visual pendiente de aprobación; esta pantalla no representa el diseño final.

## Distribución
Android: APK debug para pruebas internas; AAB firmado para Google Play.
iOS: compilación y firma con cuenta Apple Developer para TestFlight/App Store.
No hay publicación automática a producción.
