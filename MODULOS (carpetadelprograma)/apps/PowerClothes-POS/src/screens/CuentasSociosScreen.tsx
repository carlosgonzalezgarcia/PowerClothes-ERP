import React, { useEffect, useMemo, useRef, useState } from 'react';
import './CuentasSocios.css';
import { formatearImporteEuro } from '@powerclothes/domain';
import { toast } from '../components/ToastNotification';
import { Dialogo } from '../components/Dialogo';
import { BtnIcon } from '../components/common/BtnIcon';
import { MensajeVacio } from '../components/common/MensajeVacio';
import {
  articulos,
  cuentas,
  tiendas,
  type AbonoProyecto,
  type Articulo,
  type ArticuloTalla,
  type LineaAbono,
  type ProyectoCuenta,
  type Tienda,
} from '../api/endpoints';
import { descargarTexto } from '../utils/descargar';

function euros(valor: string | number) {
  return formatearImporteEuro(Number(valor) || 0);
}

function fechaCorta(valor: string | null | undefined) {
  if (!valor) return '-';
  const fecha = new Date(valor);
  return Number.isNaN(fecha.valueOf()) ? '-' : fecha.toLocaleDateString('es-ES');
}

function hoy() {
  return new Date().toISOString().slice(0, 10);
}

const ESTADOS_ABONO: Record<string, string> = {
  borrador: 'Borrador',
  aplicado: 'Aplicado',
  anulado: 'Anulado',
};

function useCerrarConEsc(onCerrar: () => void) {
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
}

export const CuentasSociosScreen: React.FC = () => {
  const [proyectos, setProyectos] = useState<ProyectoCuenta[]>([]);
  const [seleccionado, setSeleccionado] = useState('');
  const [detalle, setDetalle] = useState<ProyectoCuenta | null>(null);
  const [cargando, setCargando] = useState(true);
  const [modalProyecto, setModalProyecto] = useState<{ proyecto?: ProyectoCuenta } | null>(null);
  const [modalAbono, setModalAbono] = useState<{ abono?: AbonoProyecto } | null>(null);
  const [modalPago, setModalPago] = useState(false);
  const [abonoDetalle, setAbonoDetalle] = useState<AbonoProyecto | null>(null);
  const [eliminarAbono, setEliminarAbono] = useState<AbonoProyecto | null>(null);
  const [eliminarProyecto, setEliminarProyecto] = useState<ProyectoCuenta | null>(null);
  const [importando, setImportando] = useState(false);
  const archivoRef = useRef<HTMLInputElement>(null);

  const cargarProyectos = async () => {
    const lista = await cuentas.proyectos();
    setProyectos(lista);
    return lista;
  };

  const recargar = async (id = seleccionado) => {
    try {
      const lista = await cargarProyectos();
      const objetivo = id || lista[0]?.id || '';
      setSeleccionado(objetivo);
      setDetalle(objetivo ? await cuentas.proyecto(objetivo) : null);
    } catch (error) {
      toast.error('No se pudieron cargar las cuentas: ' + (error instanceof Error ? error.message : 'error desconocido'));
    }
  };

  useEffect(() => {
    (async () => {
      setCargando(true);
      try {
        const lista = await cargarProyectos();
        if (lista[0]) setSeleccionado(lista[0].id);
      } catch (error) {
        toast.error('No se pudieron cargar las cuentas: ' + (error instanceof Error ? error.message : 'error desconocido'));
      } finally {
        setCargando(false);
      }
    })();
  }, []);

  useEffect(() => {
    if (!seleccionado) {
      setDetalle(null);
      return;
    }
    let vigente = true;
    (async () => {
      try {
        const datos = await cuentas.proyecto(seleccionado);
        if (vigente) setDetalle(datos);
      } catch (error) {
        if (vigente) toast.error('No se pudo abrir el proyecto: ' + (error instanceof Error ? error.message : 'error desconocido'));
      }
    })();
    return () => { vigente = false; };
  }, [seleccionado]);

  const resumen = useMemo(() => proyectos.reduce(
    (total, proyecto) => ({
      abonado: total.abonado + Number(proyecto.totalAbonado),
      pagado: total.pagado + Number(proyecto.totalPagado),
      ajustes: total.ajustes + Number(proyecto.totalAjustes),
      saldo: total.saldo + Number(proyecto.saldo),
    }),
    { abonado: 0, pagado: 0, ajustes: 0, saldo: 0 },
  ), [proyectos]);

  const aplicar = async (abono: AbonoProyecto) => {
    if (!window.confirm(`¿Aplicar el abono ${abono.referencia}? Se descontarán ${abono.lineas.reduce((total, linea) => total + linea.cantidad, 0)} unidades del stock.`)) return;
    try {
      await cuentas.aplicarAbono(abono.id);
      toast.success('Abono aplicado: stock descontado');
      await recargar();
    } catch (error) {
      toast.error('No se pudo aplicar el abono: ' + (error instanceof Error ? error.message : 'error desconocido'));
    }
  };

  const anular = async (abono: AbonoProyecto) => {
    if (!window.confirm(`¿Anular el abono ${abono.referencia}?${abono.estado === 'aplicado' ? ' Se devolverá el stock.' : ''}`)) return;
    try {
      await cuentas.anularAbono(abono.id);
      toast.success(abono.estado === 'aplicado' ? 'Abono anulado y stock devuelto' : 'Abono anulado');
      await recargar();
    } catch (error) {
      toast.error('No se pudo anular el abono: ' + (error instanceof Error ? error.message : 'error desconocido'));
    }
  };

  const borrarAbono = async () => {
    if (!eliminarAbono) return;
    try {
      const resultado = await cuentas.eliminarAbono(eliminarAbono.id);
      toast.success(resultado.mensaje);
      setEliminarAbono(null);
      await recargar();
    } catch (error) {
      toast.error('No se pudo borrar el abono: ' + (error instanceof Error ? error.message : 'error desconocido'));
    }
  };

  const borrarProyecto = async () => {
    if (!eliminarProyecto) return;
    try {
      const resultado = await cuentas.eliminarProyecto(eliminarProyecto.id);
      toast.success(resultado.mensaje);
      setEliminarProyecto(null);
      setSeleccionado('');
      await recargar('');
    } catch (error) {
      toast.error('No se pudo dar de baja el proyecto: ' + (error instanceof Error ? error.message : 'error desconocido'));
    }
  };

  const borrarPago = async (pagoId: string) => {
    if (!window.confirm('¿Dar de baja este pago o ajuste?')) return;
    try {
      await cuentas.eliminarPago(pagoId);
      toast.success('Pago dado de baja');
      await recargar();
    } catch (error) {
      toast.error('No se pudo borrar el pago: ' + (error instanceof Error ? error.message : 'error desconocido'));
    }
  };

  const exportar = async (proyectoId?: string) => {
    try {
      const archivo = await cuentas.exportarAbonos(proyectoId);
      descargarTexto(archivo.nombre, archivo.contenido);
      toast.success('Abonos exportados');
    } catch (error) {
      toast.error('No se pudo exportar: ' + (error instanceof Error ? error.message : 'error desconocido'));
    }
  };

  const descargarPlantilla = async () => {
    try {
      const archivo = await cuentas.plantillaAbonos();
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
      const resultado = await cuentas.importarAbonos(texto);
      if (resultado.creados > 0) toast.success(`${resultado.creados} abono(s) importados como borrador`);
      if (resultado.errores.length) {
        toast.error(`Importación con ${resultado.errores.length} aviso(s). Revisa la consola.`);
        console.warn('Importación de abonos:', resultado.errores);
      }
      if (!resultado.creados && !resultado.errores.length) toast.info('El archivo no contenía abonos');
      await recargar();
    } catch (error) {
      toast.error('No se pudo importar: ' + (error instanceof Error ? error.message : 'error desconocido'));
    } finally {
      setImportando(false);
    }
  };

  const abonos = detalle?.abonos ?? [];
  const pagos = detalle?.pagos ?? [];

  return (
    <div className="informes-container cuentas-container">
      <header className="informes-header">
        <div>
          <h2>Cuentas de socios y proyectos</h2>
          <p className="cuentas-subtitulo">Reparte mercancía como abono, descuenta stock y acumula las cuentas por proyecto.</p>
        </div>
        <div className="cuentas-acciones">
          <button className="btn btn-sm" type="button" onClick={descargarPlantilla}>Plantilla CSV</button>
          <button className="btn btn-sm" type="button" disabled={importando} onClick={() => archivoRef.current?.click()}>{importando ? 'Importando…' : 'Importar CSV'}</button>
          <button className="btn btn-sm" type="button" onClick={() => exportar()}>Exportar abonos</button>
          <input ref={archivoRef} hidden type="file" accept=".csv,text/csv" onChange={importar} />
          <BtnIcon icon="+" label="Nuevo proyecto" variant="primary" onClick={() => setModalProyecto({})} />
        </div>
      </header>

      <div className="informes-grid">
        <div className="info-card info-primary">
          <div className="info-content"><span className="info-label">Proyectos</span><span className="info-valor">{proyectos.length}</span></div>
        </div>
        <div className="info-card info-info">
          <div className="info-content"><span className="info-label">Abonado</span><span className="info-valor">{euros(resumen.abonado)}</span></div>
        </div>
        <div className="info-card info-success">
          <div className="info-content"><span className="info-label">Pagado</span><span className="info-valor">{euros(resumen.pagado)}</span></div>
        </div>
        <div className={`info-card ${resumen.saldo > 0 ? 'info-warning' : 'info-muted'}`}>
          <div className="info-content"><span className="info-label">Saldo global</span><span className="info-valor">{euros(resumen.saldo)}</span></div>
        </div>
      </div>

      {cargando ? (
        <div className="informes-empty">Cargando cuentas…</div>
      ) : proyectos.length === 0 ? (
        <MensajeVacio title="Todavía no hay proyectos" subtitle="Crea Pinoso, Gonor o el proyecto que uses para repartir mercancía con tu socio." icon="" />
      ) : (
        <div className="cuentas-layout">
          <aside className="cuentas-proyectos">
            <div className="cuentas-proyectos__cabecera">
              <strong>Proyectos</strong>
              <button className="btn btn-sm" type="button" onClick={() => setModalProyecto({})}>Añadir</button>
            </div>
            {proyectos.map((proyecto) => (
              <button
                key={proyecto.id}
                type="button"
                className={`cuentas-proyecto ${seleccionado === proyecto.id ? 'cuentas-proyecto--activo' : ''}`}
                onClick={() => setSeleccionado(proyecto.id)}
              >
                <span className="cuentas-proyecto__nombre">{proyecto.nombre}</span>
                <span className="cuentas-proyecto__socio">{proyecto.socio || 'Sin socio asignado'}</span>
                <span className={`cuentas-proyecto__saldo ${Number(proyecto.saldo) > 0 ? 'cuentas-proyecto__saldo--debe' : ''}`}>{euros(proyecto.saldo)}</span>
              </button>
            ))}
          </aside>

          <section className="cuentas-detalle">
            {!detalle ? (
              <MensajeVacio title="Selecciona un proyecto" subtitle="Elige un proyecto de la izquierda para ver sus abonos y pagos." icon="" />
            ) : (
              <>
                <header className="cuentas-detalle__cabecera">
                  <div>
                    <h3>{detalle.nombre}</h3>
                    <p>{detalle.socio || 'Sin socio asignado'}{detalle.tienda ? ` · ${detalle.tienda.nombre}` : ''}</p>
                    {detalle.notas && <small>{detalle.notas}</small>}
                  </div>
                  <div className="cuentas-acciones">
                    <button className="btn btn-sm" type="button" onClick={() => setModalProyecto({ proyecto: detalle })}>Editar proyecto</button>
                    <button className="btn btn-sm" type="button" onClick={() => exportar(detalle.id)}>Exportar abonos</button>
                    <button className="btn btn-danger btn-sm" type="button" onClick={() => setEliminarProyecto(detalle)}>Baja</button>
                  </div>
                </header>

                <div className="cuentas-resumen">
                  <div><span>Abonado</span><strong>{euros(detalle.totalAbonado)}</strong></div>
                  <div><span>Pagado</span><strong>{euros(detalle.totalPagado)}</strong></div>
                  <div><span>Ajustes</span><strong>{euros(detalle.totalAjustes)}</strong></div>
                  <div className={Number(detalle.saldo) > 0 ? 'cuentas-debe' : 'cuentas-favor'}>
                    <span>{Number(detalle.saldo) > 0 ? 'Pendiente de cobro' : 'Saldo a favor'}</span>
                    <strong>{euros(detalle.saldo)}</strong>
                  </div>
                </div>

                <div className="cuentas-botones">
                  <button className="btn btn-primary" type="button" onClick={() => setModalAbono({})}>+ Nuevo abono</button>
                  <button className="btn" type="button" onClick={() => setModalPago(true)}>Registrar pago / ajuste</button>
                </div>

                <h4 className="cuentas-titulo-tabla">Abonos del proyecto</h4>
                {abonos.length === 0 ? (
                  <MensajeVacio title="Sin abonos" subtitle="Crea un abono para repartir mercancía y descontarla del stock." icon="" />
                ) : (
                  <div className="informes-tabla cuentas-tabla">
                    <table>
                      <thead><tr><th>Fecha</th><th>Referencia</th><th>Líneas</th><th>Total</th><th>Estado</th><th>Acciones</th></tr></thead>
                      <tbody>
                        {abonos.map((abono) => (
                          <tr key={abono.id}>
                            <td>{fechaCorta(abono.fecha)}</td>
                            <td className="mono">{abono.referencia}</td>
                            <td className="num">{abono.lineas.reduce((total, linea) => total + linea.cantidad, 0)}</td>
                            <td className="num">{euros(abono.total)}</td>
                            <td><span className={`cuentas-estado cuentas-estado--${abono.estado}`}>{ESTADOS_ABONO[abono.estado] ?? abono.estado}</span></td>
                            <td className="cuentas-acciones-fila">
                              <button className="btn btn-sm" type="button" onClick={() => setAbonoDetalle(abono)}>Ver</button>
                              {abono.estado === 'borrador' && <button className="btn btn-sm" type="button" onClick={() => setModalAbono({ abono })}>Editar</button>}
                              {abono.estado === 'borrador' && <button className="btn btn-primary btn-sm" type="button" onClick={() => aplicar(abono)}>Aplicar</button>}
                              {abono.estado !== 'anulado' && <button className="btn btn-danger btn-sm" type="button" onClick={() => anular(abono)}>Anular</button>}
                              {abono.estado === 'borrador' && <button className="btn btn-danger btn-sm" type="button" onClick={() => setEliminarAbono(abono)}>Borrar</button>}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                <h4 className="cuentas-titulo-tabla">Pagos y ajustes</h4>
                {pagos.length === 0 ? (
                  <MensajeVacio title="Sin pagos registrados" subtitle="Registra lo que el socio paga o cualquier ajuste de la cuenta." icon="" />
                ) : (
                  <div className="informes-tabla cuentas-tabla">
                    <table>
                      <thead><tr><th>Fecha</th><th>Tipo</th><th>Concepto</th><th>Importe</th><th>Acciones</th></tr></thead>
                      <tbody>
                        {pagos.map((pago) => (
                          <tr key={pago.id}>
                            <td>{fechaCorta(pago.fecha)}</td>
                            <td>{pago.tipo === 'AJUSTE' ? 'Ajuste' : 'Pago'}</td>
                            <td>{pago.concepto}</td>
                            <td className="num">{euros(pago.importe)}</td>
                            <td><button className="btn btn-danger btn-sm" type="button" onClick={() => borrarPago(pago.id)}>Baja</button></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            )}
          </section>
        </div>
      )}

      {modalProyecto && (
        <ProyectoModal
          proyecto={modalProyecto.proyecto}
          onCerrar={() => setModalProyecto(null)}
          onGuardado={async (id) => { setModalProyecto(null); await recargar(id); }}
        />
      )}

      {modalAbono && detalle && (
        <AbonoModal
          proyectoId={detalle.id}
          proyectoNombre={detalle.nombre}
          abono={modalAbono.abono}
          onCerrar={() => setModalAbono(null)}
          onGuardado={async () => { setModalAbono(null); await recargar(); }}
        />
      )}

      {modalPago && detalle && (
        <PagoModal
          proyectoId={detalle.id}
          onCerrar={() => setModalPago(false)}
          onGuardado={async () => { setModalPago(false); await recargar(); }}
        />
      )}

      {abonoDetalle && <AbonoDetalleModal abono={abonoDetalle} onCerrar={() => setAbonoDetalle(null)} />}

      {eliminarAbono && (
        <Dialogo
          titulo="Borrar abono"
          mensaje={`¿Borrar el borrador ${eliminarAbono.referencia}? Esta acción no toca el stock porque aún no se ha aplicado.`}
          textoAceptar="Borrar"
          onAceptar={borrarAbono}
          onCancelar={() => setEliminarAbono(null)}
        />
      )}

      {eliminarProyecto && (
        <Dialogo
          titulo="Dar de baja el proyecto"
          mensaje={`¿Dar de baja el proyecto ${eliminarProyecto.nombre}? Si tiene abonos o pagos se conservará su historial.`}
          textoAceptar="Dar de baja"
          onAceptar={borrarProyecto}
          onCancelar={() => setEliminarProyecto(null)}
        />
      )}
    </div>
  );
};

function ProyectoModal({ proyecto, onCerrar, onGuardado }: { proyecto?: ProyectoCuenta; onCerrar: () => void; onGuardado: (id: string) => void }) {
  const [formulario, setFormulario] = useState({
    nombre: proyecto?.nombre ?? '',
    socio: proyecto?.socio ?? '',
    tiendaId: proyecto?.tiendaId ?? '',
    notas: proyecto?.notas ?? '',
  });
  const [tiendasLista, setTiendasLista] = useState<Tienda[]>([]);
  const [guardando, setGuardando] = useState(false);
  useCerrarConEsc(onCerrar);

  useEffect(() => {
    tiendas.listar().then(setTiendasLista).catch(() => setTiendasLista([]));
  }, []);

  const guardar = async (event: React.FormEvent) => {
    event.preventDefault();
    setGuardando(true);
    try {
      const datos = {
        nombre: formulario.nombre,
        socio: formulario.socio || null,
        tiendaId: formulario.tiendaId || null,
        notas: formulario.notas || null,
      };
      const guardado = proyecto ? await cuentas.actualizarProyecto(proyecto.id, datos) : await cuentas.crearProyecto(datos);
      toast.success(proyecto ? 'Proyecto actualizado' : 'Proyecto creado');
      onGuardado(guardado.id);
    } catch (error) {
      toast.error('No se pudo guardar el proyecto: ' + (error instanceof Error ? error.message : 'error desconocido'));
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div className="cuentas-modal-fondo" role="presentation" data-esc-handler onMouseDown={(event) => event.target === event.currentTarget && onCerrar()}>
      <form className="cuentas-modal cuentas-modal--estrecho" onSubmit={guardar}>
        <header className="cuentas-modal__cabecera"><h3>{proyecto ? 'Editar proyecto' : 'Nuevo proyecto'}</h3><button className="btn btn-sm" type="button" onClick={onCerrar}>Cerrar</button></header>
        <div className="cuentas-form-grid">
          <label>Nombre<input className="input" required value={formulario.nombre} onChange={(event) => setFormulario({ ...formulario, nombre: event.target.value })} /></label>
          <label>Socio<input className="input" value={formulario.socio} onChange={(event) => setFormulario({ ...formulario, socio: event.target.value })} /></label>
          <label>Tienda
            <select className="input" value={formulario.tiendaId} onChange={(event) => setFormulario({ ...formulario, tiendaId: event.target.value })}>
              <option value="">Sin tienda asignada</option>
              {tiendasLista.map((tienda) => <option key={tienda.id} value={tienda.id}>{tienda.codigo} · {tienda.nombre}</option>)}
            </select>
          </label>
          <label className="cuentas-form-ancho">Notas<textarea className="input" rows={3} value={formulario.notas} onChange={(event) => setFormulario({ ...formulario, notas: event.target.value })} /></label>
        </div>
        <footer className="cuentas-modal__acciones"><button className="btn" type="button" onClick={onCerrar}>Cancelar</button><button className="btn btn-primary" type="submit" disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar proyecto'}</button></footer>
      </form>
    </div>
  );
}

function PagoModal({ proyectoId, onCerrar, onGuardado }: { proyectoId: string; onCerrar: () => void; onGuardado: () => void }) {
  const [formulario, setFormulario] = useState({ tipo: 'PAGO', importe: '', concepto: '', fecha: hoy(), notas: '' });
  const [guardando, setGuardando] = useState(false);
  useCerrarConEsc(onCerrar);

  const guardar = async (event: React.FormEvent) => {
    event.preventDefault();
    setGuardando(true);
    try {
      await cuentas.crearPago(proyectoId, {
        tipo: formulario.tipo,
        importe: Number(formulario.importe),
        concepto: formulario.concepto || undefined,
        fecha: formulario.fecha,
        notas: formulario.notas || null,
      });
      toast.success(formulario.tipo === 'PAGO' ? 'Pago registrado' : 'Ajuste registrado');
      onGuardado();
    } catch (error) {
      toast.error('No se pudo registrar: ' + (error instanceof Error ? error.message : 'error desconocido'));
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div className="cuentas-modal-fondo" role="presentation" data-esc-handler onMouseDown={(event) => event.target === event.currentTarget && onCerrar()}>
      <form className="cuentas-modal cuentas-modal--estrecho" onSubmit={guardar}>
        <header className="cuentas-modal__cabecera"><h3>Registrar pago o ajuste</h3><button className="btn btn-sm" type="button" onClick={onCerrar}>Cerrar</button></header>
        <div className="cuentas-form-grid">
          <label>Tipo
            <select className="input" value={formulario.tipo} onChange={(event) => setFormulario({ ...formulario, tipo: event.target.value })}>
              <option value="PAGO">Pago (reduce la deuda)</option>
              <option value="AJUSTE">Ajuste (puede ser negativo)</option>
            </select>
          </label>
          <label>Importe<input className="input" type="number" step="0.01" required value={formulario.importe} onChange={(event) => setFormulario({ ...formulario, importe: event.target.value })} /></label>
          <label>Fecha<input className="input" type="date" value={formulario.fecha} onChange={(event) => setFormulario({ ...formulario, fecha: event.target.value })} /></label>
          <label>Concepto<input className="input" placeholder="Ej.: transferencia, efectivo, corrección" value={formulario.concepto} onChange={(event) => setFormulario({ ...formulario, concepto: event.target.value })} /></label>
          <label className="cuentas-form-ancho">Notas<textarea className="input" rows={2} value={formulario.notas} onChange={(event) => setFormulario({ ...formulario, notas: event.target.value })} /></label>
        </div>
        <footer className="cuentas-modal__acciones"><button className="btn" type="button" onClick={onCerrar}>Cancelar</button><button className="btn btn-primary" type="submit" disabled={guardando}>{guardando ? 'Guardando…' : 'Registrar'}</button></footer>
      </form>
    </div>
  );
}

type LineaEdicion = {
  key: string;
  articuloId: string;
  codigo: string;
  nombre: string;
  tallas: ArticuloTalla[];
  articuloTallaId: string;
  cantidad: number;
  precioCoste: number;
  stock: number;
};

function lineasDesdeAbono(abono?: AbonoProyecto): LineaEdicion[] {
  return (abono?.lineas ?? []).map((linea) => ({
    key: linea.id,
    articuloId: linea.articuloId,
    codigo: linea.articulo?.codigo ?? '',
    nombre: linea.articulo?.nombreModelo ?? '',
    tallas: [],
    articuloTallaId: linea.articuloTallaId ?? '',
    cantidad: linea.cantidad,
    precioCoste: Number(linea.precioCoste),
    stock: 0,
  }));
}

function AbonoModal({
  proyectoId,
  proyectoNombre,
  abono,
  onCerrar,
  onGuardado,
}: {
  proyectoId: string;
  proyectoNombre: string;
  abono?: AbonoProyecto;
  onCerrar: () => void;
  onGuardado: () => void;
}) {
  const [referencia, setReferencia] = useState(abono?.referencia ?? `AB-${new Date().toISOString().slice(0, 10)}`);
  const [fecha, setFecha] = useState(abono?.fecha?.slice(0, 10) ?? hoy());
  const [notas, setNotas] = useState(abono?.notas ?? '');
  const [lineas, setLineas] = useState<LineaEdicion[]>(() => lineasDesdeAbono(abono));
  const [busqueda, setBusqueda] = useState('');
  const [resultados, setResultados] = useState<Articulo[]>([]);
  const [buscando, setBuscando] = useState(false);
  const [guardando, setGuardando] = useState(false);
  useCerrarConEsc(onCerrar);

  useEffect(() => {
    if (!abono?.lineas.length) return;
    let vigente = true;
    (async () => {
      const cargadas = await Promise.all(abono.lineas.map(async (linea) => {
        try {
          const articulo = await articulos.porId(linea.articuloId);
          return {
            ...linea,
            articulo,
            tallas: (articulo.tallas ?? []).filter((talla) => talla.activo),
            stock: articulo.stockActual,
          };
        } catch {
          return null;
        }
      }));
      if (!vigente) return;
      setLineas((actuales) => actuales.map((linea) => {
        const datos = cargadas.find((item) => item?.articulo.id === linea.articuloId);
        return datos ? {
          ...linea,
          codigo: datos.articulo.codigo,
          nombre: datos.articulo.nombreModelo,
          tallas: datos.tallas,
          stock: datos.articulo.stockActual,
        } : linea;
      }));
    })();
    return () => { vigente = false; };
  }, [abono]);

  const total = useMemo(() => lineas.reduce((suma, linea) => suma + linea.cantidad * linea.precioCoste, 0), [lineas]);

  const buscar = async () => {
    if (!busqueda.trim()) return;
    setBuscando(true);
    try {
      setResultados(await articulos.filtrar({ q: busqueda.trim() }));
    } catch {
      setResultados([]);
    } finally {
      setBuscando(false);
    }
  };

  const agregar = (articulo: Articulo) => {
    const tallas = (articulo.tallas ?? []).filter((talla) => talla.activo);
    const talla = tallas[0];
    setLineas((actuales) => {
      const existente = actuales.find((linea) => linea.articuloId === articulo.id && linea.articuloTallaId === (talla?.id ?? ''));
      if (existente) {
        return actuales.map((linea) => linea.key === existente.key ? { ...linea, cantidad: linea.cantidad + 1 } : linea);
      }
      return [...actuales, {
        key: `${articulo.id}-${talla?.id ?? 'sin-talla'}-${Date.now()}`,
        articuloId: articulo.id,
        codigo: articulo.codigo,
        nombre: articulo.nombreModelo,
        tallas,
        articuloTallaId: talla?.id ?? '',
        cantidad: 1,
        precioCoste: Number(articulo.precioCoste) || 0,
        stock: articulo.stockActual,
      }];
    });
    setBusqueda('');
    setResultados([]);
  };

  const cambiarLinea = (key: string, cambios: Partial<LineaEdicion>) => {
    setLineas((actuales) => actuales.map((linea) => linea.key === key ? { ...linea, ...cambios } : linea));
  };

  const guardar = async (aplicar: boolean) => {
    if (!referencia.trim()) { toast.error('Indica la referencia del abono'); return; }
    if (lineas.length === 0) { toast.error('Añade al menos un artículo'); return; }
    if (lineas.some((linea) => linea.cantidad <= 0 || !Number.isInteger(linea.cantidad))) { toast.error('Las cantidades deben ser enteros mayores que cero'); return; }
    setGuardando(true);
    try {
      const datos = {
        proyectoId,
        referencia,
        fecha,
        notas: notas || null,
        lineas: lineas.map((linea) => ({
          articuloId: linea.articuloId,
          articuloTallaId: linea.articuloTallaId || null,
          cantidad: linea.cantidad,
          precioCoste: linea.precioCoste,
        })),
      };
      let guardado: AbonoProyecto;
      if (abono) guardado = await cuentas.actualizarAbono(abono.id, datos);
      else guardado = await cuentas.crearAbono(datos);
      if (aplicar) {
        try {
          await cuentas.aplicarAbono(guardado.id);
          toast.success('Abono aplicado y stock descontado');
        } catch (error) {
          toast.error('El abono quedó guardado como borrador, pero no se pudo descontar stock: ' + (error instanceof Error ? error.message : 'error desconocido'));
        }
      } else {
        toast.success('Abono guardado como borrador');
      }
      onGuardado();
    } catch (error) {
      toast.error('No se pudo guardar el abono: ' + (error instanceof Error ? error.message : 'error desconocido'));
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div className="cuentas-modal-fondo" role="presentation" data-esc-handler onMouseDown={(event) => event.target === event.currentTarget && onCerrar()}>
      <div className="cuentas-modal cuentas-modal--ancho">
        <header className="cuentas-modal__cabecera">
          <div><h3>{abono ? 'Editar abono' : 'Nuevo abono'}</h3><small>Proyecto: {proyectoNombre}</small></div>
          <button className="btn btn-sm" type="button" onClick={onCerrar}>Cerrar</button>
        </header>

        <div className="cuentas-form-grid cuentas-form-grid--abono">
          <label>Referencia<input className="input" required value={referencia} onChange={(event) => setReferencia(event.target.value)} /></label>
          <label>Fecha<input className="input" type="date" value={fecha} onChange={(event) => setFecha(event.target.value)} /></label>
          <label className="cuentas-form-ancho">Notas<textarea className="input" rows={2} value={notas} onChange={(event) => setNotas(event.target.value)} /></label>
        </div>

        <div className="cuentas-buscador">
          <input className="input" placeholder="Buscar artículo por código, nombre, marca…" value={busqueda} onChange={(event) => setBusqueda(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); void buscar(); } }} />
          <button className="btn" type="button" disabled={buscando} onClick={() => void buscar()}>{buscando ? 'Buscando…' : 'Buscar'}</button>
          {resultados.length > 0 && (
            <div className="cuentas-resultados">
              {resultados.slice(0, 10).map((articulo) => (
                <button key={articulo.id} type="button" className="cuentas-resultado" onClick={() => agregar(articulo)}>
                  <span className="mono">{articulo.codigo}</span>
                  <span>{articulo.nombreModelo}</span>
                  <span className="cuentas-resultado__stock">Stock: {articulo.stockActual}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {lineas.length === 0 ? (
          <div className="cuentas-lineas-vacio">Busca y añade artículos al abono. Las tallas se eligen por línea.</div>
        ) : (
          <div className="cuentas-lineas">
            <table>
              <thead><tr><th>Artículo</th><th>Talla</th><th>Stock</th><th>Cantidad</th><th>Coste</th><th>Subtotal</th><th /></tr></thead>
              <tbody>
                {lineas.map((linea) => {
                  const talla = linea.tallas.find((item) => item.id === linea.articuloTallaId);
                  const stock = talla?.stockActual ?? linea.stock;
                  return (
                    <tr key={linea.key}>
                      <td><strong className="mono">{linea.codigo}</strong><div className="cuentas-secundario">{linea.nombre}</div></td>
                      <td>
                        {linea.tallas.length > 0 ? (
                          <select className="input" value={linea.articuloTallaId} onChange={(event) => cambiarLinea(linea.key, { articuloTallaId: event.target.value })}>
                            {linea.tallas.map((item) => <option key={item.id} value={item.id}>{item.tallaValor?.valor ?? item.codigo}</option>)}
                          </select>
                        ) : <span className="cuentas-secundario">Sin talla</span>}
                      </td>
                      <td className="num">{stock}</td>
                      <td><input className="input cuentas-input-numero" type="number" min="1" step="1" value={linea.cantidad} onChange={(event) => cambiarLinea(linea.key, { cantidad: Number(event.target.value) })} /></td>
                      <td><input className="input cuentas-input-numero" type="number" min="0" step="0.01" value={linea.precioCoste} onChange={(event) => cambiarLinea(linea.key, { precioCoste: Number(event.target.value) })} /></td>
                      <td className="num">{euros(linea.cantidad * linea.precioCoste)}</td>
                      <td><button className="btn btn-danger btn-sm" type="button" onClick={() => setLineas((actuales) => actuales.filter((item) => item.key !== linea.key))}>Quitar</button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <div className="cuentas-totales"><span>Total del abono</span><strong>{euros(total)}</strong></div>
        <footer className="cuentas-modal__acciones">
          <button className="btn" type="button" onClick={onCerrar}>Cancelar</button>
          <button className="btn" type="button" disabled={guardando} onClick={() => void guardar(false)}>Guardar borrador</button>
          <button className="btn btn-primary" type="button" disabled={guardando} onClick={() => void guardar(true)}>{guardando ? 'Guardando…' : 'Guardar y descontar stock'}</button>
        </footer>
      </div>
    </div>
  );
}

function AbonoDetalleModal({ abono, onCerrar }: { abono: AbonoProyecto; onCerrar: () => void }) {
  useCerrarConEsc(onCerrar);
  return (
    <div className="cuentas-modal-fondo" role="presentation" data-esc-handler onMouseDown={(event) => event.target === event.currentTarget && onCerrar()}>
      <div className="cuentas-modal">
        <header className="cuentas-modal__cabecera"><div><h3>Abono {abono.referencia}</h3><small>{fechaCorta(abono.fecha)} · {ESTADOS_ABONO[abono.estado] ?? abono.estado}</small></div><button className="btn btn-sm" type="button" onClick={onCerrar}>Cerrar</button></header>
        <div className="cuentas-lineas">
          <table>
            <thead><tr><th>Artículo</th><th>Talla</th><th>Cantidad</th><th>Coste</th><th>Subtotal</th></tr></thead>
            <tbody>
              {abono.lineas.map((linea: LineaAbono) => (
                <tr key={linea.id}>
                  <td><strong className="mono">{linea.articulo?.codigo}</strong><div className="cuentas-secundario">{linea.articulo?.nombreModelo}</div></td>
                  <td>{linea.articuloTalla?.tallaValor.valor ?? '-'}</td>
                  <td className="num">{linea.cantidad}</td>
                  <td className="num">{euros(linea.precioCoste)}</td>
                  <td className="num">{euros(linea.cantidad * Number(linea.precioCoste))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {abono.notas && <p className="cuentas-notas">{abono.notas}</p>}
        <div className="cuentas-totales"><span>Total</span><strong>{euros(abono.total)}</strong></div>
      </div>
    </div>
  );
}
