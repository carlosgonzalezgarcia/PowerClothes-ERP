-- Reversión de facturación y cuentas de socios.
-- Se pierden las facturas, proyectos, abonos y pagos creados con esta migración.

ALTER TABLE "MovimientoStock" DROP CONSTRAINT IF EXISTS "MovimientoStock_abonoId_fkey";
ALTER TABLE "PagoProyecto" DROP CONSTRAINT IF EXISTS "PagoProyecto_proyectoId_fkey";
ALTER TABLE "LineaAbono" DROP CONSTRAINT IF EXISTS "LineaAbono_articuloTallaId_fkey";
ALTER TABLE "LineaAbono" DROP CONSTRAINT IF EXISTS "LineaAbono_articuloId_fkey";
ALTER TABLE "LineaAbono" DROP CONSTRAINT IF EXISTS "LineaAbono_abonoId_fkey";
ALTER TABLE "Abono" DROP CONSTRAINT IF EXISTS "Abono_proyectoId_fkey";
ALTER TABLE "Proyecto" DROP CONSTRAINT IF EXISTS "Proyecto_tiendaId_fkey";

DROP INDEX IF EXISTS "MovimientoStock_abonoId_idx";
DROP INDEX IF EXISTS "PagoProyecto_proyectoId_fecha_idx";
DROP INDEX IF EXISTS "LineaAbono_articuloId_idx";
DROP INDEX IF EXISTS "LineaAbono_abonoId_idx";
DROP INDEX IF EXISTS "Abono_estado_idx";
DROP INDEX IF EXISTS "Abono_proyectoId_fecha_idx";
DROP INDEX IF EXISTS "Proyecto_tiendaId_idx";
DROP INDEX IF EXISTS "Factura_contraparte_idx";
DROP INDEX IF EXISTS "Factura_tipo_estado_idx";
DROP INDEX IF EXISTS "Factura_fecha_idx";
DROP INDEX IF EXISTS "Proyecto_nombre_key";

ALTER TABLE "MovimientoStock" DROP COLUMN IF EXISTS "abonoId";

DROP TABLE IF EXISTS "PagoProyecto";
DROP TABLE IF EXISTS "LineaAbono";
DROP TABLE IF EXISTS "Abono";
DROP TABLE IF EXISTS "Proyecto";
DROP TABLE IF EXISTS "Factura";
