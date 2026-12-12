import { BadRequestException, Body, Controller, Delete, Get, NotFoundException, Param, Post, Put, Query, UseGuards } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { calcularTotalesFactura, generarCsv, parsearCsvFacturas } from '@powerclothes/domain';
import { PrismaService } from '../prisma/prisma.service';
import { RequireRoles } from '../auth/roles.decorator';
import { SessionGuard } from '../auth/session.guard';

type FacturaBody = {
  tipo?: string;
  numero?: string;
  fecha?: string;
  contraparte?: string;
  cif?: string | null;
  baseImponible?: number | string;
  ivaPct?: number | string;
  estado?: string;
  fechaPago?: string | null;
  ubicacion?: string | null;
  notas?: string | null;
};

const TIPOS = ['COMPRA', 'VENTA', 'GASTO'];
const ESTADOS = ['pendiente', 'pagada', 'parcial', 'anulada'];

function fechaInicio(valor?: string): Date | undefined {
  if (!valor?.trim()) return undefined;
  const fecha = new Date(`${valor.trim()}T00:00:00`);
  return Number.isNaN(fecha.valueOf()) ? undefined : fecha;
}

function fechaFin(valor?: string): Date | undefined {
  if (!valor?.trim()) return undefined;
  const fecha = new Date(`${valor.trim()}T23:59:59.999`);
  return Number.isNaN(fecha.valueOf()) ? undefined : fecha;
}

function fechaOpcional(valor?: string | null): Date | null {
  if (!valor?.trim()) return null;
  const fecha = new Date(valor.includes('T') ? valor : `${valor.trim()}T00:00:00`);
  if (Number.isNaN(fecha.valueOf())) throw new BadRequestException('La fecha no es válida');
  return fecha;
}

function fechaPagoOpcional(valor?: string | null): Date | null {
  return fechaOpcional(valor);
}

@Controller('facturacion')
@UseGuards(SessionGuard)
export class FacturacionController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('facturas')
  async listar(
    @Query('q') q?: string,
    @Query('tipo') tipo?: string,
    @Query('estado') estado?: string,
    @Query('desde') desde?: string,
    @Query('hasta') hasta?: string,
  ) {
    const where = this.filtros(q, tipo, estado, desde, hasta);
    return this.prisma.factura.findMany({ where, orderBy: [{ fecha: 'desc' }, { createdAt: 'desc' }] });
  }

  @Get('facturas/:id')
  async detalle(@Param('id') id: string) {
    const factura = await this.prisma.factura.findFirst({ where: { id, activo: true } });
    if (!factura) throw new NotFoundException('Factura no encontrada');
    return factura;
  }

  @Get('resumen')
  async resumen(
    @Query('q') q?: string,
    @Query('tipo') tipo?: string,
    @Query('estado') estado?: string,
    @Query('desde') desde?: string,
    @Query('hasta') hasta?: string,
  ) {
    const where = this.filtros(q, tipo, estado, desde, hasta);
    const facturas = await this.prisma.factura.findMany({ where });
    const totales = { baseImponible: 0, cuotaIva: 0, total: 0, pendiente: 0, pagado: 0 };
    const porTipo: Record<string, { baseImponible: number; cuotaIva: number; total: number; numero: number }> = {};
    let incluidas = 0;

    for (const factura of facturas) {
      if (factura.estado === 'anulada') continue;
      incluidas += 1;
      const base = Number(factura.baseImponible);
      const iva = Number(factura.cuotaIva);
      const total = Number(factura.total);
      totales.baseImponible += base;
      totales.cuotaIva += iva;
      totales.total += total;
      if (factura.estado === 'pendiente' || factura.estado === 'parcial') totales.pendiente += total;
      if (factura.estado === 'pagada') totales.pagado += total;

      const grupo = porTipo[factura.tipo] ?? { baseImponible: 0, cuotaIva: 0, total: 0, numero: 0 };
      grupo.baseImponible += base;
      grupo.cuotaIva += iva;
      grupo.total += total;
      grupo.numero += 1;
      porTipo[factura.tipo] = grupo;
    }

    return {
      numeroFacturas: incluidas,
      ...Object.fromEntries(Object.entries(totales).map(([clave, valor]) => [clave, Number(valor.toFixed(2))])),
      porTipo: Object.fromEntries(Object.entries(porTipo).map(([clave, valor]) => [clave, {
        baseImponible: Number(valor.baseImponible.toFixed(2)),
        cuotaIva: Number(valor.cuotaIva.toFixed(2)),
        total: Number(valor.total.toFixed(2)),
        numero: valor.numero,
      }])),
    };
  }

  @Get('exportar')
  async exportar(
    @Query('q') q?: string,
    @Query('tipo') tipo?: string,
    @Query('estado') estado?: string,
    @Query('desde') desde?: string,
    @Query('hasta') hasta?: string,
  ) {
    const where = this.filtros(q, tipo, estado, desde, hasta);
    const facturas = await this.prisma.factura.findMany({ where, orderBy: { fecha: 'asc' } });
    const filas = facturas.map((factura) => ({
      tipo: factura.tipo,
      numero: factura.numero,
      fecha: factura.fecha.toISOString().slice(0, 10),
      contraparte: factura.contraparte,
      cif: factura.cif ?? '',
      base_imponible: Number(factura.baseImponible).toFixed(2),
      iva_pct: Number(factura.ivaPct).toFixed(2),
      cuota_iva: Number(factura.cuotaIva).toFixed(2),
      total: Number(factura.total).toFixed(2),
      estado: factura.estado,
      fecha_pago: factura.fechaPago?.toISOString().slice(0, 10) ?? '',
      ubicacion: factura.ubicacion ?? '',
      notas: factura.notas ?? '',
    }));
    const cabeceras = ['tipo', 'numero', 'fecha', 'contraparte', 'cif', 'base_imponible', 'iva_pct', 'cuota_iva', 'total', 'estado', 'fecha_pago', 'ubicacion', 'notas'];
    return { nombre: 'facturas.csv', formato: 'csv', contenido: generarCsv(cabeceras, filas) };
  }

  @Get('plantilla')
  async plantilla() {
    return {
      nombre: 'plantilla-facturas.csv',
      formato: 'csv',
      contenido: 'tipo,numero,fecha,contraparte,cif,base_imponible,iva_pct,estado,fecha_pago,ubicacion,notas\r\n',
    };
  }

  @Post('importar')
  @RequireRoles('administrador', 'encargado')
  async importar(@Body() body: { csv?: string }) {
    if (!body.csv?.trim()) throw new BadRequestException('Falta el contenido CSV');
    const parseo = parsearCsvFacturas(body.csv);
    const errores = [...parseo.errores];
    const avisos: string[] = [];
    const creadas: any[] = [];

    for (const fila of parseo.filas) {
      const existente = await this.prisma.factura.findFirst({
        where: {
          activo: true,
          tipo: fila.tipo,
          numero: { equals: fila.numero, mode: 'insensitive' },
          contraparte: { equals: fila.contraparte, mode: 'insensitive' },
        },
      });
      if (existente) {
        avisos.push(`La factura ${fila.numero} de ${fila.contraparte} ya existe; se omite`);
        continue;
      }
      const totales = calcularTotalesFactura(fila.baseImponible, fila.ivaPct);
      const creada = await this.prisma.factura.create({
        data: {
          tipo: fila.tipo,
          numero: fila.numero,
          fecha: fila.fecha ?? new Date(),
          contraparte: fila.contraparte,
          cif: fila.cif ?? null,
          baseImponible: new Prisma.Decimal(totales.baseImponible),
          ivaPct: new Prisma.Decimal(totales.ivaPct),
          cuotaIva: new Prisma.Decimal(totales.cuotaIva),
          total: new Prisma.Decimal(totales.total),
          estado: fila.estado,
          fechaPago: fila.fechaPago ?? null,
          ubicacion: fila.ubicacion ?? null,
          notas: fila.notas ?? null,
        },
      });
      creadas.push(creada);
    }

    return { creadas: creadas.length, avisos, errores, facturas: creadas };
  }

  @Post('facturas')
  @RequireRoles('administrador', 'encargado')
  async crear(@Body() body: FacturaBody) {
    const datos = this.normalizar(body);
    return this.prisma.factura.create({ data: datos });
  }

  @Put('facturas/:id')
  @RequireRoles('administrador', 'encargado')
  async actualizar(@Param('id') id: string, @Body() body: FacturaBody) {
    const actual = await this.prisma.factura.findFirst({ where: { id, activo: true } });
    if (!actual) throw new NotFoundException('Factura no encontrada');
    const datos = this.normalizar({
      tipo: body.tipo ?? actual.tipo,
      numero: body.numero ?? actual.numero,
      fecha: body.fecha ?? actual.fecha.toISOString(),
      contraparte: body.contraparte ?? actual.contraparte,
      cif: body.cif === undefined ? actual.cif : body.cif,
      baseImponible: body.baseImponible ?? Number(actual.baseImponible),
      ivaPct: body.ivaPct ?? Number(actual.ivaPct),
      estado: body.estado ?? actual.estado,
      fechaPago: body.fechaPago === undefined ? actual.fechaPago?.toISOString() ?? null : body.fechaPago,
      ubicacion: body.ubicacion === undefined ? actual.ubicacion : body.ubicacion,
      notas: body.notas === undefined ? actual.notas : body.notas,
    });
    return this.prisma.factura.update({ where: { id }, data: datos });
  }

  @Delete('facturas/:id')
  @RequireRoles('administrador', 'encargado')
  async eliminar(@Param('id') id: string) {
    const factura = await this.prisma.factura.findFirst({ where: { id, activo: true } });
    if (!factura) throw new NotFoundException('Factura no encontrada');
    await this.prisma.factura.update({ where: { id }, data: { activo: false } });
    return { borrada: true, mensaje: 'Factura dada de baja' };
  }

  private filtros(q?: string, tipo?: string, estado?: string, desde?: string, hasta?: string) {
    const where: any = { activo: true };
    if (q?.trim()) {
      where.OR = [
        { numero: { contains: q.trim(), mode: 'insensitive' } },
        { contraparte: { contains: q.trim(), mode: 'insensitive' } },
        { cif: { contains: q.trim(), mode: 'insensitive' } },
        { notas: { contains: q.trim(), mode: 'insensitive' } },
      ];
    }
    if (tipo?.trim()) {
      const valor = tipo.trim().toUpperCase();
      if (!TIPOS.includes(valor)) throw new BadRequestException('Tipo de factura no válido');
      where.tipo = valor;
    }
    if (estado?.trim()) {
      const valor = estado.trim().toLowerCase();
      if (!ESTADOS.includes(valor)) throw new BadRequestException('Estado de factura no válido');
      where.estado = valor;
    }
    const inicio = fechaInicio(desde);
    const fin = fechaFin(hasta);
    if (inicio || fin) where.fecha = { ...(inicio ? { gte: inicio } : {}), ...(fin ? { lte: fin } : {}) };
    return where;
  }

  private normalizar(body: FacturaBody) {
    const tipo = (body.tipo ?? 'COMPRA').trim().toUpperCase();
    if (!TIPOS.includes(tipo)) throw new BadRequestException('Tipo de factura no válido');
    const estado = (body.estado ?? 'pendiente').trim().toLowerCase();
    if (!ESTADOS.includes(estado)) throw new BadRequestException('Estado de factura no válido');
    const numero = body.numero?.trim();
    const contraparte = body.contraparte?.trim();
    if (!numero) throw new BadRequestException('El número de factura es obligatorio');
    if (!contraparte) throw new BadRequestException('El proveedor, cliente o contraparte es obligatorio');
    const base = Number(body.baseImponible);
    const iva = Number(body.ivaPct ?? 21);
    let totales;
    try {
      totales = calcularTotalesFactura(base, iva);
    } catch (error) {
      throw new BadRequestException(error instanceof Error ? error.message : 'Importes de factura no válidos');
    }
    const fecha = body.fecha ? fechaOpcional(body.fecha) : new Date();
    if (!fecha) throw new BadRequestException('La fecha de la factura no es válida');
    return {
      tipo,
      numero,
      fecha,
      contraparte,
      cif: body.cif?.trim() || null,
      baseImponible: new Prisma.Decimal(totales.baseImponible),
      ivaPct: new Prisma.Decimal(totales.ivaPct),
      cuotaIva: new Prisma.Decimal(totales.cuotaIva),
      total: new Prisma.Decimal(totales.total),
      estado,
      fechaPago: fechaPagoOpcional(body.fechaPago),
      ubicacion: body.ubicacion?.trim() || null,
      notas: body.notas?.trim() || null,
    };
  }
}
