import React, { useEffect, useMemo, useRef, useState } from 'react';
import './Facturacion.css';
import { calcularTotalesFactura, formatearImporteEuro } from '@powerclothes/domain';
import { toast } from '../components/ToastNotification';
import { Dialogo } from '../components/Dialogo';
import { BtnIcon } from '../components/common/BtnIcon';
import { MensajeVacio } from '../components/common/MensajeVacio';
import { facturacion, type Factura, type ResumenFacturacion } from '../api/endpoints';
import { descargarTexto } from '../utils/descargar';

const TIPOS = [
  { valor: 'COMPRA', etiqueta: 'Compra' },
  { valor: 'VENTA', etiqueta: 'Venta' },
  { valor: 'GASTO', etiqueta: 'Gasto' },
];

const ESTADOS = [
  { valor: 'pendiente', etiqueta: 'Pendiente' },
  { valor: 'parcial', etiqueta: 'Parcial' },
  { valor: 'pagada', etiqueta: 'Pagada' },
  { valor: 'anulada', etiqueta: 'Anulada' },
];

const filtrosVacios = { q: '', tipo: '', estado: '', desde: '', hasta: '' };

function fechaCorta(valor: string | null | undefined) {
  if (!valor) return '-';
  const fecha = new Date(valor);
  if (Number.isNaN(fecha.valueOf())) return '-';
  return fecha.toLocaleDateString('es-ES');
}

function euros(valor: string | number) {
  return formatearImporteEuro(Number(valor) || 0);
}

export const FacturacionScreen: React.FC = () => {
  const [facturas, setFacturas] = useState<Factura[]>([]);
  const [resumen, setResumen] = useState<ResumenFacturacion | null>(null);
  const [filtros, setFiltros] = useState(filtrosVacios);
  const [cargando, setCargando] = useState(true);
  const [modal, setModal] = useState<{ factura?: Factura } | null>(null);
  const [eliminar, setEliminar] = useState<Factura | null>(null);
  const [importando, setImportando] = useState(false);
  const archivoRef = useRef<HTMLInputElement>(null);

  const cargar = async () => {
    setCargando(true);
    try {
      const [lista, datos] = await Promise.all([
        facturacion.listar(filtros),
        facturacion.resumen(filtros),
      ]);
      setFacturas(lista);
      setResumen(datos);
    } catch (error) {
      toast.error('No se pudieron cargar las facturas: ' + (error instanceof Error ? error.message : 'error desconocido'));
    } finally {
      setCargando(false);
    }
  };

  useEffect(() => { cargar(); }, [filtros]);

  const exportar = async () => {
    try {
      const archivo = await facturacion.exportar(filtros);
      descargarTexto(archivo.nombre, archivo.contenido);
      toast.success('Facturas exportadas');
    } catch (error) {
      toast.error('No se pudo exportar: ' + (error instanceof Error ? error.message : 'error desconocido'));
    }
  };

  const descargarPlantilla = async () => {
    try {
      const archivo = await facturacion.plantilla();
      descargarTexto(archivo.nombre, archivo.contenido);
    } catch (error) {
      toast.error('No se pudo descargar la plantilla: ' + (error instanceof Error ? error.message : 'error desconocido'));
    }
  };

  const importar = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const archivo = event.target.files?.[0];
    event.target.value = '';
    if (!archivo) return;
    setImportando(true);
    try {
      const texto = await archivo.text();
      const resultado = await facturacion.importar(texto);
      if (resultado.creadas > 0) toast.success(`${resultado.creadas} factura(s) importadas`);
      if (resultado.avisos.length) {
        toast.info(`${resultado.avisos.length} factura(s) omitidas por duplicado`);
        console.warn('Importación de facturas:', resultado.avisos);
      }
      if (resultado.errores.length) {
        toast.error(`Importación con ${resultado.errores.length} error(es). Revisa la consola.`);
        console.warn('Errores de importación de facturas:', resultado.errores);
      }
      await cargar();
    } catch (error) {
      toast.error('No se pudo importar: ' + (error instanceof Error ? error.message : 'error desconocido'));
    } finally {
      setImportando(false);
    }
  };

  const borrar = async () => {
    if (!eliminar) return;
    try {
      const resultado = await facturacion.eliminar(eliminar.id);
      toast.success(resultado.mensaje);
      setEliminar(null);
      await cargar();
    } catch (error) {
      toast.error('No se pudo dar de baja: ' + (error instanceof Error ? error.message : 'error desconocido'));
    }
  };

  const totales = useMemo(() => ({
    base: resumen?.baseImponible ?? 0,
    iva: resumen?.cuotaIva ?? 0,
    total: resumen?.total ?? 0,
    pendiente: resumen?.pendiente ?? 0,
    pagado: resumen?.pagado ?? 0,
  }), [resumen]);

  return (
    <div className="informes-container facturacion-container">
      <header className="informes-header">
        <div>
          <h2>Facturación</h2>
          <p className="facturacion-subtitulo">Registro de facturas físicas, IVA y totales para la contabilidad.</p>
        </div>
        <div className="facturacion-acciones">
          <button className="btn btn-sm" type="button" onClick={descargarPlantilla}>Plantilla CSV</button>
          <button className="btn btn-sm" type="button" disabled={importando} onClick={() => archivoRef.current?.click()}>{importando ? 'Importando…' : 'Importar CSV'}</button>
          <input ref={archivoRef} hidden type="file" accept=".csv,text/csv" onChange={importar} />
          <button className="btn btn-sm" type="button" onClick={exportar}>Exportar CSV</button>
          <BtnIcon icon="+" label="Nueva factura" variant="primary" onClick={() => setModal({})} />
        </div>
      </header>

      <div className="informes-grid">
        <div className="info-card info-primary">
          <div className="info-content"><span className="info-label">Facturas</span><span className="info-valor">{resumen?.numeroFacturas ?? 0}</span></div>
        </div>
        <div className="info-card info-info">
          <div className="info-content"><span className="info-label">Base imponible</span><span className="info-valor">{euros(totales.base)}</span></div>
        </div>
        <div className="info-card info-accent">
          <div className="info-content"><span className="info-label">IVA</span><span className="info-valor">{euros(totales.iva)}</span></div>
        </div>
        <div className="info-card info-success">
          <div className="info-content"><span className="info-label">Total</span><span className="info-valor">{euros(totales.total)}</span></div>
        </div>
        <div className="info-card info-warning">
          <div className="info-content"><span className="info-label">Pendiente</span><span className="info-valor">{euros(totales.pendiente)}</span></div>
        </div>
        <div className="info-card info-muted">
          <div className="info-content"><span className="info-label">Pagado</span><span className="info-valor">{euros(totales.pagado)}</span></div>
        </div>
      </div>

      <div className="informes-toolbar facturacion-filtros">
        <input className="input" placeholder="Buscar número, contraparte, CIF o notas" value={filtros.q} onChange={(event) => setFiltros({ ...filtros, q: event.target.value })} />
        <select className="input" value={filtros.tipo} onChange={(event) => setFiltros({ ...filtros, tipo: event.target.value })}>
          <option value="">Todos los tipos</option>
          {TIPOS.map((tipo) => <option key={tipo.valor} value={tipo.valor}>{tipo.etiqueta}</option>)}
        </select>
        <select className="input" value={filtros.estado} onChange={(event) => setFiltros({ ...filtros, estado: event.target.value })}>
          <option value="">Todos los estados</option>
          {ESTADOS.map((estado) => <option key={estado.valor} value={estado.valor}>{estado.etiqueta}</option>)}
        </select>
        <label className="facturacion-fecha">Desde <input className="input" type="date" value={filtros.desde} onChange={(event) => setFiltros({ ...filtros, desde: event.target.value })} /></label>
        <label className="facturacion-fecha">Hasta <input className="input" type="date" value={filtros.hasta} onChange={(event) => setFiltros({ ...filtros, hasta: event.target.value })} /></label>
        <button className="btn" type="button" onClick={() => setFiltros(filtrosVacios)}>Limpiar</button>
      </div>

      {cargando ? (
        <div className="informes-empty">Cargando facturas…</div>
      ) : facturas.length === 0 ? (
        <MensajeVacio title="Todavía no hay facturas" subtitle="Registra aquí las facturas que están en papel para llevar su control y sus totales." icon="" />
      ) : (
        <div className="informes-tabla facturacion-tabla">
          <table>
            <thead>
              <tr>
                <th>Fecha</th><th>Tipo</th><th>Número</th><th>Contraparte</th><th>Base</th><th>IVA</th><th>Total</th><th>Estado</th><th>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {facturas.map((factura) => (
                <tr key={factura.id}>
                  <td>{fechaCorta(factura.fecha)}</td>
                  <td>{TIPOS.find((tipo) => tipo.valor === factura.tipo)?.etiqueta ?? factura.tipo}</td>
                  <td className="mono">{factura.numero}</td>
                  <td>
                    <strong>{factura.contraparte}</strong>
                    {factura.cif && <div className="facturacion-secundario">{factura.cif}</div>}
                  </td>
                  <td className="num">{euros(factura.baseImponible)}</td>
                  <td className="num">{euros(factura.cuotaIva)} <span className="facturacion-secundario">({Number(factura.ivaPct)}%)</span></td>
                  <td className="num">{euros(factura.total)}</td>
                  <td><span className={`facturacion-estado facturacion-estado--${factura.estado}`}>{factura.estado}</span></td>
                  <td className="facturacion-acciones-fila">
                    <button className="btn btn-sm" type="button" onClick={() => setModal({ factura })}>Editar</button>
                    <button className="btn btn-danger btn-sm" type="button" onClick={() => setEliminar(factura)}>Baja</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {modal && <FacturaModal factura={modal.factura} onCerrar={() => setModal(null)} onGuardado={async () => { setModal(null); await cargar(); }} />}

      {eliminar && (
        <Dialogo
          titulo="Dar de baja la factura"
          mensaje={`¿Dar de baja la factura ${eliminar.numero} de ${eliminar.contraparte}? No se borrará del historial.`}
          textoAceptar="Dar de baja"
          onAceptar={borrar}
          onCancelar={() => setEliminar(null)}
        />
      )}
    </div>
  );
};

function FacturaModal({ factura, onCerrar, onGuardado }: { factura?: Factura; onCerrar: () => void; onGuardado: () => void }) {
  const [formulario, setFormulario] = useState({
    tipo: factura?.tipo ?? 'COMPRA',
    numero: factura?.numero ?? '',
    fecha: factura?.fecha?.slice(0, 10) ?? new Date().toISOString().slice(0, 10),
    contraparte: factura?.contraparte ?? '',
    cif: factura?.cif ?? '',
    baseImponible: factura ? String(Number(factura.baseImponible)) : '',
    ivaPct: factura ? String(Number(factura.ivaPct)) : '21',
    estado: factura?.estado ?? 'pendiente',
    fechaPago: factura?.fechaPago?.slice(0, 10) ?? '',
    ubicacion: factura?.ubicacion ?? '',
    notas: factura?.notas ?? '',
  });
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    const manejar = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCerrar();
      }
    };
    window.addEventListener('keydown', manejar);
    return () => window.removeEventListener('keydown', manejar);
  }, [onCerrar]);

  const totales = useMemo(() => {
    try {
      return calcularTotalesFactura(Number(formulario.baseImponible) || 0, Number(formulario.ivaPct) || 0);
    } catch {
      return { baseImponible: 0, ivaPct: 0, cuotaIva: 0, total: 0 };
    }
  }, [formulario.baseImponible, formulario.ivaPct]);

  const guardar = async (event: React.FormEvent) => {
    event.preventDefault();
    setGuardando(true);
    try {
      const datos = {
        tipo: formulario.tipo,
        numero: formulario.numero,
        fecha: formulario.fecha,
        contraparte: formulario.contraparte,
        cif: formulario.cif || null,
        baseImponible: Number(formulario.baseImponible),
        ivaPct: Number(formulario.ivaPct),
        estado: formulario.estado,
        fechaPago: formulario.fechaPago || null,
        ubicacion: formulario.ubicacion || null,
        notas: formulario.notas || null,
      };
      if (factura) await facturacion.actualizar(factura.id, datos);
      else await facturacion.crear(datos);
      toast.success(factura ? 'Factura actualizada' : 'Factura registrada');
      onGuardado();
    } catch (error) {
      toast.error('No se pudo guardar la factura: ' + (error instanceof Error ? error.message : 'error desconocido'));
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div className="facturacion-modal-fondo" role="presentation" data-esc-handler onMouseDown={(event) => event.target === event.currentTarget && onCerrar()}>
      <form className="facturacion-modal" onSubmit={guardar}>
        <header className="facturacion-modal__cabecera">
          <h3>{factura ? 'Editar factura' : 'Nueva factura'}</h3>
          <button className="btn btn-sm" type="button" onClick={onCerrar}>Cerrar</button>
        </header>
        <div className="facturacion-form-grid">
          <label>Tipo
            <select className="input" value={formulario.tipo} onChange={(event) => setFormulario({ ...formulario, tipo: event.target.value })}>
              {TIPOS.map((tipo) => <option key={tipo.valor} value={tipo.valor}>{tipo.etiqueta}</option>)}
            </select>
          </label>
          <label>Número de factura
            <input className="input" required value={formulario.numero} onChange={(event) => setFormulario({ ...formulario, numero: event.target.value })} />
          </label>
          <label>Fecha
            <input className="input" type="date" required value={formulario.fecha} onChange={(event) => setFormulario({ ...formulario, fecha: event.target.value })} />
          </label>
          <label>Contraparte
            <input className="input" required placeholder="Proveedor, cliente o acreedor" value={formulario.contraparte} onChange={(event) => setFormulario({ ...formulario, contraparte: event.target.value })} />
          </label>
          <label>CIF / NIF
            <input className="input" value={formulario.cif} onChange={(event) => setFormulario({ ...formulario, cif: event.target.value })} />
          </label>
          <label>Base imponible
            <input className="input" type="number" min="0" step="0.01" required value={formulario.baseImponible} onChange={(event) => setFormulario({ ...formulario, baseImponible: event.target.value })} />
          </label>
          <label>IVA %
            <input className="input" type="number" min="0" max="100" step="0.01" value={formulario.ivaPct} onChange={(event) => setFormulario({ ...formulario, ivaPct: event.target.value })} />
          </label>
          <label>Estado
            <select className="input" value={formulario.estado} onChange={(event) => setFormulario({ ...formulario, estado: event.target.value })}>
              {ESTADOS.map((estado) => <option key={estado.valor} value={estado.valor}>{estado.etiqueta}</option>)}
            </select>
          </label>
          <label>Fecha de pago
            <input className="input" type="date" value={formulario.fechaPago} onChange={(event) => setFormulario({ ...formulario, fechaPago: event.target.value })} />
          </label>
          <label>Ubicación física
            <input className="input" placeholder="Carpeta, caja o archivador" value={formulario.ubicacion} onChange={(event) => setFormulario({ ...formulario, ubicacion: event.target.value })} />
          </label>
          <label className="facturacion-form-ancho">Notas
            <textarea className="input" rows={3} value={formulario.notas} onChange={(event) => setFormulario({ ...formulario, notas: event.target.value })} />
          </label>
        </div>
        <div className="facturacion-totales">
          <span>Cuota IVA: <strong>{euros(totales.cuotaIva)}</strong></span>
          <span>Total factura: <strong>{euros(totales.total)}</strong></span>
        </div>
        <footer className="facturacion-modal__acciones">
          <button className="btn" type="button" onClick={onCerrar}>Cancelar</button>
          <button className="btn btn-primary" type="submit" disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar factura'}</button>
        </footer>
      </form>
    </div>
  );
}
