# Vista privada piloto — 10 de diciembre de 2026

La CI de autenticación local real pasó (https://github.com/Nestor-pocoyo/PRIVALIA-HUINALA-6/actions/runs/48668209358). PostgreSQL, GoTrue, PostgREST, cuentas sintéticas, JWT, RLS, puente SQL, accesos cruzados, revocación de membresía y cierre de sesión. El laboratorio directo no valida Kong ni credenciales de residentes reales.

Se agrega una proyección de presentación privada y un componente DOM montable con un controlador de sesión explícito. Muestra solamente las viviendas autorizadas, los estados mensuales publicados y los movimientos devueltos por el servidor. No calcula saldo ni verifica PDFs. No hay fallback a la demostración. Los datos se muestran mediante textContent. Al cerrar sesión, seleccionar vivienda o perder la sesión se elimina la vista previa.

Pendiente: validar CI de este cambio, pruebas DOM en navegador, configuración de transporte real y aviso de privacidad, integrar el componente en una entrada privada de aplicación. No se cambia el punto de entrada demo ni la CSP connect-src none. No se conecta a producción.