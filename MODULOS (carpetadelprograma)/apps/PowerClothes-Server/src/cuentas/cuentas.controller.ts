import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  calcularResumenCuenta,
  calcularTotalAbono,
  generarCsv,
  parsearCsvAbonos,
} from '@powerclothes/domain';
import { PrismaService } from '../prisma/prisma.service';
import { RequireRoles } from '../auth/roles.decorator';
import { SessionGuard } from '../auth/session.guard';
import { aplicarStock } from '../stock/stock.service';

type LineaAbonoBody = {
  articuloId: string;
  articuloTallaId?: string | null;
  cantidad: number;
  precioCoste?: number;
};

type AbonoBody = {
  proyectoId?: string;
  referencia?: string;
  fecha?: string;
  notas?: string | null;
  lineas?: LineaAbonoBody[];
};

type ProyectoBody = {
  nombre?: string;
  socio?: string | null;
  tiendaId?: string | null;
  notas?: string | null;
  activo?: boolean;
};

type PagoBody = {
  importe?: number | string;
  concepto?: string;
  tipo?: string;
  fecha?: string;
  notas?: string | null;
};

function fechaOpcional(valor?: string | null): Date {
  if (!valor?.trim()) return new Date();
  const fecha = new Date(valor.includes('T') ? valor : `${valor.trim()}T00:00:00`);
  if (Number.isNaN(fecha.valueOf())) throw new BadRequestException('La fecha no es válida');
  return fecha;
}

function numero(valor: unknown): number {
  const resultado = Number(valor);
  if (!Number.isFinite(resultado)) throw new BadRequestException('Importe no válido');
  return resultado;
}

@Controller('cuentas')
@UseGuards(SessionGuard)
export class CuentasController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('proyectos')
  async listarProyectos() {
    const proyectos = await this.prisma.proyecto.findMany({
      where: { activo: true },
      include: {
        tienda: true,
        abonos: { where: { activo: true }, select: { total: true, estado: true } },
        pagos: { where: { activo: true }, select: { importe: true, tipo: true } },
      },
      orderBy: { nombre: 'asc' },
    });
    return proyectos.map((proyecto) => this.resumenProyecto(proyecto));
  }

  @Get('proyectos/:id')
  async detalleProyecto(@Param('id') id: string) {
    const proyecto = await this.prisma.proyecto.findFirst({
      where: { id, activo: true },
      include: {
        tienda: true,
        abonos: {
          where: { activo: true },
          include: {
            lineas: { include: { articulo: true, articuloTalla: { include: { tallaValor: true } } } },
          },
          orderBy: [{ fecha: 'desc' }, { createdAt: 'desc' }],
        },
        pagos: { where: { activo: true }, orderBy: [{ fecha: 'desc' }, { createdAt: 'desc' }] },
      },
    });
    if (!proyecto) throw new NotFoundException('Proyecto no encontrado');
    return this.resumenProyecto(proyecto, true);
  }

  @Post('proyectos')
  @RequireRoles('administrador', 'encargado')
  async crearProyecto(@Body() body: ProyectoBody) {
    const datos = await this.datosProyecto(body);
    try {
      return await this.prisma.proyecto.create({ data: datos });
    } catch (error) {
      if (this.esDuplicado(error)) throw new ConflictException('Ya existe un proyecto con ese nombre');
      throw error;
    }
  }

  @Put('proyectos/:id')
  @RequireRoles('administrador', 'encargado')
  async actualizarProyecto(@Param('id') id: string, @Body() body: ProyectoBody) {
    const actual = await this.prisma.proyecto.findFirst({ where: { id, activo: true } });
    if (!actual) throw new NotFoundException('Proyecto no encontrado');
    const datos = await this.datosProyecto({
      nombre: body.nombre ?? actual.nombre,
      socio: body.socio === undefined ? actual.socio : body.socio,
      tiendaId: body.tiendaId === undefined ? actual.tiendaId : body.tiendaId,
      notas: body.notas === undefined ? actual.notas : body.notas,
      activo: body.activo ?? actual.activo,
    });
    try {
      return await this.prisma.proyecto.update({ where: { id }, data: datos });
    } catch (error) {
      if (this.esDuplicado(error)) throw new ConflictException('Ya existe un proyecto con ese nombre');
      throw error;
    }
  }

  @Delete('proyectos/:id')
  @RequireRoles('administrador', 'encargado')
  async eliminarProyecto(@Param('id') id: string) {
    const proyecto = await this.prisma.proyecto.findFirst({
      where: { id, activo: true },
      include: { _count: { select: { abonos: true, pagos: true } } },
    });
    if (!proyecto) throw new NotFoundException('Proyecto no encontrado');
    if (proyecto._count.abonos > 0 || proyecto._count.pagos > 0) {
      await this.prisma.proyecto.update({ where: { id }, data: { activo: false } });
      return { borrado: false, mensaje: 'Proyecto dado de baja para conservar su historial' };
    }
    await this.prisma.proyecto.delete({ where: { id } });
    return { borrado: true, mensaje: 'Proyecto eliminado' };
  }

  @Post('proyectos/:id/pagos')
  @RequireRoles('administrador', 'encargado')
  async crearPago(@Param('id') proyectoId: string, @Body() body: PagoBody) {
    const proyecto = await this.prisma.proyecto.findFirst({ where: { id: proyectoId, activo: true } });
    if (!proyecto) throw new NotFoundException('Proyecto no encontrado');
    const tipo = (body.tipo ?? 'PAGO').trim().toUpperCase();
    if (!['PAGO', 'AJUSTE'].includes(tipo)) throw new BadRequestException('Tipo de movimiento no válido');
    const importe = numero(body.importe);
    if (tipo === 'PAGO' && importe <= 0) throw new BadRequestException('El pago debe ser mayor que cero');
    if (tipo === 'AJUSTE' && importe === 0) throw new BadRequestException('El ajuste no puede ser cero');
    return this.prisma.pagoProyecto.create({
      data: {
        proyectoId,
        importe: new Prisma.Decimal(importe),
        tipo,
        concepto: body.concepto?.trim() || (tipo === 'PAGO' ? 'Pago a cuenta' : 'Ajuste manual'),
        fecha: fechaOpcional(body.fecha),
        notas: body.notas?.trim() || null,
      },
    });
  }

  @Delete('pagos/:id')
  @RequireRoles('administrador', 'encargado')
  async eliminarPago(@Param('id') id: string) {
    const pago = await this.prisma.pagoProyecto.findFirst({ where: { id, activo: true } });
    if (!pago) throw new NotFoundException('Pago no encontrado');
    await this.prisma.pagoProyecto.update({ where: { id }, data: { activo: false } });
    return { borrado: true, mensaje: 'Pago dado de baja' };
  }

  @Get('abonos')
  async listarAbonos(
    @Query('proyectoId') proyectoId?: string,
    @Query('estado') estado?: string,
    @Query('q') q?: string,
  ) {
    const where: any = { activo: true };
    if (proyectoId) where.proyectoId = proyectoId;
    if (estado) where.estado = estado;
    if (q?.trim()) {
      where.OR = [
        { referencia: { contains: q.trim(), mode: 'insensitive' } },
        { notas: { contains: q.trim(), mode: 'insensitive' } },
        { proyecto: { nombre: { contains: q.trim(), mode: 'insensitive' } } },
      ];
    }
    return this.prisma.abono.findMany({
      where,
      include: {
        proyecto: true,
        lineas: { include: { articulo: true, articuloTalla: { include: { tallaValor: true } } } },
      },
      orderBy: [{ fecha: 'desc' }, { createdAt: 'desc' }],
    });
  }

  @Get('abonos/:id')
  async detalleAbono(@Param('id') id: string) {
    const abono = await this.prisma.abono.findFirst({
      where: { id, activo: true },
      include: {
        proyecto: true,
        lineas: { include: { articulo: true, articuloTalla: { include: { tallaValor: true } } } },
      },
    });
    if (!abono) throw new NotFoundException('Abono no encontrado');
    return abono;
  }

  @Post('abonos')
  @RequireRoles('administrador', 'encargado')
  async crearAbono(@Body() body: AbonoBody) {
    const datos = await this.datosAbono(body);
    return this.prisma.abono.create({
      data: {
        proyectoId: datos.proyectoId,
        referencia: datos.referencia,
        fecha: datos.fecha,
        notas: datos.notas,
        total: new Prisma.Decimal(datos.total),
        estado: 'borrador',
        lineas: { create: datos.lineas },
      },
      include: { proyecto: true, lineas: { include: { articulo: true, articuloTalla: { include: { tallaValor: true } } } } },
    });
  }

  @Put('abonos/:id')
  @RequireRoles('administrador', 'encargado')
  async actualizarAbono(@Param('id') id: string, @Body() body: AbonoBody) {
    return this.prisma.$transaction(async (tx) => {
      // Bloquea el abono antes de tocar sus líneas para que no se pueda
      // editar a la vez que otro usuario lo aplica.
      const bloqueo = await tx.abono.updateMany({
        where: { id, activo: true, estado: 'borrador' },
        data: { estado: 'borrador' },
      });
      if (bloqueo.count !== 1) {
        const existe = await tx.abono.findFirst({ where: { id, activo: true } });
        if (!existe) throw new NotFoundException('Abono no encontrado');
        throw new ConflictException('Solo se puede editar un abono en borrador');
      }
      const actual = await tx.abono.findUniqueOrThrow({ where: { id } });
      const datos = await this.datosAbono({
        proyectoId: body.proyectoId ?? actual.proyectoId,
        referencia: body.referencia ?? actual.referencia,
        fecha: body.fecha ?? actual.fecha.toISOString(),
        notas: body.notas === undefined ? actual.notas : body.notas,
        lineas: body.lineas,
      });
      await tx.lineaAbono.deleteMany({ where: { abonoId: id } });
      return tx.abono.update({
        where: { id },
        data: {
          proyectoId: datos.proyectoId,
          referencia: datos.referencia,
          fecha: datos.fecha,
          notas: datos.notas,
          total: new Prisma.Decimal(datos.total),
          lineas: { create: datos.lineas },
        },
        include: { proyecto: true, lineas: { include: { articulo: true, articuloTalla: { include: { tallaValor: true } } } } },
      });
    });
  }

  @Post('abonos/:id/aplicar')
  @RequireRoles('administrador', 'encargado')
  async aplicarAbono(@Param('id') id: string) {
    return this.prisma.$transaction(async (tx) => {
      // Cambia el estado de forma condicional antes de descontar stock. Si dos
      // peticiones llegan a la vez, solo una consigue el bloqueo y aplica.
      const bloqueo = await tx.abono.updateMany({
        where: { id, activo: true, estado: 'borrador' },
        data: { estado: 'aplicado' },
      });
      if (bloqueo.count !== 1) {
        const existe = await tx.abono.findFirst({ where: { id, activo: true } });
        if (!existe) throw new NotFoundException('Abono no encontrado');
        throw new ConflictException('Solo se puede aplicar un abono en borrador');
      }
      const abono = await tx.abono.findUniqueOrThrow({
        where: { id },
        include: {
          proyecto: true,
          lineas: { include: { articulo: true, articuloTalla: { include: { tallaValor: true } } } },
        },
      });
      if (abono.lineas.length === 0) throw new BadRequestException('El abono no tiene líneas');

      for (const linea of abono.lineas) {
        await aplicarStock(tx, {
          articuloId: linea.articuloId,
          articuloTallaId: linea.articuloTallaId,
          cantidad: linea.cantidad,
          tipo: 'SALIDA',
        });
        await tx.movimientoStock.create({
          data: {
            articuloId: linea.articuloId,
            articuloTallaId: linea.articuloTallaId,
            abonoId: abono.id,
            temporadaId: linea.articulo.temporadaId,
            tipo: 'SALIDA',
            cantidad: linea.cantidad,
            motivo: `Abono a ${abono.proyecto.nombre}`,
            referencia: abono.referencia,
            precioCoste: linea.precioCoste,
          },
        });
      }

      return tx.abono.update({
        where: { id },
        data: { estado: 'aplicado' },
        include: { proyecto: true, lineas: { include: { articulo: true, articuloTalla: { include: { tallaValor: true } } } } },
      });
    });
  }

  @Post('abonos/:id/anular')
  @RequireRoles('administrador', 'encargado')
  async anularAbono(@Param('id') id: string) {
    return this.prisma.$transaction(async (tx) => {
      const abono = await tx.abono.findFirst({
        where: { id, activo: true },
        include: {
          proyecto: true,
          lineas: { include: { articulo: true, articuloTalla: { include: { tallaValor: true } } } },
        },
      });
      if (!abono) throw new NotFoundException('Abono no encontrado');
      if (abono.estado === 'anulado') return abono;
      if (abono.estado !== 'borrador' && abono.estado !== 'aplicado') {
        throw new ConflictException('El abono no se puede anular en su estado actual');
      }

      // Bloqueo condicional: evita devolver el stock dos veces si se pulsa
      // "Anular" repetidamente o desde dos equipos a la vez.
      const bloqueo = await tx.abono.updateMany({
        where: { id, activo: true, estado: abono.estado },
        data: { estado: 'anulado' },
      });
      if (bloqueo.count !== 1) throw new ConflictException('El abono ya fue modificado por otra operación');

      if (abono.estado === 'borrador') {
        return tx.abono.findUniqueOrThrow({ where: { id }, include: { proyecto: true, lineas: true } });
      }

      for (const linea of abono.lineas) {
        await aplicarStock(tx, {
          articuloId: linea.articuloId,
          articuloTallaId: linea.articuloTallaId,
          cantidad: linea.cantidad,
          tipo: 'ENTRADA',
        });
        await tx.movimientoStock.create({
          data: {
            articuloId: linea.articuloId,
            articuloTallaId: linea.articuloTallaId,
            abonoId: abono.id,
            temporadaId: linea.articulo.temporadaId,
            tipo: 'ENTRADA',
            cantidad: linea.cantidad,
            motivo: `Anulación abono a ${abono.proyecto.nombre}`,
            referencia: abono.referencia,
            precioCoste: linea.precioCoste,
          },
        });
      }

      return tx.abono.update({
        where: { id },
        data: { estado: 'anulado' },
        include: { proyecto: true, lineas: { include: { articulo: true, articuloTalla: { include: { tallaValor: true } } } } },
      });
    });
  }

  @Delete('abonos/:id')
  @RequireRoles('administrador', 'encargado')
  async eliminarAbono(@Param('id') id: string) {
    const abono = await this.prisma.abono.findFirst({ where: { id, activo: true } });
    if (!abono) throw new NotFoundException('Abono no encontrado');
    if (abono.estado !== 'borrador') throw new ConflictException('Solo se puede borrar un abono en borrador; anula los demás');
    await this.prisma.abono.delete({ where: { id } });
    return { borrado: true, mensaje: 'Abono eliminado' };
  }

  @Get('resumen')
  async resumenGlobal() {
    const proyectos = await this.listarProyectos();
    const resumen = proyectos.reduce(
      (total, proyecto) => {
        total.totalAbonado += Number(proyecto.totalAbonado);
        total.totalPagado += Number(proyecto.totalPagado);
        total.totalAjustes += Number(proyecto.totalAjustes);
        total.saldo += Number(proyecto.saldo);
        return total;
      },
      { totalAbonado: 0, totalPagado: 0, totalAjustes: 0, saldo: 0 },
    );
    return { proyectos: proyectos.length, ...resumen };
  }

  @Get('exportar-abonos')
  async exportarAbonos(@Query('proyectoId') proyectoId?: string) {
    const abonos = await this.prisma.abono.findMany({
      where: { activo: true, estado: 'aplicado', ...(proyectoId ? { proyectoId } : {}) },
      include: {
        proyecto: true,
        lineas: { include: { articulo: true, articuloTalla: { include: { tallaValor: true } } } },
      },
      orderBy: { fecha: 'asc' },
    });
    const filas = abonos.flatMap((abono) => abono.lineas.map((linea) => ({
      proyecto: abono.proyecto.nombre,
      referencia: abono.referencia,
      fecha: abono.fecha.toISOString().slice(0, 10),
      articulo: linea.articulo.codigo,
      talla: linea.articuloTalla?.tallaValor.valor ?? '',
      cantidad: linea.cantidad,
      precio_coste: Number(linea.precioCoste).toFixed(2),
      total_linea: (linea.cantidad * Number(linea.precioCoste)).toFixed(2),
      estado: abono.estado,
      notas: abono.notas ?? '',
    })));
    const cabeceras = ['proyecto', 'referencia', 'fecha', 'articulo', 'talla', 'cantidad', 'precio_coste', 'total_linea', 'estado', 'notas'];
    return { nombre: 'abonos-proyectos.csv', formato: 'csv', contenido: generarCsv(cabeceras, filas) };
  }

  @Get('plantilla-abonos')
  async plantillaAbonos() {
    return {
      nombre: 'plantilla-abonos.csv',
      formato: 'csv',
      contenido: 'proyecto,referencia,fecha,articulo,talla,cantidad,precio_coste,notas\r\n',
    };
  }

  @Post('importar-abonos')
  @RequireRoles('administrador', 'encargado')
  async importarAbonos(@Body() body: { csv?: string }) {
    if (!body.csv?.trim()) throw new BadRequestException('Falta el contenido CSV');
    const parseo = parsearCsvAbonos(body.csv);
    const errores = [...parseo.errores];
    const creados: any[] = [];

    for (const documento of parseo.documentos) {
      const proyecto = await this.prisma.proyecto.findFirst({
        where: { activo: true, nombre: { equals: documento.proyecto, mode: 'insensitive' } },
      });
      if (!proyecto) {
        errores.push(`Abono ${documento.referencia}: el proyecto "${documento.proyecto}" no existe`);
        continue;
      }
      const lineas: any[] = [];
      let documentoValido = true;
      for (const linea of documento.lineas) {
        const articulo = await this.prisma.articulo.findFirst({
          where: {
            activo: true,
            OR: [
              { codigo: { equals: linea.articulo, mode: 'insensitive' } },
              { codigoBarras: { equals: linea.articulo, mode: 'insensitive' } },
            ],
          },
          include: { tallas: { where: { activo: true }, include: { tallaValor: true } } },
        });
        if (!articulo) {
          errores.push(`Abono ${documento.referencia}: no se encontró el artículo "${linea.articulo}"`);
          documentoValido = false;
          continue;
        }
        let talla = null;
        if (linea.talla) {
          talla = articulo.tallas.find((item) => item.tallaValor.valor.toLowerCase() === linea.talla!.toLowerCase());
          if (!talla) {
            errores.push(`Abono ${documento.referencia}: la talla "${linea.talla}" no existe en ${articulo.codigo}`);
            documentoValido = false;
            continue;
          }
        } else if (articulo.tallas.length > 0) {
          errores.push(`Abono ${documento.referencia}: indica la talla de ${articulo.codigo}`);
          documentoValido = false;
          continue;
        }
        lineas.push({
          articuloId: articulo.id,
          articuloTallaId: talla?.id ?? null,
          cantidad: linea.cantidad,
          precioCoste: new Prisma.Decimal(linea.precioCoste),
        });
      }
      if (!documentoValido) continue;
      const total = calcularTotalAbono(lineas.map((linea) => ({ cantidad: linea.cantidad, precioCoste: Number(linea.precioCoste) })));
      const creado = await this.prisma.abono.create({
        data: {
          proyectoId: proyecto.id,
          referencia: documento.referencia,
          fecha: documento.fecha ?? new Date(),
          total: new Prisma.Decimal(total),
          estado: 'borrador',
          notas: documento.notas?.trim() || 'Importado desde CSV',
          lineas: { create: lineas },
        },
      });
      creados.push(creado);
    }

    return { creados: creados.length, errores, abonos: creados };
  }

  private async datosProyecto(body: ProyectoBody) {
    const nombre = body.nombre?.trim();
    if (!nombre) throw new BadRequestException('El nombre del proyecto es obligatorio');
    if (body.tiendaId) {
      const tienda = await this.prisma.tienda.findUnique({ where: { id: body.tiendaId } });
      if (!tienda) throw new BadRequestException('La tienda seleccionada no existe');
    }
    return {
      nombre,
      socio: body.socio?.trim() || null,
      tiendaId: body.tiendaId || null,
      notas: body.notas?.trim() || null,
      activo: body.activo ?? true,
    };
  }

  private async datosAbono(body: AbonoBody) {
    const proyectoId = body.proyectoId?.trim();
    const referencia = body.referencia?.trim();
    if (!proyectoId) throw new BadRequestException('Selecciona un proyecto');
    if (!referencia) throw new BadRequestException('La referencia del abono es obligatoria');
    if (!body.lineas?.length) throw new BadRequestException('El abono debe tener al menos una línea');
    const proyecto = await this.prisma.proyecto.findFirst({ where: { id: proyectoId, activo: true } });
    if (!proyecto) throw new NotFoundException('Proyecto no encontrado');

    const lineas = [];
    for (const linea of body.lineas) {
      if (!linea.articuloId) throw new BadRequestException('Cada línea debe tener un artículo');
      const cantidad = Number(linea.cantidad);
      const coste = Number(linea.precioCoste);
      if (!Number.isInteger(cantidad) || cantidad <= 0) throw new BadRequestException('La cantidad debe ser un entero mayor que cero');
      if (!Number.isFinite(coste) || coste < 0) throw new BadRequestException('El precio de coste no es válido');
      const articulo = await this.prisma.articulo.findFirst({
        where: { id: linea.articuloId, activo: true },
        include: { tallas: { where: { activo: true } } },
      });
      if (!articulo) throw new BadRequestException('El artículo de la línea no existe o está inactivo');
      if (linea.articuloTallaId) {
        const talla = articulo.tallas.find((item) => item.id === linea.articuloTallaId);
        if (!talla) throw new BadRequestException(`La talla no pertenece al artículo ${articulo.codigo}`);
      } else if (articulo.tallas.length > 0) {
        throw new BadRequestException(`Indica la talla del artículo ${articulo.codigo}`);
      }
      lineas.push({
        articuloId: articulo.id,
        articuloTallaId: linea.articuloTallaId || null,
        cantidad,
        precioCoste: new Prisma.Decimal(coste),
      });
    }

    return {
      proyectoId,
      referencia,
      fecha: fechaOpcional(body.fecha),
      notas: body.notas?.trim() || null,
      total: calcularTotalAbono(lineas.map((linea) => ({ cantidad: linea.cantidad, precioCoste: Number(linea.precioCoste) }))),
      lineas,
    };
  }

  private resumenProyecto(proyecto: any, detalle = false) {
    const abonos = proyecto.abonos ?? [];
    const pagos = proyecto.pagos ?? [];
    const totalAbonado = abonos
      .filter((abono: any) => abono.estado === 'aplicado')
      .reduce((total: number, abono: any) => total + Number(abono.total), 0);
    const resumen = calcularResumenCuenta(
      totalAbonado,
      pagos.map((pago: any) => ({ importe: Number(pago.importe), tipo: pago.tipo })),
    );
    const base = {
      ...proyecto,
      ...resumen,
      numeroAbonos: abonos.length,
      numeroPagos: pagos.length,
    };
    if (!detalle) {
      delete base.abonos;
      delete base.pagos;
    }
    return base;
  }

  private esDuplicado(error: unknown) {
    return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
  }
}
