import { describe, expect, it } from 'vitest';
import { calcularResumenCuenta, calcularTotalesFactura, calcularTotalAbono } from './facturacion.js';

describe('facturación y cuentas de socios', () => {
  it('calcula cuota de IVA y total de una factura', () => {
    expect(calcularTotalesFactura(100, 21)).toEqual({
      baseImponible: 100,
      ivaPct: 21,
      cuotaIva: 21,
      total: 121,
    });
  });

  it('redondea la cuota al céntimo', () => {
    expect(calcularTotalesFactura(19.99, 21)).toEqual({
      baseImponible: 19.99,
      ivaPct: 21,
      cuotaIva: 4.2,
      total: 24.19,
    });
  });

  it('rechaza bases o IVA no válidos', () => {
    expect(() => calcularTotalesFactura(-1, 21)).toThrow();
    expect(() => calcularTotalesFactura(10, 101)).toThrow();
  });

  it('suma el valor de las líneas de un abono', () => {
    expect(calcularTotalAbono([
      { cantidad: 2, precioCoste: 10.5 },
      { cantidad: 1, precioCoste: 4.25 },
    ])).toBe(25.25);
  });

  it('calcula el saldo con pagos y ajustes', () => {
    expect(calcularResumenCuenta(1000, [
      { importe: 300, tipo: 'PAGO' },
      { importe: -25, tipo: 'AJUSTE' },
    ])).toEqual({
      totalAbonado: 1000,
      totalPagado: 300,
      totalAjustes: -25,
      saldo: 675,
    });
  });
});
