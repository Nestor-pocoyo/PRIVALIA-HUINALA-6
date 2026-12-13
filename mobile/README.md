# Sector 6 — aplicación móvil
Prototipo 0.3.0 basado en el diseño V3.2 del propietario; aislado del portal web en la raíz. No se modifica el INDEX principal ni se empaquetan sus archivos administrativos.

## Diseño y demostración
Bienvenida, acceso por calle/domicilio ficticio DEMO, verificación explícitamente provisional, inicio, estado de vivienda, pagos, regularización de ejemplo 1:5, anualidad, comprobantes con filtros y detalle, solicitudes, perfil, avisos, apariencia y privacidad. Barra inferior de cinco destinos. Temas claro/oscuro/sistema. El único ajuste persistente es la preferencia visual. Los datos ilustrativos no son registros de Tesorería; no se procesan pagos ni solicitudes reales ni se generan PDF oficiales. Los importes de referencia son $340 mensual y $3,500 anual; la disponibilidad provisional se limita a diciembre/enero y la ventana de referencia es 15 dic.–15 ene. La elegibilidad real está pendiente.

## Identidad
El PNG oficial debe incorporarse sin alteraciones a web/assets/logotipo_oficial_original.png (ver web/assets/README.md). Mientras falte, la interfaz presenta un texto provisional. La adaptación gráfica no crea un logotipo nuevo. El icono nativo original de tienda está pendiente de empaquetar.

## Desarrollo
Capacitor 8, Node 22 o superior. `npm ci --ignore-scripts`; `npm run check`; `npm run android:prepare`; desde android/ `./gradlew assembleDebug`. Para iOS, macOS con Xcode compatible y `npm run ios:prepare`. GitHub Actions produce APK debug y aplicación de simulador, pruebas SQL en PostgreSQL temporal y capturas/pruebas de navegador. Los proyectos nativos se regeneran; deben versionarse antes de personalizar recursos. El identificador `mx.privaliahuinala.sector6` sigue siendo provisional. La adaptación visual debe revisarse contra la maqueta oficial y en dispositivos físicos.

Las dependencias npm están fijadas en `package-lock.json`. La CLI de Capacitor usa una versión de `tar` fijada mediante override por seguridad; la extracción de las plantillas de Android e iOS y las compilaciones deben verificarse al actualizar cualquiera de ellas. Las dependencias nativas de Swift/Gradle requieren una revisión y fijación adicionales para distribución.

`npm run build:recovery` genera `web/generated/recovery-bindings.js` a partir de `native/recovery-bindings.mjs`. Incluye Supabase, Capacitor App y el adaptador de almacenamiento seguro; se genera también al preparar Android/iOS. El módulo no se conecta ni altera la interfaz por sí solo y rechaza el almacenamiento web. Al inicializarlo se eliminan verificadores PKCE caducados que el almacén enumere; si la app no vuelve a abrirse, esa limpieza no se ejecuta. La conexión al flujo real, los enlaces universales, la retención y las pruebas de Keychain/Keystore en dispositivos siguen pendientes; no es una app lista para distribuir.

## Privacidad y alcance
No hay datos reales, credenciales ni conexión a servicios. La CSP bloquea conexiones externas. El acceso por vivienda no es autenticación. No almacenar archivos de Tesorería ni claves privadas en este repositorio público. La integración exige autenticación, autorización por vivienda en servidor, almacenamiento privado, validación financiera, auditoría y pruebas; ver backend/README.md.

## Distribución
APK debug para pruebas; AAB firmado para Google Play y compilación firmada para TestFlight/App Store. No se realiza publicación automática a producción.

## Ruta crítica y uso de recursos
Consultar [plan de integración](backend/RUTA_75.md). Las pruebas rápidas de Node se ejecutan por separado sin instalar dependencias (los tests actuales usan módulos nativos); SQL se valida en PostgreSQL temporal. Las compilaciones nativas se reservan para cambios de código empaquetado, dependencias o configuración de plataforma; se pueden lanzar manualmente en sector6-app-dev para un hito. No se omiten las pruebas rápidas ni se declara una entrega sin evidencias del commit correspondiente. Si se agregan dependencias a los tests, actualizar el workflow de validación para instalarlas de forma reproducible.
