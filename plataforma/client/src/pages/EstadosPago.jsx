import { useEffect, useState } from 'react';
import { api, descargar, fmtCLP, fmtKg } from '../api.js';
import { useAuth } from '../auth.jsx';
import { DateField, Chip, Empty, Field, Modal, PageHead, agruparPorGuia, useToast } from '../ui.jsx';
import DocumentoEP from '../DocumentoEP.jsx';
import BotonDocs from '../BotonDocs.jsx';

// Precios unitarios, dólar y montos en dólares: siempre con dos decimales.
const dec2 = (v) => Number(v).toLocaleString('es-CL', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const CHIP = {
  generado: ['neutral', 'Generado'], en_revision: ['warn', 'En revisión'], con_ajustes: ['bad', 'Con ajustes'],
  firmado: ['info', 'Firmado'], facturado: ['info', 'Facturado'], pagado: ['warn', 'Pagado'], conciliado: ['ok', 'Conciliado'],
};
const CICLO = ['generado', 'en_revision', 'firmado', 'facturado', 'pagado', 'conciliado'];
const CICLO_LBL = { generado: 'Generado', en_revision: 'Revisión', firmado: 'Firmado', facturado: 'Facturado', pagado: 'Pagado', conciliado: 'Conciliado' };

function Pasos({ estado }) {
  // Conciliado es el cierre: no queda nada en curso, así que todos los pasos van
  // con su ✓. Marcado como paso actual parecía que faltaba una aprobación.
  const idx = estado === 'conciliado' ? CICLO.length : estado === 'con_ajustes' ? 1 : CICLO.indexOf(estado);
  return (
    <div className="steps">
      {CICLO.map((s, i) => (
        <span key={s} style={{ display: 'contents' }}>
          {i > 0 && <span className="step-sep" />}
          <span className={`step ${i < idx ? 'done' : i === idx ? 'now' : ''}`}>
            <i>{i < idx ? '✓' : i + 1}</i>{CICLO_LBL[s]}
          </span>
        </span>
      ))}
    </div>
  );
}

const HINT_NUMERO = 'Correlativo del contrato. La plataforma propone el siguiente de la serie; si ya hay EDP emitidos fuera de ella, indique el que corresponde y los siguientes continúan solos desde ahí.';

export default function EstadosPago() {
  const [eps, setEps] = useState(null);
  const [contrato, setContrato] = useState(null);
  const [fn, setFn] = useState({});   // funciones que la base ya respalda
  const [sel, setSel] = useState(null);
  const [modal, setModal] = useState(null);   // generar | descuento | encabezado | ajustar | factura | pago | conciliar | documento
  const [f, setF] = useState({});
  const [verGuias, setVerGuias] = useState(false);
  // Guías madre abiertas en el detalle (varios componentes obsoletos en una guía de MEL).
  const [abiertas, setAbiertas] = useState(() => new Set());
  const alternarGuia = (k) => setAbiertas((a) => { const n = new Set(a); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const { user } = useAuth();
  const toast = useToast();

  const load = async (keepId) => {
    try {
      const { eps: rows, contrato: cfg, funciones } = await api('/eps');
      setEps(rows);
      setContrato(cfg);
      setFn(funciones ?? {});
      if (keepId) setSel(rows.find((e) => e.id === keepId) ?? rows[0] ?? null);
      else setSel((s) => rows.find((e) => e.id === s?.id) ?? rows[0] ?? null);
    } catch (e) { toast(e.message, true); }
  };
  useEffect(() => { load(); }, []);
  if (!eps) return <div className="loading">Cargando estados de pago…</div>;

  const esIto = ['ito', 'coordinador'].includes(user.role);
  const esCoord = user.role === 'coordinador';
  const esVendor = ['vendor', 'coordinador'].includes(user.role);
  const editable = sel && ['generado', 'con_ajustes'].includes(sel.estado);
  // Siguiente N° de la serie. Se puede corregir: si el contrato ya llevaba EDP
  // emitidos fuera de la plataforma, se fija el que corresponde y los
  // siguientes continúan desde ahí.
  const proximoNumero = eps.reduce((max, e) => Math.max(max, Number(e.numero ?? 0)), 0) + 1;

  const accion = (path, body, ok, metodo = 'POST') => async () => {
    try {
      const r = await api(path, { method: metodo, body });
      toast(ok);
      setModal(null); setF({});
      load(r.id);
    } catch (e) { toast(e.message, true); }
  };

  // El descuento viaja como formulario porque puede llevar su respaldo adjunto.
  async function registrarDescuento() {
    if (!(f.glosa || '').trim()) return toast('Indique la glosa del descuento', true);
    const kilos = Math.abs(Number(f.kg) || 0);
    if (!(Number(f.monto) > 0) && !kilos) return toast(fn.ep_ajuste_kg ? 'Indique un monto o unos kilos' : 'Indique un monto válido', true);
    if (Number(f.monto) < 0) return toast('El monto no puede ser negativo', true);
    try {
      const fd = new FormData();
      fd.append('glosa', f.glosa.trim());
      fd.append('monto', Number(f.monto) || 0);
      // Positivo resta kilos de lo valorizado; negativo los suma.
      if (kilos) fd.append('kg', f.kgSuma ? -kilos : kilos);
      for (const a of f.respaldo ?? []) fd.append('respaldo', a);
      const r = await api(`/eps/${sel.id}/descuentos`, { method: 'POST', body: fd });
      toast(`${kilos ? 'Ajuste' : 'Descuento'} registrado${f.respaldo?.length ? ' con respaldo' : ''}`);
      setModal(null); setF({}); load(r.id);
    } catch (e) { toast(e.message, true); }
  }

  const ajustarAcumulado = (limpiar) => async () => {
    try {
      const r = await api(`/eps/${sel.id}/acumulado`, { method: 'PATCH', body: {
        acumulado_manual: limpiar ? null : Number(f.acumulado_manual),
        acumulado_nota: limpiar ? '' : (f.acumulado_nota || '') } });
      toast(limpiar ? 'Se volvió al acumulado calculado' : 'Acumulado ajustado');
      setModal(null); setF({}); load(r.id);
    } catch (e) { toast(e.message, true); }
  };

  async function verRespaldos(d) {
    try {
      const r = await api(`/eps/${sel.id}/descuentos/${d.id}/respaldos`);
      if (!r.archivos?.length) return toast('Este descuento no tiene respaldo adjunto', true);
      for (const a of r.archivos) window.open(a.url, '_blank', 'noreferrer');
    } catch (e) { toast(e.message, true); }
  }

  // Base completa del EP: una fila por guía con todo lo que respalda su monto.
  async function bajarExcel() {
    try {
      await descargar(`/eps/${sel.id}/excel`, `EP-${sel.numero ?? sel.id}-${sel.periodo}-detalle.xlsx`);
    } catch (e) { toast(e.message, true); }
  }

  const mesAnterior = () => {
    const d = new Date();
    d.setMonth(d.getMonth() - 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  };

  return (
    <div>
      <PageHead title="Estados de pago"
        sub="Ciclo completo del EP del período: generación desde los despachos valorizados, revisión y firma del Coordinador, factura del vendor, pago en menos de 15 días y conciliación.">
        {esIto && <button className="btn primary" onClick={() => { setF({ periodo: mesAnterior(), numero: proximoNumero }); setModal('generar'); }}>+ Generar EP del período</button>}
      </PageHead>

      <div className="grid" style={{ gridTemplateColumns: '340px 1fr', alignItems: 'start' }}>
        <div className="card">
          <div className="card-h"><h3>Períodos</h3><small>{eps.length} EP</small></div>
          {eps.length === 0 && <Empty title="Sin estados de pago">El ITO genera el primer EP al cierre del período con despachos recepcionados.</Empty>}
          {eps.map((ep) => (
            <div key={ep.id} className="pend" style={{ cursor: 'pointer', background: sel?.id === ep.id ? 'var(--copper-tint)' : undefined }}
              onClick={() => { setSel(ep); setVerGuias(false); }}>
              <span className="mono">EP N° {ep.numero ?? '—'}</span>
              <Chip tone={CHIP[ep.estado][0]}>{CHIP[ep.estado][1]}</Chip>
              <span className="go" style={{ fontVariantNumeric: 'tabular-nums' }}>{fmtCLP(ep.total)}</span>
            </div>
          ))}
        </div>

        {sel ? (
          <div className="card">
            <div className="card-h">
              <div>
                <h3>EP N° {sel.numero ?? '—'} {sel.revision > 0 && <span style={{ color: 'var(--warn-tx)' }}>· Rev. {sel.revision}</span>}</h3>
                <small className="mono" style={{ color: 'var(--muted)' }}>
                  {sel.desde && sel.hasta ? `${sel.desde} al ${sel.hasta}` : sel.periodo}
                </small>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button className="btn sm" onClick={() => setModal('documento')}>Ver documento EP</button>
                <button className="btn sm" onClick={bajarExcel}
                  title="Excel con una fila por guía: N° de guía, categoría, pesajes, precio, dólar, monto y descuentos">Descargar detalle (Excel)</button>
                <BotonDocs hito="estado_pago" refId={sel.id} />
                {esIto && editable && (
                  <>
                    <button className="btn sm" onClick={() => { setF({ numero: sel.numero ?? '', presentado_el: sel.presentado_el ?? '', no_afecto_iva: sel.no_afecto_iva, anticipo: sel.anticipo }); setModal('encabezado'); }}>Encabezado</button>
                    {/* El botón de descuentos vive junto a la sección que afecta, no aquí. */}
                    <button className="btn sm primary" onClick={accion(`/eps/${sel.id}/enviar`, {}, 'EP enviado a revisión del Coordinador')}>Enviar a revisión</button>
                  </>
                )}
                {esCoord && sel.estado === 'en_revision' && (
                  <>
                    <button className="btn sm" onClick={() => { setF({}); setModal('ajustar'); }}>Devolver con ajustes</button>
                    <button className="btn sm primary" onClick={accion(`/eps/${sel.id}/firmar`, {}, 'EP firmado y enviado a la empresa vendor')}>Firmar y enviar</button>
                  </>
                )}
                {esVendor && sel.estado === 'firmado' && (
                  <button className="btn sm primary" onClick={() => { setF({ fecha: new Date().toISOString().slice(0, 10) }); setModal('factura'); }}>Registrar factura</button>
                )}
                {/* El monto del pago parte vacío: un pago parcial no debe
                    poder registrarse como completo por venir precargado. */}
                {esVendor && sel.estado === 'facturado' && (
                  <button className="btn sm primary" onClick={() => { setF({ monto: '', fecha: new Date().toISOString().slice(0, 10) }); setModal('pago'); }}>Registrar pago</button>
                )}
                {esCoord && sel.estado === 'pagado' && (
                  <button className="btn sm primary" onClick={() => { setF({}); setModal('conciliar'); }}>Revisar y conciliar</button>
                )}
              </div>
            </div>
            <div className="card-b">
              <Pasos estado={sel.estado} />
              {sel.estado === 'facturado' && sel.factura_fecha && (() => {
                const dias = Math.floor((Date.now() - new Date(sel.factura_fecha + 'T12:00:00')) / 86400000);
                const restan = 15 - dias;
                return (
                  <div style={{ marginTop: 10 }}>
                    <Chip tone={restan < 0 ? 'bad' : restan <= 3 ? 'warn' : 'info'}>
                      {restan < 0 ? `Plazo de pago vencido hace ${-restan} día(s)` : `Pago contractual: quedan ${restan} de 15 días`}
                    </Chip>
                  </div>
                );
              })()}
              {sel.estado === 'con_ajustes' && (
                <div className="audit-note" style={{ borderColor: 'var(--bad-tx)', color: 'var(--bad-tx)' }}>
                  Devuelto con ajustes: {sel.observacion}
                </div>
              )}

              {/* Guías del período recepcionadas después de generar el EP: si no
                  se incorporan quedan sin cobrar, porque el EP siguiente parte
                  desde el día después del corte. */}
              {sel.pendientes?.n > 0 && (
                <div className="aviso" style={{ marginTop: 14, marginBottom: 0 }}>
                  <b>{sel.pendientes.n} guía(s) recepcionada(s) de este período no están en el EP</b>
                  <p>
                    Se registraron o recepcionaron después de generarlo: {sel.pendientes.guias.map((g) => g.guia).join(', ')}.
                    Suman {fmtKg(sel.pendientes.kg)} kg y {fmtCLP(sel.pendientes.valor)}.
                    {esIto ? ' Incorpórelas antes de enviar el EP a revisión.' : ''}
                  </p>
                  {esIto && (
                    <button className="btn sm primary" style={{ marginTop: 8 }} onClick={() => setModal('incorporar')}>
                      Incorporar al EP</button>
                  )}
                </div>
              )}

              <div className="tbl-wrap" style={{ marginTop: 14 }}><table>
                <thead><tr><th>Categoría</th><th>Participación</th><th className="num">Guías</th><th className="num">Kg</th><th className="num">Valor</th></tr></thead>
                <tbody>
                  {sel.lineas.map((l) => {
                    const pct = sel.bruto ? Math.round((l.valor / sel.bruto) * 100) : 0;
                    return (
                      <tr key={l.categoria}>
                        <td>{l.categoria}</td>
                        <td><span className="prop"><span className="bar-track"><span className="bar-fill" style={{ width: `${pct}%`, display: 'block' }} /></span><span className="pct">{pct}%</span></span></td>
                        <td className="num" title={l.componentes > l.guias ? `${l.componentes} componentes obsoletos agrupados por su guía de MEL` : undefined}>
                          {l.guias}
                          {l.componentes > l.guias && <><br /><small style={{ color: 'var(--muted)', whiteSpace: 'nowrap' }}>con {l.componentes} componentes</small></>}
                        </td>
                        <td className="num">{fmtKg(l.kg)}</td>
                        <td className="num">{fmtCLP(l.valor)}</td>
                      </tr>
                    );
                  })}
                  <tr className="tot">
                    <td>Neto del período</td><td />
                    <td className="num">{sel.n_guias}</td>
                    <td className="num">{fmtKg(sel.kg_total)}</td>
                    <td className="num">{fmtCLP(sel.bruto)}</td>
                  </tr>
                </tbody>
              </table></div>

              {/* Cuadre de kilos del período: de lo que declaró MEL a lo que se
                  valoriza, con las guías que explican la diferencia. */}
              {sel.kg_mel != null && sel.n_guias > 0 && (() => {
                const dif = sel.kg_total - sel.kg_mel;
                const lista = sel.guias_distinto_peso ?? [];
                const REGLA = { mel: 'sin madera', lampa: 'rige La Negra', acuerdo: 'acordado', pendiente: 'por acordar' };
                return (
                  <div className="audit-note" style={{ marginTop: 12 }}>
                    <b>Cuadre de kilos.</b> MEL declaró <b>{fmtKg(sel.kg_mel)}</b> kg · La Negra pesó <b>{fmtKg(sel.kg_lanegra)}</b> kg
                    {sel.kg_descontados > 0 && <>, de los que descontó <b>{fmtKg(sel.kg_descontados)}</b> kg que no son material (madera u otros)</>}
                    {' '}· se valorizan <b>{fmtKg(sel.kg_total)}</b> kg.{' '}
                    {sel.kg_ajuste ? <>Con los ajustes de cierre ({sel.kg_ajuste > 0 ? '−' : '+'}{fmtKg(Math.abs(sel.kg_ajuste))} kg) el período cierra en <b>{fmtKg(sel.kg_total - sel.kg_ajuste)}</b> kg.{' '}</> : null}
                    {dif === 0
                      ? 'Los kilos valorizados son los mismos que declaró MEL.'
                      : <>Diferencia contra MEL: <b>{dif > 0 ? '+' : ''}{fmtKg(dif)}</b> kg, por {lista.length} guía(s): {lista.map((g) =>
                        `${g.guia} ${fmtKg(g.kg_mel)} → ${fmtKg(g.kg)} (${REGLA[g.regla_peso] ?? 'peso corregido'})`).join(' · ')}.</>}
                  </div>
                );
              })()}

              {/* Los descuentos solo se pueden tocar mientras el EP está en
                  Generado o Con ajustes. Antes el botón simplemente desaparecía
                  y no quedaba forma de saber dónde se ingresaban: la sección
                  está siempre a la vista y dice en qué estado se editan. */}
              {(esIto || (sel.descuentos_lineas ?? []).length > 0) && (
                <>
                  <div className="ev-tit" style={{ marginTop: 14 }}>
                    <span>{fn.ep_ajuste_kg ? 'Descuentos y ajustes de cierre' : 'Descuentos del período'}</span>
                    {esIto && editable && (
                      <button className="btn sm" onClick={() => { setF({}); setModal('descuento'); }}>
                        {fn.ep_ajuste_kg ? '+ Agregar descuento o ajuste' : '+ Agregar descuento'}</button>
                    )}
                  </div>
                  {esIto && !editable && (
                    <div className="audit-note" style={{ marginTop: 0 }}>
                      Los descuentos se agregan con el botón <b>+ Agregar descuento</b> que aparece en esta
                      misma sección, y solo mientras el EP está en <b>Generado</b> o <b>Con ajustes</b>.
                      Este ya está <b>{CHIP[sel.estado][1].toLowerCase()}</b>: un EP firmado, facturado o
                      pagado no admite descuentos retroactivos.
                    </div>
                  )}
                  {(sel.descuentos_lineas ?? []).length === 0 ? (
                    <div style={{ color: 'var(--muted)', fontSize: 13 }}>
                      Sin descuentos en este período: se paga el neto completo.
                    </div>
                  ) : sel.descuentos_lineas.map((d) => (
                    <div className="pend" key={d.id}>
                      <Chip tone={Number(d.kg) ? 'warn' : 'bad'}>{Number(d.kg) ? 'Ajuste' : 'Descuento'}</Chip>
                      <span>{d.glosa} <small style={{ color: 'var(--muted)' }}>· {d.creado_por}</small></span>
                      <span className="go" style={{ fontVariantNumeric: 'tabular-nums' }}>
                        {Number(d.kg) ? `${Number(d.kg) > 0 ? '−' : '+'}${fmtKg(Math.abs(Number(d.kg)))} kg` : ''}
                        {Number(d.kg) && Number(d.monto) > 0 ? ' · ' : ''}
                        {Number(d.monto) > 0 ? `-${fmtCLP(d.monto)}` : ''}
                      </span>
                      {d.respaldos > 0
                        ? <button className="btn sm" onClick={() => verRespaldos(d)}>Respaldo ({d.respaldos})</button>
                        : <small style={{ color: 'var(--warn-tx)' }}>Sin respaldo</small>}
                      {esIto && editable && (
                        <button className="btn sm danger" onClick={async () => {
                          try {
                            await api(`/eps/${sel.id}/descuentos/${d.id}`, { method: 'DELETE' });
                            toast('Descuento eliminado');
                            load(sel.id);
                          } catch (e) { toast(e.message, true); }
                        }}>Quitar</button>
                      )}
                    </div>
                  ))}
                </>
              )}

              <div className="ep-tot">
                {/* En el mismo orden de la factura de compra, para cotejarla línea a línea. */}
                <span title="El valor de la chatarra del período, antes de IVA y de los descuentos del EP. Es el neto de la factura de compra.">Neto <b>{fmtCLP(sel.bruto)}</b></span>
                <span title="Se calcula sobre el neto, como en la factura de compra.">IVA {Number(sel.iva_pct)}% <b>{fmtCLP(sel.iva)}</b></span>
                <span>Total factura <b>{fmtCLP(sel.total_con_iva)}</b></span>
                <span title="La venta se documenta con factura de compra: el comprador retiene el IVA y lo entera él.">IVA retenido <b>-{fmtCLP(sel.iva)}</b></span>
                <span>Descuentos <b style={{ color: sel.descuentos ? 'var(--bad-tx)' : undefined }}>-{fmtCLP(sel.descuentos)}</b></span>
                <span className="gr" title="Neto menos descuentos: el IVA lo retiene el comprador y no se transfiere a MEL.">A pagar por transferencia <b>{fmtCLP(sel.a_pagar ?? sel.total)}</b></span>
              </div>

              <button className="btn sm" style={{ marginTop: 14 }} onClick={() => setVerGuias(!verGuias)}>
                {verGuias ? 'Ocultar' : 'Ver'} detalle de las {sel.n_guias} guías
              </button>
              {verGuias && sel.n_componentes > 0 && (
                <small style={{ color: 'var(--muted)', marginLeft: 10 }}>
                  Los componentes obsoletos van agrupados por su guía de MEL: haga clic en la guía para verlos.
                </small>
              )}
              {verGuias && (
                <div className="tbl-wrap" style={{ marginTop: 10, maxHeight: 340, overflowY: 'auto' }}><table>
                  <thead><tr><th>Guía</th><th>Guía MEL</th><th>Fecha</th><th>Categoría</th><th className="num">Kg</th><th className="num">USD/TM</th><th className="num">Dólar</th><th className="num">$/kg</th><th className="num">Valor</th></tr></thead>
                  <tbody>
                    {(() => {
                      const fila = (g, hija = false) => (
                        <tr key={g.id} className={hija ? 'hija' : undefined}>
                          <td className="mono">{g.guia}</td>
                          <td className="mono">{hija ? '' : (g.guia_mel || '—')}</td>
                          <td className="mono">{g.fecha}</td>
                          <td>
                            {g.categoria}
                            {g.componente_codigo && <><br /><small style={{ color: 'var(--muted)' }}><span className="mono">SKU {g.componente_codigo}</span>{g.componente_nombre ? ` · ${g.componente_nombre}` : ''}</small></>}
                          </td>
                          <td className="num">{fmtKg(g.kg)}</td>
                          <td className="num mono">{g.precio_usd_tm != null ? dec2(g.precio_usd_tm) : '—'}</td>
                          <td className="num mono">{g.dolar != null ? dec2(g.dolar) : '—'}</td>
                          <td className="num mono">{g.precio_kg != null ? `$ ${dec2(g.precio_kg)}` : '—'}</td>
                          <td className="num">{fmtCLP(g.valor)}</td>
                        </tr>
                      );
                      // Guía madre: los componentes que viajaron con la misma guía de MEL.
                      const grupo = ({ guia_mel, filas }) => {
                        const abierta = abiertas.has(guia_mel);
                        const fechas = filas.map((g) => g.fecha).sort();
                        const cats = [...new Set(filas.map((g) => g.categoria))];
                        return [
                          <tr key={`g-${guia_mel}`} className="grupo" aria-expanded={abierta} onClick={() => alternarGuia(guia_mel)}
                            title={abierta ? 'Ocultar los componentes de esta guía' : 'Ver los componentes que vienen en esta guía'}>
                            <td><span className="flecha" aria-hidden="true">{abierta ? '▾' : '▸'}</span>{filas.length} componentes</td>
                            <td className="mono">{guia_mel}</td>
                            <td className="mono">{fechas[0]}{fechas.at(-1) !== fechas[0] ? ` → ${fechas.at(-1)}` : ''}</td>
                            <td>{cats.length === 1 ? cats[0] : `${cats.length} categorías`}</td>
                            <td className="num">{fmtKg(filas.reduce((a, g) => a + g.kg, 0))}</td>
                            <td className="num mono">—</td>
                            <td className="num">{fmtCLP(filas.reduce((a, g) => a + g.valor, 0))}</td>
                          </tr>,
                          ...(abierta ? filas.map((g) => fila(g, true)) : []),
                        ];
                      };
                      return agruparPorGuia(sel.guias, (g) => !!g.componente_codigo).map((x) => (x.filas ? grupo(x) : fila(x.d)));
                    })()}
                  </tbody>
                </table></div>
              )}

              {(sel.factura_numero || sel.pago_monto != null) && (
                <div className="audit-note">
                  {sel.factura_numero && <>Factura de compra <b>N° {sel.factura_numero}</b> del {sel.factura_fecha}. </>}
                  {sel.pago_monto != null && <>Transferencia por <b>{fmtCLP(sel.pago_monto)}</b> el {sel.pago_fecha}{sel.pago_ref ? ` · ref. ${sel.pago_ref}` : ''}.</>}
                  {sel.firmado_por && <> Firmado por {sel.firmado_por} ({sel.firmado_el}).</>}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="card"><Empty title="Seleccione un período">El detalle del estado de pago aparecerá aquí.</Empty></div>
        )}
      </div>

      {/* ---- modales ---- */}
      <Modal open={modal === 'documento'} title={sel && `Estado de pago N° ${sel.numero ?? '—'}`} onClose={() => setModal(null)}
        footer={<>
          <button className="btn" onClick={() => setModal(null)}>Cerrar</button>
          {esIto && (
            <button className="btn" onClick={() => { setF({ acumulado_manual: sel?.acumulado_manual ?? '', acumulado_nota: sel?.acumulado_nota ?? '' }); setModal('acumulado'); }}>
              Ajustar acumulado
            </button>
          )}
          <button className="btn primary" onClick={() => window.print()}>Imprimir</button>
        </>}>
        {sel && contrato && <DocumentoEP ep={sel} contrato={contrato} />}
      </Modal>

      <Modal open={modal === 'incorporar'} title={sel && `Incorporar guías al EP N° ${sel.numero ?? '—'}`} onClose={() => setModal(null)}
        footer={<>
          <button className="btn" onClick={() => setModal(null)}>Cancelar</button>
          <button className="btn primary" onClick={accion(`/eps/${sel?.id}/incorporar`, {}, 'Guías incorporadas al estado de pago')}>Incorporar</button>
        </>}>
        {sel?.pendientes?.n > 0 && (
          <>
            <p style={{ marginTop: 0, color: 'var(--ink-2)' }}>
              Se agregan al estado de pago las {sel.pendientes.n} guía(s) del período que se recepcionaron después de
              generarlo. El neto sube de <b>{fmtCLP(sel.bruto)}</b> a <b>{fmtCLP(sel.bruto + sel.pendientes.valor)}</b>.
            </p>
            <div className="tbl-wrap" style={{ maxHeight: 260, overflowY: 'auto' }}><table>
              <thead><tr><th>Guía</th><th>Guía MEL</th><th>Fecha</th><th className="num">Valor</th></tr></thead>
              <tbody>
                {sel.pendientes.guias.map((g) => (
                  <tr key={g.guia}>
                    <td className="mono">{g.guia}</td><td className="mono">{g.guia_mel || '—'}</td>
                    <td className="mono">{g.fecha}</td><td className="num">{fmtCLP(g.valor)}</td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          </>
        )}
      </Modal>

      <Modal open={modal === 'generar'} title="Generar estado de pago del período" onClose={() => setModal(null)}
        footer={<>
          <button className="btn" onClick={() => setModal(null)}>Cancelar</button>
          <button className="btn primary" onClick={accion('/eps/generar', { periodo: f.periodo, numero: f.numero === '' ? undefined : Number(f.numero) }, 'EP generado con los despachos del período')}>Generar</button>
        </>}>
        <Field label="Período (AAAA-MM)"
          hint={contrato ? `El período corta el día ${contrato.dia_corte}: el EP irá del ${contrato.dia_corte + 1} del mes anterior al ${contrato.dia_corte} del mes indicado.` : ''}>
          <input value={f.periodo || ''} onChange={(e) => setF({ ...f, periodo: e.target.value })} placeholder="2026-09" />
        </Field>
        <Field label="N° del estado de pago" hint={HINT_NUMERO}>
          <input type="number" min="1" step="1" value={f.numero ?? ''} onChange={(e) => setF({ ...f, numero: e.target.value })} />
        </Field>
      </Modal>

      <Modal open={modal === 'encabezado'} title={sel && `Encabezado del EP N° ${sel.numero ?? ''}`} onClose={() => setModal(null)}
        footer={<>
          <button className="btn" onClick={() => setModal(null)}>Cancelar</button>
          <button className="btn primary" onClick={accion(`/eps/${sel?.id}`,
            { ...(f.numero !== '' && f.numero != null ? { numero: Number(f.numero) } : {}),
              presentado_el: f.presentado_el || null, no_afecto_iva: Number(f.no_afecto_iva) || 0, anticipo: Number(f.anticipo) || 0 },
            'Encabezado actualizado', 'PATCH')}>Guardar</button>
        </>}>
        <Field label="N° del estado de pago" hint={HINT_NUMERO}>
          <input type="number" min="1" step="1" value={f.numero ?? ''} onChange={(e) => setF({ ...f, numero: e.target.value })} />
        </Field>
        <Field label="Fecha de presentación" hint="Si se deja vacía, se completa sola al enviar el EP a revisión.">
          <DateField value={f.presentado_el || ''} onChange={(e) => setF({ ...f, presentado_el: e.target.value })} />
        </Field>
        <Field label="Valor no afecto a IVA (CLP)" hint="Parte del neto que no paga IVA. Normalmente 0.">
          <input type="number" min="0" value={f.no_afecto_iva ?? 0} onChange={(e) => setF({ ...f, no_afecto_iva: e.target.value })} />
        </Field>
        <Field label="Devolución de anticipo del período (CLP)">
          <input type="number" min="0" value={f.anticipo ?? 0} onChange={(e) => setF({ ...f, anticipo: e.target.value })} />
        </Field>
      </Modal>

      <Modal open={modal === 'descuento'} title={sel && `Registrar ${fn.ep_ajuste_kg ? 'descuento o ajuste' : 'descuento'} · EP N° ${sel.numero ?? ''}`} onClose={() => setModal(null)}
        footer={<>
          <button className="btn" onClick={() => setModal(null)}>Cancelar</button>
          <button className="btn primary" onClick={registrarDescuento}>Registrar</button>
        </>}>
        <Field label="Glosa" hint="Queda visible en el EP y en la bitácora de auditoría.">
          <input value={f.glosa || ''} onChange={(e) => setF({ ...f, glosa: e.target.value })} placeholder="Ej.: merma guía GD-1007" />
        </Field>
        <Field label="Monto a descontar (CLP)" hint={fn.ep_ajuste_kg ? 'Déjelo vacío si el ajuste es solo de kilos.' : undefined}>
          <input type="number" min="0" value={f.monto || ''} onChange={(e) => setF({ ...f, monto: e.target.value })} />
        </Field>
        {fn.ep_ajuste_kg && (
          <Field label="Kilos del ajuste de cierre (opcional)"
            hint={`Para cuadrar los kilos del período. Hoy se valorizan ${fmtKg(sel?.kg_total ?? 0)} kg${sel?.kg_ajuste ? ` y, con los ajustes ya cargados, cierra en ${fmtKg(sel.kg_total - sel.kg_ajuste)} kg` : ''}. No cambia el monto: si corresponde, indíquelo arriba.`}>
            <div style={{ display: 'grid', gridTemplateColumns: '150px 1fr', gap: 8 }}>
              <select value={f.kgSuma ? 'suma' : 'resta'} onChange={(e) => setF({ ...f, kgSuma: e.target.value === 'suma' })}>
                <option value="resta">Resta kilos</option>
                <option value="suma">Suma kilos</option>
              </select>
              <input type="number" min="0" step="0.1" value={f.kg || ''} onChange={(e) => setF({ ...f, kg: e.target.value })} placeholder="kg" />
            </div>
          </Field>
        )}
        <Field label="Respaldo del descuento" hint="Foto, PDF o Word · hasta 4 archivos. Quien revisa el EDP necesita poder verificar de dónde sale.">
          <input type="file" multiple accept="image/jpeg,image/png,image/webp,application/pdf,.doc,.docx"
            onChange={(e) => setF({ ...f, respaldo: Array.from(e.target.files).slice(0, 4) })} />
          {f.respaldo?.length > 0 && <small style={{ color: 'var(--muted)', display: 'block', marginTop: 6 }}>{f.respaldo.length} archivo(s) listo(s).</small>}
        </Field>
      </Modal>

      <Modal open={modal === 'acumulado'} title={sel && `Acumulado del año · EP N° ${sel.numero ?? ''}`} onClose={() => setModal(null)}
        footer={<>
          <button className="btn" onClick={() => setModal(null)}>Cancelar</button>
          {sel?.acumulado_manual != null && (
            <button className="btn danger" onClick={ajustarAcumulado(true)}>Volver al calculado</button>
          )}
          <button className="btn primary" onClick={ajustarAcumulado(false)}>Guardar ajuste</button>
        </>}>
        <div className="aviso">
          <b>El acumulado reinicia en enero</b>
          <p>Se calcula sumando los EDP del año en curso, no los de todo el contrato. Acá se puede
          reemplazar ese arrastre cuando lo que trae la contabilidad no calza con la serie.</p>
        </div>
        <Field label="Acumulado al EDP anterior (CLP)" hint={sel ? `Calculado: ${fmtCLP(sel.acumulado_anterior)}` : ''}>
          <input type="number" min="0" value={f.acumulado_manual ?? ''} onChange={(e) => setF({ ...f, acumulado_manual: e.target.value })} />
        </Field>
        <Field label="Nota del ajuste" hint="Por qué se reemplaza el calculado.">
          <input value={f.acumulado_nota || ''} onChange={(e) => setF({ ...f, acumulado_nota: e.target.value })} placeholder="Arrastre validado con contabilidad al 31-dic." />
        </Field>
      </Modal>

      <Modal open={modal === 'ajustar'} title={sel && `Devolver con ajustes · EP N° ${sel.numero ?? ''}`} onClose={() => setModal(null)}
        footer={<>
          <button className="btn" onClick={() => setModal(null)}>Cancelar</button>
          <button className="btn primary" onClick={accion(`/eps/${sel?.id}/ajustar`, { observacion: f.observacion }, 'EP devuelto al ITO con ajustes')}>Devolver</button>
        </>}>
        <Field label="Observación (obligatoria)" hint="El ITO corrige y vuelve a enviar; el documento sube de revisión (Rev. 1, 2…). Todo queda en la bitácora.">
          <textarea rows="3" value={f.observacion || ''} onChange={(e) => setF({ ...f, observacion: e.target.value })} placeholder="Qué debe corregirse y por qué." />
        </Field>
      </Modal>

      <Modal open={modal === 'factura'} title={sel && `Registrar factura de compra · EP N° ${sel.numero ?? ''}`} onClose={() => setModal(null)}
        footer={<>
          <button className="btn" onClick={() => setModal(null)}>Cancelar</button>
          <button className="btn primary" onClick={accion(`/eps/${sel?.id}/factura`, { numero: f.numero, fecha: f.fecha }, 'Factura registrada')}>Registrar factura</button>
        </>}>
        <Field label="Número de factura"><input value={f.numero || ''} onChange={(e) => setF({ ...f, numero: e.target.value })} placeholder="F-000123" /></Field>
        <Field label="Fecha de emisión" hint="Desde esta fecha corre el plazo de pago de 15 días del contrato.">
          <DateField value={f.fecha || ''} onChange={(e) => setF({ ...f, fecha: e.target.value })} />
        </Field>
      </Modal>

      <Modal open={modal === 'pago'} title={sel && `Registrar transferencia · EP N° ${sel.numero ?? ''}`} onClose={() => setModal(null)}
        footer={<>
          <button className="btn" onClick={() => setModal(null)}>Cancelar</button>
          <button className="btn primary" onClick={accion(`/eps/${sel?.id}/pago`, { monto: +f.monto, fecha: f.fecha, referencia: f.referencia }, 'Pago registrado; queda a revisión del Coordinador')}>Registrar pago</button>
        </>}>
        {sel && (() => {
          const monto = Number(f.monto);
          // Se coteja contra el monto a pagar (neto menos descuentos): el IVA lo retiene el comprador (factura de
          // compra) y no forma parte de la transferencia a MEL.
          const aPagar = Number(sel.a_pagar ?? sel.total);
          const dif = monto > 0 ? monto - aPagar : null;
          return (
            <>
              <div className="cotejo">
                <span><small>A pagar del EP</small><b className="mono">{fmtCLP(aPagar)}</b></span>
                <span className="vs">frente a</span>
                <span><small>Transferido</small><b className="mono">{monto > 0 ? fmtCLP(monto) : '— pendiente —'}</b></span>
              </div>
              {dif != null && dif !== 0 && (
                <div className={`dif-live ${dif < 0 ? 'bad' : 'ok'}`}>
                  Diferencia: <b>{dif > 0 ? '+' : ''}{fmtCLP(dif)}</b>
                  {dif < 0 ? ' — el pago no cubre el monto a pagar: el Coordinador exigirá una explicación al conciliar.' : ' — se transfirió más que el monto a pagar del EP.'}
                </div>
              )}
              <small style={{ color: 'var(--muted)', display: 'block', margin: '6px 0 10px' }}>
                El IVA ({fmtCLP(sel.iva)}) lo retiene el comprador en la factura de compra, por eso no se suma a la transferencia.
              </small>
            </>
          );
        })()}
        <Field label="Monto efectivamente transferido (CLP)"
          hint="Escriba lo que salió del banco. El campo parte vacío a propósito.">
          <input type="number" min="1" value={f.monto || ''} onChange={(e) => setF({ ...f, monto: e.target.value })} placeholder="0" />
        </Field>
        <Field label="Fecha de transferencia"><DateField value={f.fecha || ''} onChange={(e) => setF({ ...f, fecha: e.target.value })} /></Field>
        <Field label="Referencia (opcional)"><input value={f.referencia || ''} onChange={(e) => setF({ ...f, referencia: e.target.value })} placeholder="N° de operación bancaria" /></Field>
      </Modal>

      <Modal open={modal === 'conciliar'} title={sel && `Conciliar · EP N° ${sel.numero ?? ''}`} onClose={() => setModal(null)}
        footer={<>
          <button className="btn" onClick={() => setModal(null)}>Cancelar</button>
          <button className="btn primary" onClick={accion(`/eps/${sel?.id}/conciliar`, { observacion: f.observacion }, 'EP conciliado: ciclo cerrado')}>Conciliar</button>
        </>}>
        <p style={{ marginTop: 0, color: 'var(--ink-2)' }}>
          Transferencia registrada: <b>{sel && fmtCLP(sel.pago_monto)}</b> contra un monto a pagar de <b>{sel && fmtCLP(sel.total)}</b>.
          {sel && Number(sel.pago_monto) < Number(sel.total) && ' El pago no cubre el monto a pagar: la observación es obligatoria.'}
        </p>
        <Field label="Observación">
          <textarea rows="2" value={f.observacion || ''} onChange={(e) => setF({ ...f, observacion: e.target.value })} placeholder="Ej.: diferencia en revisión con vendor." />
        </Field>
      </Modal>
    </div>
  );
}
