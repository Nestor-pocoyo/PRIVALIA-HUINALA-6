# Integración de fuentes — revisión técnica
Referencia de código público: planes.html (blob f1b85f8ebfa71549abc3ea033a0064ac4aff0415), portal-api.js e index.html de main. No se modificaron.
Se revisaron localmente el HTML administrativo, el esquema del libro Excel y un PDF de ejemplo; no se almacenan archivos originales, nombres, domicilios particulares, comprobantes, credenciales ni datos financieros en este repositorio.

## Origen de cada dato
- Registrar pago: origen de movimientos del INDEX; encabezados Folio, Vivienda a cobrar, Concepto de Pago, Monto recibido, Fecha, Tipo de pago, Responsable de depósito y Estatus. Año/Mes a cubrir, Cubre mensualidad (auto), Total pagos convenio, Pago actual y Plan regularización complementan el movimiento. Cobros es una vista derivada, no se debe importar de nuevo como otro ingreso.
- Anualidades, Ingresos por Vivienda y Control Anual: vistas de cobertura y contraste, no fuentes de nuevos ingresos. Tarjetas y Egresos no deben exponerse indiscriminadamente al residente.
- El INDEX separa movimientos de Mesa anterior como cobertura histórica sin ingresos de Mesa Actual. Puede reconocer anualidad con monto recibido cero; no inventar un pago monetario. Se requiere una entidad de cobertura histórica separada del contrato v1.
- Aplicado, Cancelado, Pendiente y No reconocido requieren tratamiento distinto. Solo Aplicado puede acreditar un movimiento confirmado; no publicar estados desconocidos ni generar recibos nuevos por movimientos pendientes/anulados.
- El INDEX contiene un módulo integrado de convenios y regularizationExternalSnapshot: distribuye importes a parcialidades y considera cobertura mensual. El simulador público planes.html calcula opciones y no confirma convenios. No confundir cotización con contrato aprobado.
- El recibo oficial se vincula por vivienda, periodo, concepto y folio. El archivo original se conserva privado; el nombre de archivo no acredita titularidad ni pago. Verificar metadatos, estado y pertenencia en servidor antes de habilitar descarga.
- Las referencias internas LIVE construidas con folio e índice de fila pueden cambiar si el Excel se reordena. Antes de importar, definir identificador persistente, verificar unicidad y resolver colisiones. No inferir identidad por número de fila.

## Política de regularización
regularization-policy.mjs reproduce las tablas de planes.html para 2026, con límites por meses vencidos y redondeo del último pago. Es cálculo indicativo, no autorización. El portal actual permite hasta 14 parcialidades para 12 meses vencidos; confirmar política si se desea imponer un máximo distinto en móvil.
La cuota corriente se trata por separado. La fecha de corte debe provenir del servidor y usar fecha civil de Monterrey. No ampliar el programa a otros ejercicios automáticamente.

## Supabase
portal-api.js ya utiliza Supabase, RPC y enlaces firmados. No reutilizar las consultas públicas de domicilio como autenticación de residentes. Las credenciales y los permisos del entorno no están verificados. El HTML administrativo referencia tesoreria-cloud-config.js e integracion-nube/tesoreria-cloud-sync.js, no disponibles en los archivos revisados.
Antes de activar la conexión real: revisar el publicador existente, políticas RLS, funciones RPC, autorización por vivienda, storage privado y modelo de convenios; usar entorno aislado y datos sintéticos. No cambiar main ni ejecutar operaciones contra la base de producción.
