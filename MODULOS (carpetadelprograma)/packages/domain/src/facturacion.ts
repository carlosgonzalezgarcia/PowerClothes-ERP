export type TotalesFactura = {
  baseImponible: number;
  ivaPct: number;
  cuotaIva: number;
  total: number;
};

export function redondearMoneda(valor: number): number {
  return Number((Number(valor) || 0).toFixed(2));
}

/**
 * Calcula la cuota de IVA y el total de una factura a partir de la base y el
 * porcentaje. Se redondea a dos decimales, como en una factura real.
 */
export function calcularTotalesFactura(baseImponible: number, ivaPct: number): TotalesFactura {
  const base = redondearMoneda(baseImponible);
  const iva = Number(ivaPct);
  if (!Number.isFinite(base) || base < 0) throw new Error('La base imponible no es válida');
  if (!Number.isFinite(iva) || iva < 0 || iva > 100) throw new Error('El IVA debe estar entre 0 y 100');
  const cuotaIva = redondearMoneda(base * (iva / 100));
  return {
    baseImponible: base,
    ivaPct: iva,
    cuotaIva,
    total: redondearMoneda(base + cuotaIva),
  };
}

export type LineaAbonoValor = {
  cantidad: number;
  precioCoste: number;
};

/** Valor de la mercancía de un abono: cantidad por coste de cada línea. */
export function calcularTotalAbono(lineas: LineaAbonoValor[]): number {
  return redondearMoneda(
    lineas.reduce((total, linea) => {
      const cantidad = Number(linea.cantidad);
      const coste = Number(linea.precioCoste);
      if (!Number.isFinite(cantidad) || !Number.isFinite(coste)) return total;
      return total + cantidad * coste;
    }, 0),
  );
}

export type ResumenCuentaProyecto = {
  totalAbonado: number;
  totalPagado: number;
  totalAjustes: number;
  saldo: number;
};

/**
 * Saldo de un proyecto desde el punto de vista de la tienda:
 * lo abonado menos lo pagado, más los ajustes (que pueden ser negativos).
 * Un saldo positivo significa que el socio/proyecto debe dinero.
 */
export function calcularResumenCuenta(
  totalAbonado: number,
  pagos: Array<{ importe: number; tipo?: string }>,
): ResumenCuentaProyecto {
  let totalPagado = 0;
  let totalAjustes = 0;
  for (const pago of pagos) {
    const importe = Number(pago.importe) || 0;
    if ((pago.tipo ?? 'PAGO').toUpperCase() === 'AJUSTE') totalAjustes += importe;
    else totalPagado += importe;
  }
  const abonado = redondearMoneda(totalAbonado);
  const pagado = redondearMoneda(totalPagado);
  const ajustes = redondearMoneda(totalAjustes);
  return {
    totalAbonado: abonado,
    totalPagado: pagado,
    totalAjustes: ajustes,
    saldo: redondearMoneda(abonado - pagado + ajustes),
  };
}
