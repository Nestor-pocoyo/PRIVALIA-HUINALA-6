# Sector VI — aplicación móvil
Prototipo funcional 0.2.0, aislado del portal web en la raíz. No se modifica el INDEX principal ni se empaquetan los archivos del portal administrativo.

## Demostración
Seleccionar calle y vivienda DEMO. Navegación de inicio, estado mensual, regularización de 1 a 12 pagos, comprobantes de ejemplo, anualidad, solicitudes y perfil. Todo dato financiero mostrado es ficticio; las tarifas son referencias acordadas. La anualidad se muestra provisionalmente durante diciembre y enero. Las solicitudes no se envían ni se almacenan. El acceso por vivienda no es autenticación. No hay pagos ni PDF oficiales. La interfaz es provisional y no reemplaza el logotipo oficial.

## Desarrollo
Capacitor 8 y Node 22 o superior. Ejecutar npm install, npm run check (sintaxis y pruebas unitarias), npm run android:prepare, y desde android/ ./gradlew assembleDebug. Para iOS, macOS con Xcode compatible y npm run ios:prepare. GitHub Actions genera APK debug y aplicación de simulador. Las carpetas nativas se regeneran; antes de personalizarlas deben versionarse. El identificador mx.privaliahuinala.sector6 es provisional. Falta fijar el archivo de bloqueo de dependencias y probar en dispositivos.

## Privacidad y alcance
No hay datos reales, credenciales, conexión a servicios ni almacenamiento de sesiones. No copiar archivos de Tesorería ni claves privadas al repositorio público. La integración futura exige autenticación, autorización por vivienda en servidor, almacenamiento privado, validación de pagos, auditoría y pruebas. La CSP impide conexiones de red en esta demostración.

## Distribución
APK debug para pruebas internas, AAB firmado para Google Play y compilación firmada con cuenta Apple Developer para TestFlight/App Store. No se realiza publicación automática a producción.
