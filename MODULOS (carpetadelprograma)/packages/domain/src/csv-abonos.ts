export type LineaCsvAbono = {
  numeroLinea: number;
  proyecto: string;
  referencia: string;
  fecha?: Date;
  articulo: string;
  talla?: string;
  cantidad: number;
  precioCoste: number;
  notas?: string;
};

export type DocumentoCsvAbono = {
  proyecto: string;
  referencia: string;
  fecha?: Date;
  notas?: string;
  lineas: LineaCsvAbono[];
};

export type ResultadoCsvAbonos = { documentos: DocumentoCsvAbono[]; errores: string[] };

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

/**
 * Importa abonos desde un CSV con una línea por artículo/talla.
 * Las columnas obligatorias son proyecto, referencia, articulo, cantidad y
 * precio_coste. fecha, talla y notas son opcionales.
 */
export function parsearCsvAbonos(texto: string): ResultadoCsvAbonos {
  const tabla = celdas(texto.replace(/^\uFEFF/, ''));
  if (tabla.length < 2) return { documentos: [], errores: ['El CSV debe incluir cabecera y al menos una línea'] };
  const nombres = tabla[0].map((valor) => valor.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[\s-]+/g, '_'));
  const requeridas = ['proyecto', 'referencia', 'articulo', 'cantidad', 'precio_coste'];
  const errores = requeridas.filter((nombre) => !nombres.includes(nombre)).map((nombre) => `Falta la columna obligatoria: ${nombre}`);
  if (errores.length) return { documentos: [], errores };
  const obtener = (fila: string[], nombre: string) => fila[nombres.indexOf(nombre)]?.trim();
  const lineas: LineaCsvAbono[] = [];

  tabla.slice(1).forEach((fila, indice) => {
    const cantidad = numero(obtener(fila, 'cantidad'));
    const coste = numero(obtener(fila, 'precio_coste'));
    const fechaTexto = obtener(fila, 'fecha');
    const fecha = fechaTexto ? new Date(`${fechaTexto}T00:00:00`) : undefined;
    const proyecto = obtener(fila, 'proyecto');
    const referencia = obtener(fila, 'referencia');
    const articulo = obtener(fila, 'articulo');
    if (!proyecto || !referencia || !articulo || !Number.isInteger(cantidad) || (cantidad ?? 0) <= 0 || !Number.isFinite(coste) || (coste ?? -1) < 0 || (fecha && Number.isNaN(fecha.valueOf()))) {
      errores.push(`Línea ${indice + 2}: datos de abono no válidos`);
      return;
    }
    lineas.push({
      numeroLinea: indice + 2,
      proyecto,
      referencia,
      fecha,
      articulo,
      talla: obtener(fila, 'talla') || undefined,
      cantidad: cantidad!,
      precioCoste: coste!,
      notas: obtener(fila, 'notas') || undefined,
    });
  });

  const mapa = new Map<string, DocumentoCsvAbono>();
  for (const linea of lineas) {
    const clave = `${linea.proyecto.toLocaleLowerCase()}|${linea.referencia}|${linea.fecha?.toISOString().slice(0, 10) ?? ''}`;
    const documento = mapa.get(clave);
    if (!documento) {
      mapa.set(clave, {
        proyecto: linea.proyecto,
        referencia: linea.referencia,
        fecha: linea.fecha,
        notas: linea.notas,
        lineas: [linea],
      });
    } else documento.lineas.push(linea);
  }
  return { documentos: [...mapa.values()], errores };
}
