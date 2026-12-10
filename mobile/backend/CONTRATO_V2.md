# Contrato v2 — laboratorio de sincronización
El módulo sync-contract-v2.mjs es un validador de lectura y cálculo de conciliación sobre datos sintéticos, no un importador de producción. Reutiliza las validaciones de asignaciones v1.
- Mantiene conceptos y fechas; periodo mensual normalizado al primer día.
- Estados normalizados confirmed, void, pending, unrecognized. Pendientes/no reconocidos no acreditan cargo ni recibo emitido.
- historical_coverage es cobertura de una obligación mensual por registro histórico, no dinero recibido por la mesa actual. El importe expresa crédito aplicado al cargo; no un ingreso. La suma de cobertura histórica y pagos aplicados no puede exceder el cargo.
- Los comprobantes solo contienen referencias, folio, fecha y estado. No se guarda ruta ni PDF. Un recibo emitido exige pago confirmado de la misma vivienda. Folios únicos provisionalmente.
- El digest v2 incluye estados, fechas, conceptos, cobertura y metadatos de comprobantes; excluye batch_id. No enviarlo a registro persistente v1: la migración 002 todavía admite únicamente versión 1.
- Los valores provienen de un modelo normalizado de laboratorio, no de lectura directa de Excel. Falta revisar con Tesorería el mapeo de estados, fecha de emisión, concepto, saldo histórico, descuentos y convenios, identidad estable de folios, anulaciones y política de acceso. No inferir pagos de cobertura sin respaldo.
- No activar la sincronización real ni modificar main, INDEX o Excel.
