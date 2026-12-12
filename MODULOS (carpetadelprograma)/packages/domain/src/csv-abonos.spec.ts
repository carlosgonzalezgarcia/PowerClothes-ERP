import { describe, expect, it } from 'vitest';
import { parsearCsvAbonos } from './csv-abonos.js';

describe('importación CSV de abonos', () => {
  it('agrupa las líneas en un documento por proyecto y referencia', () => {
    const csv = [
      'proyecto,referencia,fecha,articulo,talla,cantidad,precio_coste,notas',
      'Pinoso,AB-001,2026-12-01,CAM-001,M,2,10.50,Reparto',
      'Pinoso,AB-001,2026-12-01,CAM-002,L,1,5.00,Reparto',
      'Gonor,AB-002,2026-12-02,PNT-001,40,3,20.00,',
    ].join('\n');
    const resultado = parsearCsvAbonos(csv);
    expect(resultado.errores).toEqual([]);
    expect(resultado.documentos).toHaveLength(2);
    expect(resultado.documentos[0].lineas).toHaveLength(2);
    expect(resultado.documentos[0].lineas[0].cantidad).toBe(2);
    expect(resultado.documentos[1].proyecto).toBe('Gonor');
  });

  it('informa de columnas obligatorias ausentes', () => {
    const resultado = parsearCsvAbonos('proyecto,referencia\nPinoso,AB-001');
    expect(resultado.documentos).toEqual([]);
    expect(resultado.errores.some((error) => error.includes('articulo'))).toBe(true);
  });

  it('rechaza líneas sin cantidad válida', () => {
    const csv = [
      'proyecto,referencia,articulo,cantidad,precio_coste',
      'Pinoso,AB-001,CAM-001,0,10',
    ].join('\n');
    expect(parsearCsvAbonos(csv).errores).toHaveLength(1);
  });
});
