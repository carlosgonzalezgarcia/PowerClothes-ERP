import { describe, expect, it } from 'vitest';
import { parsearCsvFacturas } from './csv-facturas.js';

describe('importación CSV de facturas', () => {
  it('lee una factura con IVA y estado', () => {
    const csv = [
      'tipo,numero,fecha,contraparte,cif,base_imponible,iva_pct,estado,notas',
      'COMPRA,F-001,2026-12-01,Textiles Sur,B12345678,1000,21,pagada,Archivador A',
    ].join('\n');
    const resultado = parsearCsvFacturas(csv);
    expect(resultado.errores).toEqual([]);
    expect(resultado.filas).toHaveLength(1);
    expect(resultado.filas[0]).toMatchObject({
      tipo: 'COMPRA',
      numero: 'F-001',
      baseImponible: 1000,
      ivaPct: 21,
      estado: 'pagada',
    });
  });

  it('admite comas decimales y punto y coma como separador', () => {
    const csv = [
      'numero;contraparte;base_imponible;iva_pct',
      'F-002;Proveedor;1.234,56;21',
    ].join('\n');
    const resultado = parsearCsvFacturas(csv);
    expect(resultado.errores).toEqual([]);
    expect(resultado.filas[0].baseImponible).toBe(1234.56);
  });

  it('informa de columnas obligatorias ausentes', () => {
    const resultado = parsearCsvFacturas('numero,contraparte\nF-001,Proveedor');
    expect(resultado.filas).toEqual([]);
    expect(resultado.errores.some((error) => error.includes('base_imponible'))).toBe(true);
  });

  it('rechaza estados desconocidos', () => {
    const csv = [
      'numero,contraparte,base_imponible,estado',
      'F-003,Proveedor,100,perdida',
    ].join('\n');
    expect(parsearCsvFacturas(csv).errores).toHaveLength(1);
  });
});
