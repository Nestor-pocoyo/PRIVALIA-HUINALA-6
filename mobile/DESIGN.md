# Diseño de la aplicación residencial

Usar la referencia B aprobada y el logotipo oficial sin redibujarlo. Preservar Capacitor y la navegación inferior en este orden.

| Destino | Icono | Contenido prioritario |
| --- | --- | --- |
| Vivienda | Casa | Domicilio, cobertura e historial mensual |
| Pagos | Tarjeta | Saldo, convenio, anualidad y movimientos |
| Inicio | Cuadrícula | Saludo, cuenta residencial, accesos rápidos y publicaciones del sector |
| Recibos | Documento | Filtros, búsqueda y descarga autorizada |
| Perfil | Persona | Viviendas autorizadas, solicitudes, apariencia y salida |

## Revisión visual

- Comparar la vista privada con la referencia, incluyendo el fondo oscuro, tarjetas gris carbón, acentos dorados, jerarquía del saldo y pestaña activa. Revisar también modo claro y del sistema.
- Conservar los importes ocultos al cambiar de pestaña. Retirar información de la vivienda anterior durante una nueva consulta. Diferenciar carga, error, ausencia de datos y saldo confirmado en cero.
- Verificar 320, 390 y 430 píxeles de ancho, navegación por teclado, foco visible, texto ampliado y movimiento reducido. Confirmar que la barra inferior no impida alcanzar la última acción.
- Ejecutar `node tests/private-ui-smoke.mjs` desde mobile con Playwright instalado. Registrar capturas con datos sintéticos. El recorrido guiado y las pruebas físicas siguen los criterios de [aceptación](ACCEPTANCE.md).
