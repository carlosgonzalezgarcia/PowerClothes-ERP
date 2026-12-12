-- Facturación fiscal y cuentas de socios/proyectos.
-- Las facturas son un registro independiente de compras y ventas.
-- Los abonos descuentan stock solo al aplicarse y quedan ligados a un proyecto.

CREATE TABLE "Factura" (
    "id" TEXT NOT NULL,
    "tipo" VARCHAR(20) NOT NULL DEFAULT 'COMPRA',
    "numero" VARCHAR(80) NOT NULL,
    "fecha" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "contraparte" VARCHAR(150) NOT NULL,
    "cif" VARCHAR(40),
    "baseImponible" DECIMAL(12,2) NOT NULL,
    "ivaPct" DECIMAL(5,2) NOT NULL DEFAULT 21,
    "cuotaIva" DECIMAL(12,2) NOT NULL,
    "total" DECIMAL(12,2) NOT NULL,
    "estado" VARCHAR(20) NOT NULL DEFAULT 'pendiente',
    "fechaPago" TIMESTAMP(3),
    "ubicacion" VARCHAR(160),
    "notas" TEXT,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Factura_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Proyecto" (
    "id" TEXT NOT NULL,
    "nombre" VARCHAR(120) NOT NULL,
    "socio" VARCHAR(120),
    "tiendaId" TEXT,
    "notas" TEXT,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Proyecto_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Abono" (
    "id" TEXT NOT NULL,
    "proyectoId" TEXT NOT NULL,
    "referencia" VARCHAR(80) NOT NULL,
    "fecha" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "total" DECIMAL(12,2) NOT NULL,
    "estado" VARCHAR(20) NOT NULL DEFAULT 'borrador',
    "notas" TEXT,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Abono_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "LineaAbono" (
    "id" TEXT NOT NULL,
    "abonoId" TEXT NOT NULL,
    "articuloId" TEXT NOT NULL,
    "articuloTallaId" TEXT,
    "cantidad" INTEGER NOT NULL,
    "precioCoste" DECIMAL(10,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LineaAbono_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PagoProyecto" (
    "id" TEXT NOT NULL,
    "proyectoId" TEXT NOT NULL,
    "fecha" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "importe" DECIMAL(12,2) NOT NULL,
    "tipo" VARCHAR(20) NOT NULL DEFAULT 'PAGO',
    "concepto" VARCHAR(255) NOT NULL,
    "notas" TEXT,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PagoProyecto_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "MovimientoStock" ADD COLUMN "abonoId" TEXT;

CREATE UNIQUE INDEX "Proyecto_nombre_key" ON "Proyecto"("nombre");
CREATE INDEX "Factura_fecha_idx" ON "Factura"("fecha");
CREATE INDEX "Factura_tipo_estado_idx" ON "Factura"("tipo", "estado");
CREATE INDEX "Factura_contraparte_idx" ON "Factura"("contraparte");
CREATE INDEX "Proyecto_tiendaId_idx" ON "Proyecto"("tiendaId");
CREATE INDEX "Abono_proyectoId_fecha_idx" ON "Abono"("proyectoId", "fecha");
CREATE INDEX "Abono_estado_idx" ON "Abono"("estado");
CREATE INDEX "LineaAbono_abonoId_idx" ON "LineaAbono"("abonoId");
CREATE INDEX "LineaAbono_articuloId_idx" ON "LineaAbono"("articuloId");
CREATE INDEX "PagoProyecto_proyectoId_fecha_idx" ON "PagoProyecto"("proyectoId", "fecha");
CREATE INDEX "MovimientoStock_abonoId_idx" ON "MovimientoStock"("abonoId");

ALTER TABLE "Proyecto" ADD CONSTRAINT "Proyecto_tiendaId_fkey" FOREIGN KEY ("tiendaId") REFERENCES "Tienda"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Abono" ADD CONSTRAINT "Abono_proyectoId_fkey" FOREIGN KEY ("proyectoId") REFERENCES "Proyecto"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "LineaAbono" ADD CONSTRAINT "LineaAbono_abonoId_fkey" FOREIGN KEY ("abonoId") REFERENCES "Abono"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "LineaAbono" ADD CONSTRAINT "LineaAbono_articuloId_fkey" FOREIGN KEY ("articuloId") REFERENCES "Articulo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "LineaAbono" ADD CONSTRAINT "LineaAbono_articuloTallaId_fkey" FOREIGN KEY ("articuloTallaId") REFERENCES "ArticuloTalla"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "PagoProyecto" ADD CONSTRAINT "PagoProyecto_proyectoId_fkey" FOREIGN KEY ("proyectoId") REFERENCES "Proyecto"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MovimientoStock" ADD CONSTRAINT "MovimientoStock_abonoId_fkey" FOREIGN KEY ("abonoId") REFERENCES "Abono"("id") ON DELETE SET NULL ON UPDATE CASCADE;
