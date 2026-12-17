# Reglas residenciales y de Tesorería

Resumen de trabajo sujeto a [AGENTS.md](AGENTS.md) y a las [decisiones vigentes](docs/Sector6-Decisiones-v2.pdf). Las reglas son requisitos y su implementación se verifica por separado.

| Área | Comportamiento esperado |
| --- | --- |
| Acceso | Cuenta individual con contraseña y recuperación. Hasta dos cuentas activas por vivienda y dos viviendas por cuenta. Solo administración verificada modifica las asociaciones. |
| Pagos | El registro de pagos se realiza en Excel mediante el INDEX. La aplicación consulta la información autorizada. Una aprobación administrativa no crea ingresos. |
| Conciliación | Trabajar en centavos. Comparar movimiento, periodo, vivienda y total. Separar efectivo aplicado y cobertura histórica. Ante información incompleta o diferencias, omitir el saldo confirmado. |
| Comprobantes | Verificar vínculo, vivienda, sesión, vigencia e integridad del original antes de entregar el PDF. Rechazar duplicados ambiguos y accesos revocados. |
| Convenios | Regularización de 1 a 12 meses adeudados. Registrar frecuencia y calendario aprobado. Las prórrogas requieren motivo, fecha propuesta y aprobación de Tesorería. |
| Anualidad | Referencia de $3,500 MXN del 15 de diciembre al 15 de enero. Confirmar ejercicio, elegibilidad, importe y vigencia con Tesorería antes de ofrecerla. |
| Recordatorios | Solo obligaciones pendientes confirmadas. Corte mensual el día 7, avisos el 4 y el 7 en horario de Monterrey. Usar la fecha aprobada cuando exista prórroga. Evitar envíos repetidos. |

Usar datos sintéticos en GitHub. Mantener los originales, secretos y evidencias privadas fuera del repositorio.
