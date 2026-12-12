export type FilaCsvFactura = {
  numeroLinea: number;
  tipo: string;
  numero: string;
  fecha?: Date;
  contraparte: string;
  cif?: string;
  baseImponible: number;
  ivaPct: number;
  estado: string;
  fechaPago?: Date;
  ubicacion?: string;
  notas?: string;
};

export type ResultadoCsvFacturas = { filas: FilaCsvFactura[]; errores: string[] };

const TIPOS = ['COMPRA', 'VENTA', 'GASTO'];
const ESTADOS = ['pendiente', 'pagada', 'parcial', 'anulada'];

function celdas(texto: string) {
  const separador = texto.split('\n')[0]?.includes(';') ? ';' : ',';
  const filas: string[][] = [];
  let fila: string[] = [], valor = '', comillas = false;
  for (let i = 0; i < texto.length; i += 1) {
    const caracter = texto[i];
    if (caracter === '"') {
      if (comillas && texto[i + 1] === '"') { valor += '"'; i += 1; } else comillas = !comillas;
    } else if (caracter === separador && !comillas) { fila.push(valor.trim()); valor = ''; }
    else if ((caracter === '\n' || caracter === '\r') && !comillas) {
      if (caracter === '\r' && texto[i + 1] === '\n') i += 1;
      fila.push(valor.trim()); valor = '';
      if (fila.some(Boolean)) filas.push(fila);
      fila = [];
    } else valor += caracter;
  }
  fila.push(valor.trim());
  if (fila.some(Boolean)) filas.push(fila);
  return filas;
}

function numero(valor?: string) {
  if (!valor?.trim()) return undefined;
  const texto = valor.includes(',') ? valor.replace(/\./g, '').replace(',', '.') : valor;
  const resultado = Number(texto);
  return Number.isFinite(resultado) ? resultado : undefined;
}

function fecha(valor?: string) {
  if (!valor?.trim()) return undefined;
  const resultado = new Date(valor.includes('T') ? valor : `${valor.trim()}T00:00:00`);
  return Number.isNaN(resultado.valueOf()) ? null : resultado;
}

/**
 * Importa facturas desde un CSV con una fila por factura.
 * Columnas obligatorias: numero, contraparte y base_imponible.
 * Opcionales: tipo, fecha, cif, iva_pct, estado, fecha_pago, ubicacion, notas.
 */
export function parsearCsvFacturas(texto: string): ResultadoCsvFacturas {
  const tabla = celdas(texto.replace(/^\uFEFF/, ''));
  if (tabla.length < 2) return { filas: [], errores: ['El CSV debe incluir cabecera y al menos una factura'] };
  const nombres = tabla[0].map((valor) => valor.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[\s-]+/g, '_'));
  const errores: string[] = [];
  const requeridas = ['numero', 'contraparte', 'base_imponible'];
  for (const nombre of requeridas) {
    if (!nombres.includes(nombre)) errores.push(`Falta la columna obligatoria: ${nombre}`);
  }
  if (errores.length) return { filas: [], errores };
  const obtener = (fila: string[], nombre: string) => fila[nombres.indexOf(nombre)]?.trim();
  const filas: FilaCsvFactura[] = [];

  tabla.slice(1).forEach((fila, indice) => {
    const numeroFactura = obtener(fila, 'numero');
    const contraparte = obtener(fila, 'contraparte');
    const base = numero(obtener(fila, 'base_imponible'));
    const iva = numero(obtener(fila, 'iva_pct') ?? '21') ?? 21;
    const tipo = (obtener(fila, 'tipo') || 'COMPRA').toUpperCase();
    const estado = (obtener(fila, 'estado') || 'pendiente').toLowerCase();
    const fechaFactura = fecha(obtener(fila, 'fecha'));
    const fechaPago = fecha(obtener(fila, 'fecha_pago'));
    if (!numeroFactura || !contraparte || base === undefined || base < 0 || !TIPOS.includes(tipo) || !ESTADOS.includes(estado) || iva < 0 || iva > 100 || fechaFactura === null || fechaPago === null) {
      errores.push(`Línea ${indice + 2}: factura no válida`);
      return;
    }
    filas.push({
      numeroLinea: indice + 2,
      tipo,
      numero: numeroFactura,
      fecha: fechaFactura,
      contraparte,
      cif: obtener(fila, 'cif') || undefined,
      baseImponible: base,
      ivaPct: iva,
      estado,
      fechaPago: fechaPago ?? undefined,
      ubicacion: obtener(fila, 'ubicacion') || undefined,
      notas: obtener(fila, 'notas') || undefined,
    });
  });

  return { filas, errores };
}
