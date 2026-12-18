import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, descargar, fmtCLP, fmtKg, fmtPeriodo } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Acciones, DateField, Select, CampoPeso, Chip, Empty, Field, Modal, PageHead, Tabs, aKg, agruparPorGuia, unidadGuardada, useToast } from '../ui.jsx';
import BotonDocs from '../BotonDocs.jsx';

const CHIP = {
  pendiente_guia: ['warn', 'Pendiente guía'],
  en_transito: ['info', 'En tránsito'], recepcionado: ['ok', 'Recepcionado'],
  observado: ['warn', 'Difer. de peso'], anulado: ['bad', 'Anulada'],
};

// Descuentos que se aplican sobre una recepción. El monto fijo se puede cargar
// en dólares —la moneda del contrato— o en pesos, como venga en el documento.
const TIPO_DESC = [
  ['kg', 'Kilos', 'kg', 'Se descuentan del peso antes de valorizar.'],
  ['pct', 'Porcentaje', '%', 'Se descuenta del valor de la carga.'],
  ['usd', 'Monto en dólares', 'USD', 'Monto fijo en dólares, descontado al final.'],
  ['clp', 'Monto en pesos', '$', 'Monto fijo en pesos enteros, convertido con el dólar congelado de la guía.'],
];
const descTexto = (d) => d.tipo === 'pct' ? `${d.valor} %`
  : d.tipo === 'usd' ? `USD ${d.valor}`
  : d.tipo === 'clp' ? fmtCLP(d.valor)
  : `${fmtKg(d.valor)} kg`;

// Qué peso rige según el contrato cuando MEL y La Negra pesan distinto:
// [tono, etiqueta corta, explicación]. La regla la aplica el servidor al
// recepcionar; aquí solo se muestra.
const REGLA = {
  mel: ['ok', 'Rige MEL', 'Diferencia dentro de la tolerancia de MEL: se valoriza el peso de origen. Los kilos descontados en La Negra (madera, pallets) no cuentan como diferencia ni se valorizan.'],
  lampa: ['info', 'Rige La Negra', 'Diferencia desde la tolerancia de Lampa: se valoriza el peso de La Negra, sin los kilos descontados (madera, pallets).'],
  pendiente: ['warn', 'Por acordar', 'Diferencia en la franja intermedia del contrato: MEL y Lampa deben acordar el peso.'],
  acuerdo: ['neutral', 'Acordado', 'Peso fijado a mano por el ITO de MEL o el auditor de Lampa, con justificación.'],
};

// Buscador por N° de guía: solo letras y dígitos, en minúsculas, para que
// «CI-0012», «ci 0012» y «0012» encuentren lo mismo. Un campo vacío acepta todo.
const clave = (s) => String(s ?? '').toLowerCase().replace(/[^0-9a-z]/g, '');
const coincide = (q, ...campos) => { const k = clave(q); return !k || campos.some((c) => clave(c).includes(k)); };

// Precio vigente de una categoría, en la unidad en que esté pactado. Va al
// lado del nombre en los desplegables, como referencia de quien elige.
const usd = (v) => Number(v).toLocaleString('es-CL', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
// Referencia de precio para el traslado a Lampa, que no valoriza y no tiene
// tarjetas de alternativa debajo. En el despacho y en la reclasificacion NO se
// usa: alli las dos tarjetas ya muestran ambos precios, y repetirlos en el
// desplegable lo volvia ilegible.
const precioRef = (c) =>
  c?.precio_usd_tm != null ? ` · USD ${usd(c.precio_usd_tm)}/TM`
  : c?.precio_usd != null ? ` · USD ${c.precio_usd}/kg`
  : c?.precio_kg ? ` · $${Number(c.precio_kg).toLocaleString('es-CL')}/kg`
  : '';

// El servidor solo guarda imágenes y hasta 5 MB. Si el navegador deja elegir
// otra cosa —basta con poner «todos los archivos» en el diálogo—, el archivo
// se descartaba sin decir nada y la guía quedaba sin respaldo: el usuario creía
// haberlo adjuntado. Se filtra aquí, con el motivo a la vista.
const TIPOS_FOTO = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
const MAX_FOTO = 5 * 1024 * 1024;
const revisarFotos = (lista) => {
  const buenas = [], malas = [];
  for (const f of lista) {
    if (!TIPOS_FOTO.includes(f.type)) malas.push(`«${f.name}» no es un formato válido (JPG, PNG, WebP o PDF)`);
    else if (f.size > MAX_FOTO) malas.push(`«${f.name}» pesa ${(f.size / 1024 / 1024).toFixed(1)} MB y el máximo son 5 MB`);
    else buenas.push(f);
  }
  return { buenas, malas };
};

// Respaldos que pide el proceso al despachar. El nombre del campo viaja al
// servidor y define cómo queda etiquetada cada foto en la guía.
// El neto es lo que se valoriza. Se muestra calculado para que nadie tenga que
// deducirlo, y para que un bruto sin tara se vea como lo que es.
function Neto({ bruto, tara }) {
  const neto = bruto ? Math.max(bruto - (tara || 0), 0) : 0;
  const malo = bruto && tara && tara >= bruto;
  return (
    <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap',
      padding: '11px 14px', margin: '0 0 14px',
      background: malo ? 'var(--bad-bg)' : 'var(--surface-2)',
      border: `1px solid ${malo ? 'var(--bad-line)' : 'var(--line)'}`, borderRadius: 'var(--radius-s)' }}>
      <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: '.1em', textTransform: 'uppercase', color: 'var(--muted)' }}>
        Peso neto
      </span>
      <b style={{ fontSize: 17, color: malo ? 'var(--bad-tx)' : 'var(--ink)' }}>
        {bruto ? `${fmtKg(neto)} kg` : '—'}
      </b>
      <small style={{ color: malo ? 'var(--bad-tx)' : 'var(--muted)', marginLeft: 'auto', textAlign: 'right' }}>
        {malo ? 'La tara no puede ser mayor o igual al bruto.'
          : !bruto ? 'Ingrese el peso bruto.'
          : tara ? `${fmtKg(bruto)} bruto − ${fmtKg(tara)} tara · es el peso que se valoriza`
          : 'Sin tara: se toma el bruto como neto.'}
      </small>
    </div>
  );
}

const EVIDENCIA = [
  ['guia', 'Foto de la guía de despacho', 'El documento que viaja con el camión. Es el respaldo que permite cruzar esta guía con la documentación de MEL.'],
  ['bascula', 'Foto del ticket de báscula', 'El pesaje impreso de la romana en el patio, que respalda los kilos declarados.'],
  ['carga', 'Foto de la carga', 'Estado del material sobre el camión al salir del patio (opcional).'],
];

// Alternativa del contrato: A sin madera o B con madera, cada una con su precio
// por tonelada. La misma elección se ofrece al despachar, al recepcionar y al
// corregir la guía o la recepción.
function AlternativaMadera({ categoria, valor, onChange, label, hint }) {
  const precioTm = (v) => (v == null ? 'sin precio vigente' : `USD ${usd(v)}/TM`);
  return (
    <Field label={label} hint={hint}>
      <div className="alternativas">
        {[[false, 'Sin madera', 'Alternativa A', categoria?.precio_usd_tm],
          [true, 'Con madera', 'Alternativa B', categoria?.precio_usd_tm_madera]].map(([val, tit, alt, precio]) => (
          <button key={String(val)} type="button" className={`alt${valor === val ? ' sel' : ''}`} onClick={() => onChange(val)}>
            <b>{tit}</b>
            <small>{alt}</small>
            <span className="mono">{precioTm(precio)}</span>
          </button>
        ))}
      </div>
    </Field>
  );
}

export default function Despachos() {
  const [rows, setRows] = useState(null);
  const [traslados, setTraslados] = useState([]);
  const [maestros, setMaestros] = useState(null);
  // El panel enlaza a la pestaña y al filtro exactos (?t=d2, ?f=observado).
  const [params, setParams] = useSearchParams();
  const tab = params.get('t') ?? 'd1';
  const filtro = params.get('f') ?? 'todas';
  const setTab = (t) => setParams(t === 'd1' ? {} : { t }, { replace: true });
  const setFiltro = (f) => setParams(f === 'todas' ? { t: 'd1' } : { t: 'd1', f }, { replace: true });
  const [nuevo, setNuevo] = useState(false);
  const [recep, setRecep] = useState(null);
  const [resolver, setResolver] = useState(null);
  const [nuevoTras, setNuevoTras] = useState(false);
  const [recepTras, setRecepTras] = useState(null);
  const [corrTras, setCorrTras] = useState(null);   // corrección de un traslado a Lampa
  const hoyISO = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  // Patio y categoría por defecto: se fijan cuando llegan los maestros, no
  // a mano. Un id fijo hace que el formulario envíe una categoría que puede
  // ya no existir, y la base lo rechaza con un error que nadie entiende.
  const [porDefecto, setPorDefecto] = useState({ patio_id: null, categoria_id: null });
  const formVacio = () => ({
    ...porDefecto, kg_origen: '', bruto_origen: '', unidad: unidadGuardada(),
    tara_origen: '', unidad_tara: unidadGuardada(), observacion: '',
    guia_mel: '', fecha: hoyISO(), ev: {}, con_madera: true,
    transportista: '', transportista_rut: '', patente_tracto: '', patente_rampla: '',
  });
  const recepVacia = () => ({
    kg_destino: '', bruto_destino: '', unidad: unidadGuardada(), categoria_final_id: '', observacion: '', foto: [],
    ticket_numero: '', vale_numero: '', tara: '', unidad_tara: unidadGuardada(), con_madera: true,
    descuentos: [], nuevoDesc: { tipo: 'kg', valor: '', glosa: '' },
    fecha_recepcion: hoyISO(),   // el día en que llegó la carga, según el ticket
  });
  const [form, setForm] = useState(formVacio);
  const [detalle, setDetalle] = useState(null);
  const [evidencia, setEvidencia] = useState(null);   // urls firmadas del detalle abierto
  const [anular, setAnular] = useState(null);         // guía que se está anulando
  const [corregir, setCorregir] = useState(null);     // recepción que se está corrigiendo
  const cFormVacio = () => ({
    bruto_destino: '', kg_destino: '', tara_kg: '', ticket_numero: '', vale_numero: '', motivo: '', fecha_recepcion: '',
    // descuentos: los que ya tiene la guía, los ids marcados para salir, los
    // nuevos que se agregan al guardar y la fila que se está escribiendo
    descuentos: [], quitar: [], nuevos: [], nuevoDesc: { tipo: 'kg', valor: '', glosa: '' },
  });
  const [cForm, setCForm] = useState(cFormVacio);
  const [aForm, setAForm] = useState({ motivo: '', reemplazar: false });
  // Descuento que se agrega desde el detalle de una guía ya recepcionada.
  const [dForm, setDForm] = useState({ tipo: 'kg', valor: '', glosa: '' });
  const [rForm, setRForm] = useState(recepVacia);
  const [tForm, setTForm] = useState({ categoria_id: null, kg: '', unidad: unidadGuardada() });
  const [lampa, setLampa] = useState({ valor: '', unidad: 'kg', fecha: hoyISO() });
  const [busca, setBusca] = useState('');            // buscador por N° de guía, en las cuatro pestañas
  // Guías madre abiertas: N° de guía MEL cuyos componentes están desplegados.
  const [abiertos, setAbiertos] = useState(() => new Set());
  const alternarGuia = (k) => setAbiertos((s) => {
    const n = new Set(s);
    if (!n.delete(k)) n.add(k);
    return n;
  });
  const [rKg, setRKg] = useState('');                // peso acordado en el modal de resolución / ajuste
  const [cdfFile, setCdfFile] = useState([]);        // documento(s) del CDF a adjuntar
  const [verCdf, setVerCdf] = useState(null);        // { traslado, archivos } del CDF abierto
  const [adjCdf, setAdjCdf] = useState(null);        // traslado al que se le adjunta el CDF despues
  const [editar, setEditar] = useState(null);        // guía en edición de datos
  const [eForm, setEForm] = useState(null);
  const [obs, setObs] = useState('');
  // Respaldo en Excel: rango de fechas que se va a descargar (null = cerrado).
  const [resp, setResp] = useState(null);
  const [bajando, setBajando] = useState(false);
  const { user } = useAuth();
  const toast = useToast();

  const load = () => {
    api('/despachos').then(setRows).catch((e) => toast(e.message, true));
    api('/traslados').then(setTraslados).catch(() => {});
  };
  useEffect(() => {
    load();
    api('/maestros').then((m) => {
      setMaestros(m);
      const d = { patio_id: m.patios?.[0]?.id ?? null, categoria_id: m.categorias?.[0]?.id ?? null };
      setPorDefecto(d);
      setForm((f) => ({ ...f, patio_id: f.patio_id ?? d.patio_id, categoria_id: f.categoria_id ?? d.categoria_id }));
      setTForm((t) => ({ ...t, categoria_id: t.categoria_id ?? d.categoria_id }));
    }).catch(() => {});
  }, []);
  if (!rows) return <div className="loading">Cargando despachos…</div>;

  // La interfaz no ofrece lo que el servidor todavía no puede guardar.
  const fn = maestros?.funciones ?? {};
  const puedeCrear = ['limpieza', 'ito', 'coordinador'].includes(user.role);
  const puedeRecep = ['vendor', 'ito', 'coordinador'].includes(user.role);
  const puedeTras = ['vendor', 'coordinador'].includes(user.role);
  const puedeRecepTras = ['vendor', 'coordinador', 'lampa'].includes(user.role);
  const puedeCorrTras = ['vendor', 'coordinador', 'lampa', 'ito'].includes(user.role);
  const puedeResolver = ['ito', 'coordinador'].includes(user.role);
  // La diferencia de pesaje la resuelve o ajusta el ITO de MEL, el coordinador
  // o el auditor de Lampa (usuario «lampa»), con justificación.
  const puedeAjustar = ['ito', 'coordinador', 'lampa'].includes(user.role);
  const puedeEditar = ['limpieza', 'ito', 'coordinador'].includes(user.role);
  const tol = maestros?.tolerancias;   // tolerancias del contrato para la diferencia de pesaje
  // Caja de búsqueda compartida por las cuatro pestañas. Es una función y no
  // un componente: definido como componente dentro del render se volvería a
  // montar en cada tecla y el campo perdería el foco.
  const buscador = (placeholder) => (
    <input type="search" className="busca-guia" value={busca} onChange={(e) => setBusca(e.target.value)}
      placeholder={placeholder} aria-label="Buscar guía o movimiento" />
  );
  const puedeAnular = ['limpieza', 'ito', 'coordinador'].includes(user.role);

  const post = (path, body, okMsg, cierra) => async () => {
    try {
      await api(path, { method: 'POST', body });
      toast(okMsg);
      cierra();
      load();
    } catch (e) { toast(e.message, true); }
  };

  async function crearDespacho() {
    // El neto se deriva del bruto menos la tara; sin tara, el bruto ES el neto.
    const bruto = aKg(form.bruto_origen, form.unidad);
    const taraO = aKg(form.tara_origen, form.unidad_tara);
    if (bruto && taraO && taraO >= bruto) return toast('La tara no puede ser mayor o igual al peso bruto', true);
    const kg = bruto ? Math.max(bruto - (taraO || 0), 0) : aKg(form.kg_origen, form.unidad);
    if (!kg) return toast('Ingrese el peso registrado en la báscula', true);
    if (!form.patio_id || !form.categoria_id) return toast('Elija patio y categoría de material', true);
    try {
      const fd = new FormData();
      fd.append('patio_id', form.patio_id);
      fd.append('categoria_id', form.categoria_id);
      fd.append('kg_origen', kg);
      if (taraO) fd.append('tara_origen_kg', taraO);
      fd.append('observacion', form.observacion ?? '');
      fd.append('guia_mel', form.guia_mel.trim());
      fd.append('fecha', form.fecha);
      if (fn.tm) fd.append('con_madera', form.con_madera ? 'true' : 'false');
      for (const k of ['transportista', 'transportista_rut', 'patente_tracto', 'patente_rampla']) {
        if (form[k]?.trim()) fd.append(k, form[k].trim());
      }
      let n = 0;
      for (const [tipo, archivos] of Object.entries(form.ev)) {
        for (const f of archivos) { fd.append(tipo, f); n++; }
      }
      const d = await api('/despachos', { method: 'POST', body: fd });
      toast(`Despacho ${d.guia} registrado con ${n} respaldo(s) adjunto(s)`);
      setNuevo(false);
      setForm(formVacio());
      load();
    } catch (e) { toast(e.message, true); }
  }

  // La recepción viaja como formulario para poder adjuntar el ticket de báscula.
  async function recepcionar() {
    // Mismo criterio que el despacho: la bascula pesa cargado y vacio, y el
    // neto sale de esos dos. Sin tara, el bruto ES el neto.
    const brutoR = aKg(rForm.bruto_destino, rForm.unidad);
    const taraR = aKg(rForm.tara, rForm.unidad_tara);
    if (brutoR && taraR && taraR >= brutoR) return toast('La tara no puede ser mayor o igual al peso bruto', true);
    const kg = brutoR ? Math.max(brutoR - (taraR || 0), 0) : aKg(rForm.kg_destino, rForm.unidad);
    if (!kg) return toast('Ingrese el peso pesado en la báscula de La Negra', true);
    try {
      const fd = new FormData();
      fd.append('kg_destino', kg);
      if (rForm.categoria_final_id) fd.append('categoria_final_id', rForm.categoria_final_id);
      if (rForm.observacion) fd.append('observacion', rForm.observacion);
      if (rForm.ticket_numero.trim()) fd.append('ticket_numero', rForm.ticket_numero.trim());
      if (rForm.vale_numero.trim()) fd.append('vale_numero', rForm.vale_numero.trim());
      const tara = aKg(rForm.tara, rForm.unidad_tara);
      if (tara) fd.append('tara_kg', tara);
      if (fn.tm) fd.append('con_madera', rForm.con_madera ? 'true' : 'false');
      if (fn.fecha_recepcion && rForm.fecha_recepcion) fd.append('fecha_recepcion', rForm.fecha_recepcion);
      if (rForm.descuentos.length) fd.append('descuentos', JSON.stringify(rForm.descuentos));
      for (const f of rForm.foto ?? []) fd.append('recepcion', f);
      const d = await api(`/despachos/${recep.id}/recepcionar`, { method: 'POST', body: fd });
      toast(d.estado === 'observado'
        ? (d.regla_peso === 'pendiente'
          ? `Recepción registrada con diferencia de ${d.dif_pct}%: queda observada hasta que MEL y Lampa acuerden el peso`
          : `Recepción registrada con diferencia de ${d.dif_pct}%: queda observada para el ITO`)
        : d.regla_peso === 'lampa' ? `Recepción registrada · diferencia de ${d.dif_pct}%: rige el peso de La Negra según contrato`
        : d.regla_peso === 'mel' && d.dif_pct ? `Recepción registrada · diferencia de ${d.dif_pct}%: rige el peso MEL según contrato`
        : 'Recepción registrada dentro de la tolerancia');
      setRecep(null);
      load();
    } catch (e) { toast(e.message, true); }
  }

  // Recepción en Lampa: viaja como formulario para poder adjuntar el documento
  // del certificado de disposición final.
  async function recepcionarLampa() {
    const kg = aKg(lampa.valor, lampa.unidad);
    if (!kg) return toast('Ingrese el peso validado en báscula de Lampa', true);
    try {
      const fd = new FormData();
      fd.append('kg_lampa', kg);
      if (fn.fecha_recepcion && lampa.fecha) fd.append('fecha_recepcion', lampa.fecha);
      for (const f of cdfFile ?? []) fd.append('cdf', f);
      await api(`/traslados/${recepTras.id}/recepcionar`, { method: 'POST', body: fd });
      toast('Recepción en Lampa registrada; certificado emitido');
      setRecepTras(null);
      setCdfFile([]);
      load();
    } catch (e) { toast(e.message, true); }
  }

  // El certificado firmado suele llegar despues de recibir el material, asi que
  // se puede adjuntar en cualquier momento tras la recepcion.
  async function adjuntarCdf() {
    if (!cdfFile.length) return toast('Adjunte el documento del certificado', true);
    try {
      const fd = new FormData();
      for (const f of cdfFile) fd.append('cdf', f);
      const r = await api(`/traslados/${adjCdf.id}/cdf`, { method: 'POST', body: fd });
      toast(`${r.adjuntados} documento(s) adjuntado(s) al certificado ${adjCdf.cert_folio}`);
      setAdjCdf(null); setCdfFile([]); load();
    } catch (e) { toast(e.message, true); }
  }

  // Corregir una recepcion ya aceptada: el error de digitacion en la bascula no
  // deberia obligar a anular la guia entera y rehacerla.
  function abrirCorregir(d) {
    setCorregir(d);
    setCForm({
      ...cFormVacio(),
      // La base guarda el neto; el bruto se reconstruye para poder editarlo.
      bruto_destino: d.bruto_kg ?? d.kg_destino ?? '',
      kg_destino: d.kg_destino ?? '', tara_kg: d.tara_kg ?? '',
      ticket_numero: d.ticket_numero ?? '', vale_numero: d.vale_numero ?? '', motivo: '',
      con_madera: d.con_madera ?? true,
      descuentos: d.descuentos ?? [],
      fecha_recepcion: d.fecha_recepcion ?? '',
    });
  }
  // Resolver una observación o ajustar a mano el peso que rige. El peso parte
  // vacío a propósito: hay que decidirlo, no confirmar el que ya estaba.
  function abrirResolver(d) {
    setResolver(d);
    setObs('');
    setRKg('');
  }
  async function resolverDiferencia() {
    if (!obs.trim()) return toast('Indique la justificación', true);
    const body = { observacion: obs.trim() };
    if (fn.regla_peso) {
      const kg = Number(String(rKg).replace(',', '.'));
      const exige = resolver.regla_peso === 'pendiente' || resolver.estado === 'recepcionado';
      if (exige && !(kg > 0)) return toast('Indique el peso que rige: el de MEL, el de La Negra o el acordado', true);
      if (kg > 0) body.kg_contrato = kg;
    }
    try {
      const r = await api(`/despachos/${resolver.id}/resolver`, { method: 'POST', body });
      toast(resolver.estado === 'observado'
        ? `${r.guia} validada${body.kg_contrato ? ` · rigen ${fmtKg(r.kg_contrato)} kg` : ''}`
        : `${r.guia} ajustada · rigen ${fmtKg(r.kg_contrato)} kg`);
      setResolver(null); load();
    } catch (e) { toast(e.message, true); }
  }
  // Peso neto que resulta de lo que hay escrito en el modal de corrección.
  const netoCorr = () => {
    const b = Number(cForm.bruto_destino) || 0;
    const t = Number(cForm.tara_kg) || 0;
    return b ? Math.max(b - t, 0) : Number(corregir?.kg_destino) || 0;
  };
  // Descuento por diferencia que se suma a la corrección; se guarda junto con
  // ella, con el mismo motivo.
  function agregarDescCorr() {
    const d = cForm.nuevoDesc;
    if (!(Number(d.valor) > 0) || !d.glosa.trim()) return toast('Indique monto y glosa del descuento', true);
    if (d.tipo === 'pct' && Number(d.valor) > 100) return toast('El porcentaje no puede superar el 100%', true);
    if (d.tipo === 'clp' && !Number.isInteger(Number(d.valor))) return toast('El descuento en pesos debe ser un monto entero', true);
    if (d.tipo === 'kg') {
      const neto = netoCorr();
      const yaKg = [...cForm.descuentos.filter((x) => !cForm.quitar.includes(x.id)), ...cForm.nuevos]
        .filter((x) => x.tipo === 'kg').reduce((a, x) => a + Number(x.valor), 0);
      if (neto && yaKg + Number(d.valor) >= neto) return toast('Los kilos descontados no pueden igualar ni superar el peso recibido', true);
    }
    setCForm({
      ...cForm,
      nuevos: [...cForm.nuevos, { tipo: d.tipo, valor: Number(d.valor), glosa: d.glosa.trim() }],
      nuevoDesc: { tipo: 'kg', valor: '', glosa: '' },
    });
  }
  async function guardarCorreccion() {
    if (!cForm.motivo.trim()) return toast('Indique el motivo de la corrección', true);
    const brutoC = Number(cForm.bruto_destino) || 0;
    const taraC = Number(cForm.tara_kg) || 0;
    if (brutoC && taraC && taraC >= brutoC) return toast('La tara no puede ser mayor o igual al peso bruto', true);
    try {
      await api(`/despachos/${corregir.id}/recepcion`, { method: 'PATCH', body: {
        kg_destino: brutoC ? Math.max(brutoC - taraC, 0) : undefined,
        tara_kg: cForm.tara_kg === '' ? undefined : Number(cForm.tara_kg),
        ticket_numero: cForm.ticket_numero, vale_numero: cForm.vale_numero,
        ...(fn.tm && corregir.precio_usd_tm != null ? { con_madera: cForm.con_madera } : {}),
        ...(fn.desc_item ? { descuentos: cForm.nuevos, quitar_descuentos: cForm.quitar } : {}),
        ...(fn.fecha_recepcion ? { fecha_recepcion: cForm.fecha_recepcion } : {}),
        motivo: cForm.motivo.trim() } });
      toast(`Recepción de ${corregir.guia} corregida`);
      setCorregir(null); load();
    } catch (e) { toast(e.message, true); }
  }

  // Corrección de un traslado a Lampa (kilos, categoría o peso recibido).
  async function guardarCorrTras() {
    const c = corrTras;
    const kg = aKg(c.kg, c.unidad);
    if (!kg) return toast('Indique el peso despachado', true);
    const kgLampa = c.t.estado === 'recepcionado' ? aKg(c.kg_lampa, c.unidad_lampa) : null;
    if (c.t.estado === 'recepcionado' && !kgLampa) return toast('Indique el peso recibido en Lampa', true);
    if (!c.motivo.trim()) return toast('Indique el motivo de la corrección', true);
    try {
      const r = await api(`/traslados/${c.t.id}`, { method: 'PATCH', body: {
        categoria_id: c.categoria_id, kg, ...(kgLampa ? { kg_lampa: kgLampa } : {}),
        ...(fn.fecha_recepcion && c.t.estado === 'recepcionado' ? { fecha_recepcion: c.fecha_recepcion ?? '' } : {}),
        motivo: c.motivo.trim() } });
      toast(r.cuadratura_cerrada
        ? `${c.t.guia} corregido · la cuadratura S${r.cuadratura_cerrada.semana} ya estaba cerrada: rehaga su cierre en Cuadratura`
        : `${c.t.guia} corregido`);
      setCorrTras(null); load();
    } catch (e) { toast(e.message, true); }
  }

  // Abre el/los documento(s) del CDF de un traslado.
  async function abrirCdf(t) {
    try {
      const r = await api(`/traslados/${t.id}/cdf`);
      if (!r.archivos?.length) return toast('Este certificado no tiene documento adjunto', true);
      setVerCdf({ traslado: t, archivos: r.archivos });
    } catch (e) { toast(e.message, true); }
  }

  // Corrección de datos de una guía que aún no entró a un estado de pago. Con
  // `completar`, es la guía de un obsoleto derivado a chatarra que nació
  // pendiente: el peso parte vacío porque el guardado era una estimación, y
  // ahora se digita el de la báscula.
  function abrirEditar(d, completar = false) {
    setEditar({ ...d, completar });
    setEForm({
      guia_mel: d.guia_mel ?? '', fecha: d.fecha ?? '',
      patio_id: maestros?.patios.find((p) => p.codigo === d.patio)?.id ?? '',
      categoria_id: maestros?.categorias.find((c) => c.nombre === d.categoria)?.id ?? '',
      kg_origen: String(d.kg_origen ?? ''), unidad: 'kg',
      // Se reconstruye el bruto desde lo guardado: la base almacena el neto.
      bruto_origen: String(d.bruto_origen_kg ?? d.kg_origen ?? ''),
      tara_origen: d.tara_origen_kg != null ? String(d.tara_origen_kg) : '', unidad_tara: 'kg',
      observacion: d.observacion ?? '',
      con_madera: d.con_madera ?? true,
      transportista: d.transportista ?? '', transportista_rut: d.transportista_rut ?? '',
      patente_tracto: d.patente_tracto ?? '', patente_rampla: d.patente_rampla ?? '',
      ev: {},   // respaldos que se suman al corregir
      ...(completar ? { kg_origen: '', bruto_origen: '', tara_origen: '' } : {}),
    });
  }

  async function guardarEdicion() {
    const brutoE = aKg(eForm.bruto_origen, eForm.unidad);
    const taraE = aKg(eForm.tara_origen, eForm.unidad_tara);
    if (brutoE && taraE && taraE >= brutoE) return toast('La tara no puede ser mayor o igual al peso bruto', true);
    const kg = brutoE ? Math.max(brutoE - (taraE || 0), 0) : aKg(eForm.kg_origen, eForm.unidad);
    if (!kg) return toast(editar.completar ? 'Ingrese el peso de la báscula MEL' : 'El peso de origen debe ser mayor que cero', true);
    if (editar.completar && !eForm.guia_mel.trim()) return toast('Ingrese el N° de la guía de despacho MEL', true);
    try {
      // Viaja como formulario porque puede traer respaldos adjuntos.
      const fd = new FormData();
      fd.append('guia_mel', eForm.guia_mel.trim());
      fd.append('fecha', eForm.fecha);
      fd.append('patio_id', eForm.patio_id);
      fd.append('categoria_id', eForm.categoria_id);
      fd.append('kg_origen', kg);
      fd.append('tara_origen_kg', taraE || '');
      fd.append('observacion', eForm.observacion ?? '');
      // La alternativa solo se corrige aquí mientras la guía no se recepciona.
      if (fn.tm && ['pendiente_guia', 'en_transito'].includes(editar.estado)) {
        fd.append('con_madera', eForm.con_madera ? 'true' : 'false');
      }
      for (const k of ['transportista', 'transportista_rut', 'patente_tracto', 'patente_rampla']) {
        fd.append(k, eForm[k].trim());
      }
      if (editar.completar) fd.append('despachar', '1');
      let adj = 0;
      for (const [tipo, archivos] of Object.entries(eForm.ev ?? {})) {
        for (const f of archivos) { fd.append(tipo, f); adj++; }
      }
      const r = await api(`/despachos/${editar.id}`, { method: 'PATCH', body: fd });
      // Corregir el peso de origen de una guía ya recepcionada vuelve a aplicar
      // la regla del contrato: se avisa qué peso quedó rigiendo.
      const reaplicada = !editar.completar && editar.kg_destino != null && r?.regla_peso && REGLA[r.regla_peso]
        && Number(r.kg_origen) !== Number(editar.kg_origen);
      toast(editar.completar
        ? `${editar.guia} con guía MEL ${eForm.guia_mel.trim()} · en tránsito a La Negra`
        : reaplicada ? `Guía ${editar.guia} corregida · regla del contrato aplicada de nuevo: ${REGLA[r.regla_peso][1].toLowerCase()}, ${fmtKg(r.kg_contrato)} kg`
        : adj ? `Guía ${editar.guia} corregida · ${adj} respaldo(s) adjuntado(s)` : `Guía ${editar.guia} corregida`);
      setEditar(null); setEForm(null);
      load();
    } catch (e) { toast(e.message, true); }
  }

  // Descuentos que se van armando dentro del modal de recepción, antes de guardar.
  function agregarDesc() {
    const d = rForm.nuevoDesc;
    if (!(Number(d.valor) > 0) || !d.glosa.trim()) return toast('Indique monto y glosa del descuento', true);
    if (d.tipo === 'pct' && Number(d.valor) > 100) return toast('El porcentaje no puede superar el 100%', true);
    if (d.tipo === 'clp' && !Number.isInteger(Number(d.valor))) return toast('El descuento en pesos debe ser un monto entero', true);
    setRForm({
      ...rForm,
      descuentos: [...rForm.descuentos, { tipo: d.tipo, valor: Number(d.valor), glosa: d.glosa.trim() }],
      nuevoDesc: { tipo: 'kg', valor: '', glosa: '' },
    });
  }

  // Descuento aplicado sobre una guía que ya está recepcionada. El servidor
  // revaloriza y devuelve la guía completa, así que el detalle se refresca solo.
  async function agregarDescGuia() {
    if (!(Number(dForm.valor) > 0) || !dForm.glosa.trim()) return toast('Indique monto y glosa del descuento', true);
    if (dForm.tipo === 'pct' && Number(dForm.valor) > 100) return toast('El porcentaje no puede superar el 100%', true);
    if (dForm.tipo === 'clp' && !Number.isInteger(Number(dForm.valor))) return toast('El descuento en pesos debe ser un monto entero', true);
    try {
      const r = await api(`/despachos/${detalle.id}/descuentos`, { method: 'POST', body: {
        tipo: dForm.tipo, valor: Number(dForm.valor), glosa: dForm.glosa.trim() } });
      setDetalle(r);
      setDForm({ tipo: 'kg', valor: '', glosa: '' });
      toast('Descuento aplicado · la guía quedó revalorizada');
      load();
    } catch (e) { toast(e.message, true); }
  }

  async function anularGuia() {
    if (!aForm.motivo.trim()) return toast('El motivo de la anulación es obligatorio', true);
    try {
      const r = await api(`/despachos/${anular.id}/anular`, {
        method: 'POST', body: { motivo: aForm.motivo.trim(), reemplazar: aForm.reemplazar },
      });
      toast(r.reemplazo
        ? `${anular.guia} anulada y reemplazada por ${r.reemplazo.guia}`
        : `${anular.guia} anulada`);
      setAnular(null); setAForm({ motivo: '', reemplazar: false });
      load();
    } catch (e) { toast(e.message, true); }
  }

  function abrirDetalle(d) {
    setDetalle(d);
    setEvidencia(null);
    if (d.fotos > 0) {
      api(`/despachos/${d.id}/evidencia`).then((r) => setEvidencia(r.archivos)).catch(() => setEvidencia([]));
    } else {
      setEvidencia([]);
    }
  }

  const enTransito = rows.filter((d) => d.estado === 'en_transito').length;
  const observados = rows.filter((d) => d.estado === 'observado').length;
  const trasTransito = traslados.filter((t) => t.estado === 'en_transito').length;
  const certificados = traslados.filter((t) => t.cert_folio);

  return (
    <div>
      <PageHead title="Despachos y recepciones"
        sub="La cadena completa del material: pesaje en patio MEL, recepción y clasificación en La Negra, traslado a Lampa y certificado de disposición final.">
        <button className="btn" title="Descargar en Excel todas las guías y traslados de un rango de fechas"
          onClick={() => setResp({ desde: maestros?.periodo?.desde ?? `${hoyISO().slice(0, 8)}01`, hasta: maestros?.periodo?.hasta ?? hoyISO() })}>⇩ Respaldo (Excel)</button>
        {puedeCrear && <button className="btn primary" onClick={() => setNuevo(true)}>+ Registrar despacho</button>}
        {puedeTras && <button className="btn" onClick={() => setNuevoTras(true)}>+ Traslado a Lampa</button>}
      </PageHead>

      {(() => {
        // Acumulado del período del estado de pago en curso (21 → 20), igual
        // que el panel; si los maestros aún no llegaron, el mes calendario.
        const p = maestros?.periodo;
        const enPeriodo = (f) => (p ? f >= p.desde && f <= p.hasta : (f || '').startsWith(new Date().toISOString().slice(0, 7)));
        const dMes = rows.filter((d) => d.estado !== 'anulado' && d.estado !== 'pendiente_guia' && enPeriodo(d.fecha));
        const tMes = traslados.filter((t) => enPeriodo(t.fecha));
        const per = fmtPeriodo(p);
        return (
          <div className="flow-mini" aria-label="Resumen del flujo del período" title={per ? `${per.titulo} · ${per.rango}` : undefined}>
            <span className="fm"><span className="k">Patios · {per ? per.titulo.replace(/^EP /, 'EP ') : 'mes'}</span><span className="v display">{fmtKg(dMes.reduce((a, d) => a + d.kg_origen, 0))} <small>kg</small></span></span>
            <span className="fm-sep">→</span>
            <span className="fm"><span className="k">La Negra</span><span className="v display">{fmtKg(dMes.reduce((a, d) => a + (d.kg_destino ?? 0), 0))} <small>kg</small></span></span>
            <span className="fm-sep">→</span>
            <span className="fm"><span className="k">Lampa</span><span className="v display">{fmtKg(tMes.reduce((a, t) => a + (t.kg_lampa ?? 0), 0))} <small>kg</small></span></span>
            <span className="fm" style={{ marginLeft: 'auto' }}><span className="k">Certificados</span><span className="v display">{tMes.filter((t) => t.cert_folio).length}</span></span>
          </div>
        );
      })()}

      <Tabs active={tab} onChange={setTab} tabs={[
        ['d1', 'Guías de despacho', enTransito + observados],
        ['d2', 'Recepción en La Negra', enTransito],
        ['d3', 'La Negra → Lampa', trasTransito],
        ['d4', 'Certificados disposición final'],
      ]} />

      {tab === 'd1' && (() => {
        const anuladas = rows.filter((d) => d.estado === 'anulado').length;
        const FILTROS = [
          ['todas', 'Todas', rows.length],
          ...(rows.some((d) => d.estado === 'pendiente_guia')
            ? [['pendiente_guia', 'Pendiente guía', rows.filter((d) => d.estado === 'pendiente_guia').length]] : []),
          ['en_transito', 'En tránsito', enTransito],
          ['observado', 'Con diferencia', observados],
          ['recepcionado', 'Recepcionadas', rows.filter((d) => d.estado === 'recepcionado').length],
          ...(anuladas ? [['anulado', 'Anuladas', anuladas]] : []),
        ];
        const visibles = (filtro === 'todas' ? rows : rows.filter((d) => d.estado === filtro))
          .filter((d) => coincide(busca, d.guia, d.guia_mel, d.ticket_numero, d.vale_numero, d.componente_codigo));
        // Componentes obsoletos que viajaron con la misma guía de MEL: una sola
        // fila («guía madre») que se abre. Las anuladas quedan sueltas.
        const esComponente = (d) => !!d.componente_id && d.estado !== 'anulado';
        const items = agruparPorGuia(visibles, esComponente);
        const suma = (f, k) => f.reduce((a, d) => a + Number(d[k] ?? 0), 0);
        // El mismo N° de guía MEL cargado como despacho normal y, además, como
        // componentes: si es la misma carga, sus kilos están dos veces. Se avisa
        // en ambos lados para que alguien lo revise antes del estado de pago.
        const normalesDe = new Map(), componentesDe = new Map();
        for (const x of rows) {
          if (!x.guia_mel || x.estado === 'anulado') continue;
          const k = String(x.guia_mel).trim();
          const m = x.componente_id ? componentesDe : normalesDe;
          m.set(k, [...(m.get(k) ?? []), x]);
        }
        const DOBLE = 'Si es la misma carga, sus kilos están dos veces: revise y anule el registro que sobre.';
        const avisoDoble = (d) => {
          const k = d.guia_mel && d.estado !== 'anulado' ? String(d.guia_mel).trim() : null;
          const otros = k ? (d.componente_id ? normalesDe : componentesDe).get(k) : null;
          if (!otros?.length) return null;
          return (
            <small style={{ display: 'block', color: 'var(--warn-tx)', fontWeight: 600 }}
              title={d.componente_id
                ? `El mismo N° de guía MEL está registrado también como despacho normal: ${otros.map((o) => `${o.guia}, ${fmtKg(o.kg_origen)} kg`).join(' · ')}. ${DOBLE}`
                : `El mismo N° de guía MEL está registrado también como ${otros.length} componente(s) obsoleto(s), ${fmtKg(suma(otros, 'kg_origen'))} kg en total. ${DOBLE}`}>
              ⚠ También {d.componente_id ? `en ${otros.map((o) => o.guia).join(', ')}` : `como ${otros.length} componente${otros.length === 1 ? '' : 's'}`}</small>
          );
        };

        const filaGrupo = ({ guia_mel, filas: f }) => {
          const abierto = abiertos.has(guia_mel);
          const unico = (k) => { const s = new Set(f.map((d) => d[k] ?? null)); return s.size === 1 ? [...s][0] : null; };
          const fechas = f.map((d) => d.fecha).sort();
          const recibidas = f.filter((d) => d.kg_destino != null);
          const estados = [...new Set(f.map((d) => d.estado))];
          const ep = unico('ep_folio');
          const otros = normalesDe.get(guia_mel) ?? [];
          return (
            <tr key={`g-${guia_mel}`} className="grupo" aria-expanded={abierto} onClick={() => alternarGuia(guia_mel)}
              title={abierto ? 'Ocultar los componentes de esta guía' : 'Ver los componentes que vienen en esta guía'}>
              <td colSpan="2">
                <span className="flecha" aria-hidden="true">{abierto ? '▾' : '▸'}</span>
                <b>Guía MEL <span className="mono">{guia_mel}</span></b>
                <small className="sub">
                  {f.length} componentes · {fechas[0] === fechas[fechas.length - 1] ? fechas[0] : `${fechas[0]} a ${fechas[fechas.length - 1]}`}
                </small>
                {otros.length > 0 && (
                  <small className="sub" style={{ color: 'var(--warn-tx)', fontWeight: 600 }}
                    title={`El mismo N° de guía MEL está registrado también como despacho normal: ${otros.map((o) => `${o.guia}, ${fmtKg(o.kg_origen)} kg`).join(' · ')}. ${DOBLE}`}>
                    ⚠ También en {otros.map((o) => o.guia).join(', ')}</small>
                )}
              </td>
              <td>{unico('patio') ?? '—'}</td>
              <td>{unico('categoria') ?? 'Varias'}</td>
              <td className="num"><b>{fmtKg(suma(f, 'kg_origen'))}</b></td>
              <td className="num">
                <b>{recibidas.length ? fmtKg(suma(recibidas, 'kg_destino')) : '—'}</b>
                {recibidas.length > 0 && recibidas.length < f.length && (
                  <><br /><small style={{ color: 'var(--muted)' }}>{recibidas.length} de {f.length} recibidos</small></>
                )}
              </td>
              <td className="num" style={{ whiteSpace: 'nowrap' }}><b>{f.some((d) => d.valor != null) ? fmtCLP(suma(f, 'valor')) : '—'}</b></td>
              <td>
                {estados.length === 1
                  ? <Chip tone={CHIP[estados[0]][0]}>{CHIP[estados[0]][1]}</Chip>
                  : estados.map((e) => (
                    <small key={e} style={{ display: 'block', whiteSpace: 'nowrap' }}>
                      {f.filter((d) => d.estado === e).length} · {CHIP[e][1].toLowerCase()}</small>
                  ))}
                {ep && <><br /><small className="mono" style={{ color: 'var(--muted)' }} title="Estado de pago que incluye esta guía">en {ep}</small></>}
              </td>
              <td className="num acc">
                <Acciones columnas="60px 126px" filas={[[
                  <button className="btn sm" onClick={(e) => { e.stopPropagation(); alternarGuia(guia_mel); }}>
                    {abierto ? 'Ocultar componentes' : `Ver ${f.length} componentes`}</button>,
                ]]} />
              </td>
            </tr>
          );
        };

        // `hija`: la fila va dentro de una guía madre abierta, que ya dice el
        // N° de guía MEL y que son componentes obsoletos.
        const filaGuia = (d, hija = false) => (
              <tr key={d.id} className={[d.estado === 'anulado' && 'anulada', d.componente_id && 'desde-obs', hija && 'hija'].filter(Boolean).join(' ') || undefined}>
                <td>
                  <span className="mono">{d.guia}</span>
                  {!hija && d.guia_mel && <><br /><small style={{ color: 'var(--muted)' }}>MEL N° {d.guia_mel}</small></>}
                  {!hija && d.componente_id && (
                    <><br /><span className="tag-obs" title="Obsoleto no vendido, derivado a chatarra">Obsoleto</span></>
                  )}
                  {!hija && avisoDoble(d)}
                </td>
                <td>
                  <span className="mono">{d.fecha}</span>
                  {d.fotos > 0 && (
                    <><br /><small style={{ color: 'var(--muted)', whiteSpace: 'nowrap' }}
                      title={`${d.fotos} respaldo(s) adjunto(s): ábralos en «Detalle»`}>{d.fotos} respaldo{d.fotos === 1 ? '' : 's'}</small></>
                  )}
                </td>
                <td>{d.patio}</td>
                <td>
                  {d.categoria}{d.categoria_final && <span style={{ color: 'var(--warn-tx)' }}> → {d.categoria_final}</span>}
                  {/* Componente obsoleto del que nace el despacho: su SKU y su nombre. */}
                  {d.componente_codigo && (
                    <><br /><small className="mono" style={{ whiteSpace: 'nowrap' }} title="SKU del componente obsoleto">SKU {d.componente_codigo}</small></>
                  )}
                  {d.componente_id && d.componente_nombre && (
                    <small className="dos-lineas llena" title={d.componente_nombre}>{d.componente_nombre}</small>
                  )}
                </td>
                <td className="num">{fmtKg(d.kg_origen)}</td>
                <td className="num">
                  {d.kg_destino != null ? fmtKg(d.kg_destino) : '—'}
                  {/* Qué peso se valoriza cuando los dos pesajes difieren. */}
                  {d.regla_peso && REGLA[d.regla_peso] && (
                    <><br /><small title={REGLA[d.regla_peso][2]}
                      style={{ color: d.regla_peso === 'pendiente' ? 'var(--warn-tx)' : 'var(--muted)' }}>
                      {REGLA[d.regla_peso][1].toLowerCase()}{d.regla_peso === 'acuerdo' || d.kg_descontados > 0 ? ` · ${fmtKg(d.kg_contrato)} kg` : ''}
                    </small></>
                  )}
                  {/* Madera, pallets: se restan del pesaje de La Negra y no se valorizan. */}
                  {d.kg_destino != null && d.kg_descontados > 0 && (
                    <><br /><small style={{ color: 'var(--muted)' }}
                      title="Kilos que no son material (madera, pallets): se restan del pesaje de La Negra y no se valorizan">
                      −{fmtKg(d.kg_descontados)}{' '}kg{' '}desc.</small></>
                  )}
                </td>
                <td className="num">
                  {fmtCLP(d.valor)}
                  {d.descuentos?.length > 0 && (
                    <><br /><small style={{ color: 'var(--bad-tx)' }}>{d.descuentos.length} descuento(s)</small></>
                  )}
                </td>
                <td><Chip tone={CHIP[d.estado][0]}>{CHIP[d.estado][1]}</Chip>{d.ep_folio && <><br /><small className="mono" style={{ color: 'var(--muted)' }} title="Estado de pago que incluye esta guía">en {d.ep_folio}</small></>}</td>
                <td className="num acc">
                  {(() => {
                    const detalle = <button className="btn sm" onClick={() => abrirDetalle(d)}>Detalle</button>;
                    const recepcionar = d.estado === 'en_transito' && puedeRecep && (
                      <button className="btn sm primary" onClick={() => {
                        setRecep(d);
                        // El peso parte VACÍO: la recepción es una declaración
                        // independiente, no la confirmación de lo que dijo MEL.
                        // La alternativa del contrato sí llega preseleccionada con
                        // lo que declaró el patio, para confirmarla o corregirla.
                        setRForm({ ...recepVacia(), con_madera: d.con_madera ?? true });
                      }}>Recepcionar</button>
                    );
                    const resolver = d.estado === 'observado' && puedeAjustar && (
                      <button className="btn sm" onClick={() => abrirResolver(d)}>Resolver</button>
                    );
                    // Una recepción ya validada con diferencia de pesaje se puede
                    // ajustar a mano (ITO de MEL o auditor de Lampa), con justificación.
                    const ajustar = fn.regla_peso && puedeAjustar && d.estado === 'recepcionado' && !d.ep_folio
                      && d.kg_destino != null && Number(d.kg_destino) !== Number(d.kg_origen) && (
                      <button className="btn sm" onClick={() => abrirResolver(d)}
                        title="Fijar a mano el peso que rige entre el de MEL y el de La Negra, con justificación">Ajustar diferencia</button>
                    );
                    const completar = puedeEditar && d.estado === 'pendiente_guia' && (
                      <button className="btn sm primary" onClick={() => abrirEditar(d, true)}
                        title="Ingresar la guía MEL, el pesaje y los respaldos para que salga a La Negra">Completar guía</button>
                    );
                    // Corrección de datos de digitación, mientras la guía no esté en un EP.
                    const editar = puedeEditar && !['anulado', 'pendiente_guia'].includes(d.estado) && !d.ep_folio && (
                      <button className="btn sm" onClick={() => abrirEditar(d)}>Editar</button>
                    );
                    // La recepción ya aceptada se corrige con motivo; la hace el
                    // ITO, no quien la digitó.
                    const corregir = puedeResolver && ['recepcionado', 'observado'].includes(d.estado) && !d.ep_folio && (
                      <button className="btn sm" onClick={() => abrirCorregir(d)}
                        title="Corregir los kilos, el pesaje o los descuentos de la recepción">Corregir recepción</button>
                    );
                    // Una guía no se borra: se anula con motivo y queda en el libro.
                    const anular = fn.anulacion && d.estado !== 'anulado' && !d.ep_folio && puedeAnular && (
                      <button className="btn sm danger" onClick={() => { setAnular(d); setAForm({ motivo: '', reemplazar: false }); }}>Anular</button>
                    );
                    // Columna derecha de la primera fila: la acción que hace
                    // avanzar la guía en el estado en que está.
                    const principal = completar || recepcionar || resolver || corregir;
                    return (
                      <Acciones columnas="60px 126px" filas={[
                        [detalle, principal],
                        [editar, anular],
                        [null, principal !== corregir && corregir],
                        [null, ajustar],
                      ]} />
                    );
                  })()}
                </td>
              </tr>
        );

        return (
        <div className="card">
          <div className="card-h">
            <div className="filtros">
              {FILTROS.map(([id, label, n]) => (
                <button key={id} className={`fchip ${filtro === id ? 'on' : ''}`} onClick={() => setFiltro(id)}>
                  {label} <i>{n}</i>
                </button>
              ))}
            </div>
            {buscador('Buscar guía, código, ticket o SKU')}
            <small>{visibles.length} de {rows.length} guía(s)</small>
          </div>
          <div className="tbl-wrap"><table className="densa cabecera-libre guias">
          <thead><tr><th title="Código interno">Código</th><th>Fecha</th><th>Patio</th><th>Categoría</th><th className="num">Kg MEL</th><th className="num">Kg La Negra</th><th className="num">Valor</th><th title="Estado de la guía y, si ya está en uno, el estado de pago que la incluye">Estado</th><th className="acc"></th></tr></thead>
          <tbody>
            {items.flatMap((it) => (it.filas
              ? [filaGrupo(it), ...(abiertos.has(it.guia_mel) ? it.filas.map((d) => filaGuia(d, true)) : [])]
              : [filaGuia(it.d)]))}
          </tbody>
        </table></div>
          {visibles.length === 0 && (
            <Empty title={filtro === 'todas' ? 'Sin despachos registrados' : 'Nada con ese filtro'}>
              {filtro === 'todas'
                ? 'El primer despacho desde patios MEL aparecerá aquí con su guía foliada.'
                : 'Ninguna guía está en ese estado ahora mismo.'}
            </Empty>
          )}
        </div>
        );
      })()}

      {tab === 'd2' && (() => {
        const deGuia = (d) => coincide(busca, d.guia, d.guia_mel, d.ticket_numero, d.vale_numero);
        const porValidar = rows.filter((d) => d.estado === 'en_transito' && deGuia(d));
        const validadas = rows.filter((d) => d.kg_destino != null && deGuia(d));
        return (
          <>
            <div className="card" style={{ marginBottom: 16 }}>
              <div className="card-h">
                <h3>Guías por validar</h3>
                {buscador('Buscar por N° de guía MEL, código interno o ticket')}
                <small>{porValidar.length ? `${porValidar.length} camión(es) por pesar en La Negra` : 'nada pendiente'}</small>
              </div>
              {porValidar.length === 0 ? (
                <Empty title="No hay guías esperando recepción">
                  Cuando MEL despache material, cada guía aparecerá aquí para que registre el peso de su báscula.
                </Empty>
              ) : (
                <div className="tbl-wrap"><table>
                  <thead><tr><th>Código interno</th><th>Fecha</th><th>Patio</th><th>Categoría</th><th className="num">Kg declarados por MEL</th><th className="num acc">Pesaje</th></tr></thead>
                  <tbody>
                    {porValidar.map((d) => (
                      <tr key={d.id}>
                        <td>
                          <span className="mono">{d.guia}</span>
                          {d.guia_mel && <><br /><small style={{ color: 'var(--muted)' }}>MEL N° {d.guia_mel}</small></>}
                        </td>
                        <td className="mono">{d.fecha}</td>
                        <td>{d.patio}</td>
                        <td>{d.categoria}</td>
                        <td className="num">{fmtKg(d.kg_origen)}</td>
                        <td className="num acc">
                          {puedeRecep ? (
                            <button className="btn sm primary" onClick={() => {
                              setRecep(d);
                              setRForm(recepVacia());
                            }}>Registrar pesaje</button>
                          ) : <Chip tone="info">En tránsito</Chip>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table></div>
              )}
            </div>

            <div className="card">
              <div className="card-h"><h3>Recepciones validadas</h3><small>registro de los pesajes ya declarados</small></div>
              <div className="tbl-wrap"><table>
                <thead><tr><th>Código interno</th><th>Recepción</th><th className="num">Kg MEL</th><th className="num">Kg La Negra</th><th className="num">Diferencia</th>
                  {fn.regla_peso && <th className="num" title="Peso que se valoriza según la regla del contrato">Rige</th>}
                  <th>Clasificación</th><th>Validación</th><th>Observación</th></tr></thead>
                <tbody>
                  {validadas.map((d) => (
                    <tr key={d.id}>
                      <td>
                        <span className="mono">{d.guia}</span>
                        {d.guia_mel && <><br /><small style={{ color: 'var(--muted)' }}>MEL N° {d.guia_mel}</small></>}
                      </td>
                      <td>
                        {/* La fecha digitada del ticket manda; la marca del sistema queda como respaldo. */}
                        {d.fecha_recepcion
                          ? <><span className="mono">{d.fecha_recepcion}</span><br /><small style={{ color: 'var(--muted)' }}>registrada {d.recepcionado_el}</small></>
                          : d.recepcionado_el}
                      </td>
                      <td className="num">{fmtKg(d.kg_origen)}</td>
                      <td className="num" style={{ whiteSpace: 'nowrap' }}>
                        {fmtKg(d.kg_destino)}
                        {d.kg_descontados > 0 && (
                          <><br /><small style={{ color: 'var(--muted)' }}
                            title="Kilos que no son material (madera, pallets): se restan del pesaje de La Negra y no se valorizan">
                            −{fmtKg(d.kg_descontados)} = {fmtKg(d.kg_destino - d.kg_descontados)}</small></>
                        )}
                      </td>
                      <td className="num" style={Math.abs(d.dif_pct) > (tol?.mel ?? 2) ? { color: 'var(--bad-tx)', fontWeight: 700 } : {}}>{d.dif_pct?.toFixed(2)} %</td>
                      {fn.regla_peso && (
                        <td className="num" title={d.regla_peso ? REGLA[d.regla_peso]?.[2] : 'Recepción ya incluida en un estado de pago antes de la regla: se valorizó el peso de La Negra'}>
                          {d.regla_peso && REGLA[d.regla_peso]
                            ? <><Chip tone={REGLA[d.regla_peso][0]}>{REGLA[d.regla_peso][1]}</Chip><br /><small className="mono">{fmtKg(d.kg_contrato)} kg</small></>
                            : <small style={{ color: 'var(--muted)' }}>La Negra</small>}
                        </td>
                      )}
                      <td>{d.categoria_final ? <Chip tone="warn">Reclasificado · {d.categoria_final}</Chip> : d.categoria}</td>
                      <td><Chip tone={d.estado === 'observado' ? 'warn' : 'ok'}>{d.estado === 'observado' ? 'Observada' : 'Validada'}</Chip></td>
                      <td style={{ color: 'var(--ink-2)', maxWidth: 240 }}>{d.obs_recepcion || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table></div>
              {validadas.length === 0 && <Empty title="Sin recepciones">Los pesajes validados en La Negra aparecerán aquí con su diferencia.</Empty>}
            </div>
          </>
        );
      })()}

      {tab === 'd3' && (() => {
        const visibles = traslados.filter((t) => coincide(busca, t.guia, t.cert_folio));
        return (
        <div className="card">
          <div className="card-h">
            <h3>Traslados La Negra → Lampa</h3>
            {buscador('Buscar por N° de guía GT o certificado')}
            <small>{clave(busca) ? `${visibles.length} de ${traslados.length}` : `${traslados.length}`} traslado(s)</small>
          </div>
          <div className="tbl-wrap"><table>
          <thead><tr><th>Guía traslado</th><th>Fecha</th><th>Categoría</th><th className="num">Kg despachados</th><th className="num">Kg Lampa</th><th>Estado</th><th>Certificado</th><th></th></tr></thead>
          <tbody>
            {visibles.map((t) => (
              <tr key={t.id}>
                <td className="mono">{t.guia}</td><td className="mono">{t.fecha}</td><td>{t.categoria}</td>
                <td className="num">{fmtKg(t.kg)}</td>
                <td className="num">
                  {t.kg_lampa != null ? fmtKg(t.kg_lampa) : '—'}
                  {t.fecha_recepcion && <><br /><small className="mono" style={{ color: 'var(--muted)' }} title="Fecha de recepción en Lampa">{t.fecha_recepcion}</small></>}
                </td>
                <td><Chip tone={t.estado === 'recepcionado' ? 'ok' : 'info'}>{t.estado === 'recepcionado' ? 'Recepcionado' : 'En tránsito'}</Chip></td>
                <td className="mono">{t.cert_folio || '—'}</td>
                <td className="num">
                  {t.estado === 'en_transito' && puedeRecepTras && (
                    <button className="btn sm primary" onClick={() => { setRecepTras(t); setLampa({ valor: '', unidad: unidadGuardada(), fecha: hoyISO() }); setCdfFile([]); }}>Recepcionar en Lampa</button>
                  )}
                  {t.estado === 'recepcionado' && t.cert_fotos > 0 && (
                    <button className="btn sm" onClick={() => abrirCdf(t)}>Ver CDF</button>
                  )}{' '}
                  {t.estado === 'recepcionado' && puedeRecepTras && (
                    <button className="btn sm" onClick={() => { setAdjCdf(t); setCdfFile([]); }}
                      title="Adjuntar el documento firmado del certificado">
                      {t.cert_fotos > 0 ? 'Agregar documento' : 'Adjuntar CDF'}
                    </button>
                  )}{' '}
                  {puedeCorrTras && (
                    <button className="btn sm" title="Corregir kilos o categoría mal ingresados"
                      onClick={() => setCorrTras({
                        t, categoria_id: t.categoria_id, kg: String(t.kg), unidad: 'kg',
                        kg_lampa: t.kg_lampa != null ? String(t.kg_lampa) : '', unidad_lampa: 'kg', motivo: '',
                        fecha_recepcion: t.fecha_recepcion ?? '',
                      })}>Corregir</button>
                  )}{' '}
                  <BotonDocs hito="traslado" refId={t.id} />
                </td>
              </tr>
            ))}
          </tbody>
        </table></div>
          {traslados.length === 0 && <Empty title="Sin traslados a Lampa">El vendor consolida el material en La Negra y lo re-despacha a Lampa con guía GT.</Empty>}
          {traslados.length > 0 && visibles.length === 0 && (
            <Empty title="Sin resultados">Ningún traslado coincide con «{busca.trim()}». Busque por el N° de la guía GT o del certificado.</Empty>
          )}
        </div>
        );
      })()}

      {tab === 'd4' && (() => {
        const visibles = certificados.filter((t) => coincide(busca, t.cert_folio, t.guia));
        return (
        <div className="card">
          <div className="card-h">
            <h3>Certificados de disposición final</h3>
            {buscador('Buscar por N° de certificado o guía GT')}
            <small>{clave(busca) ? `${visibles.length} de ${certificados.length}` : `${certificados.length}`} certificado(s)</small>
          </div>
          <div className="tbl-wrap"><table>
          <thead><tr><th>Certificado</th><th>Guía traslado</th><th>Categoría</th><th className="num">Kg certificados</th><th>Recepción en Lampa</th><th>Documento</th></tr></thead>
          <tbody>
            {visibles.map((t) => (
              <tr key={t.id}>
                <td className="mono">{t.cert_folio}</td>
                <td className="mono">{t.guia}</td>
                <td>{t.categoria}</td>
                <td className="num">{fmtKg(t.kg_lampa)}</td>
                <td>{t.fecha_recepcion
                  ? <><span className="mono">{t.fecha_recepcion}</span><br /><small style={{ color: 'var(--muted)' }}>emitido {t.recepcionado_el}</small></>
                  : t.recepcionado_el}</td>
                <td>{t.cert_fotos > 0
                  ? <button className="btn sm" onClick={() => abrirCdf(t)}>Ver documento</button>
                  : puedeRecepTras
                    ? <button className="btn sm primary" onClick={() => { setAdjCdf(t); setCdfFile([]); }}>Adjuntar documento</button>
                    : <span style={{ color: 'var(--muted)' }}>Sin adjunto</span>}</td>
              </tr>
            ))}
          </tbody>
        </table></div>
          {certificados.length === 0 && <Empty title="Sin certificados emitidos">Cada recepción en Lampa emite automáticamente su certificado de disposición final foliado.</Empty>}
          {certificados.length > 0 && visibles.length === 0 && (
            <Empty title="Sin resultados">Ningún certificado coincide con «{busca.trim()}». Busque por el N° del certificado o de la guía GT.</Empty>
          )}
        </div>
        );
      })()}

      {/* ---- modales ---- */}
      <Modal open={!!resp} title="Respaldo de movimientos en Excel" onClose={() => setResp(null)}
        footer={<>
          <button className="btn" onClick={() => setResp(null)}>Cancelar</button>
          <button className="btn primary" disabled={bajando} onClick={async () => {
            if (!resp.desde || !resp.hasta || resp.desde > resp.hasta) return toast('Revise las fechas: «desde» no puede ser posterior a «hasta»', true);
            setBajando(true);
            try {
              await descargar(`/movimientos/excel?desde=${resp.desde}&hasta=${resp.hasta}`, `movimientos-${resp.desde}-a-${resp.hasta}.xlsx`);
              setResp(null);
            } catch (e) { toast(e.message, true); } finally { setBajando(false); }
          }}>{bajando ? 'Preparando…' : 'Descargar'}</button>
        </>}>
        {resp && (
          <>
            <p style={{ marginTop: 0, color: 'var(--ink-2)' }}>
              Baja todas las guías de despacho con fecha dentro del rango, estén o no en un estado de pago, con sus pesajes,
              precio, dólar, monto y descuentos, y los traslados a Lampa. Las guías anuladas se listan, pero no suman.
            </p>
            <div className="filtros" style={{ marginBottom: 12 }}>
              {maestros?.periodo && (
                <button className="fchip" onClick={() => setResp({ desde: maestros.periodo.desde, hasta: maestros.periodo.hasta })}>Período del EP en curso</button>
              )}
              {maestros?.periodo && (() => {
                // El período recién cerrado: las mismas fechas, un mes antes.
                const mesAntes = (iso) => {
                  const [y, m, d] = iso.split('-').map(Number);
                  const f = new Date(Date.UTC(y, m - 2, d));
                  return f.toISOString().slice(0, 10);
                };
                return (
                  <button className="fchip" onClick={() => setResp({ desde: mesAntes(maestros.periodo.desde), hasta: mesAntes(maestros.periodo.hasta) })}>Período anterior</button>
                );
              })()}
              <button className="fchip" onClick={() => setResp({ desde: `${hoyISO().slice(0, 8)}01`, hasta: hoyISO() })}>Este mes</button>
              <button className="fchip" onClick={() => setResp({ desde: `${hoyISO().slice(0, 4)}-01-01`, hasta: hoyISO() })}>Todo el año</button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <Field label="Desde"><DateField value={resp.desde} onChange={(e) => setResp({ ...resp, desde: e.target.value })} /></Field>
              <Field label="Hasta"><DateField value={resp.hasta} onChange={(e) => setResp({ ...resp, hasta: e.target.value })} /></Field>
            </div>
          </>
        )}
      </Modal>

      <Modal open={!!detalle} title={detalle && `Código interno ${detalle.guia}`} onClose={() => setDetalle(null)}
        footer={<>
          <BotonDocs hito="despacho" refId={detalle?.id} className="btn" />
          <button className="btn" onClick={() => setDetalle(null)}>Cerrar</button>
        </>}>
        {detalle && (
          <>
            <div className="grid g2" style={{ gap: 10, marginBottom: 4 }}>
              <div><small style={{ color: 'var(--muted)' }}>Guía de despacho MEL</small><br />
                <b className="mono">{detalle.guia_mel ? `N° ${detalle.guia_mel}` : 'sin número registrado'}</b></div>
              <div><small style={{ color: 'var(--muted)' }}>Fecha del despacho</small><br /><b className="mono">{detalle.fecha}</b></div>
              <div><small style={{ color: 'var(--muted)' }}>Patio de origen</small><br /><b>{detalle.patio} · {detalle.patio_nombre}</b></div>
              <div><small style={{ color: 'var(--muted)' }}>Categoría</small><br />
                <b>{detalle.categoria}</b>{detalle.categoria_final && <span style={{ color: 'var(--warn-tx)' }}> → {detalle.categoria_final}</span>}</div>
              <div><small style={{ color: 'var(--muted)' }}>Pesaje MEL</small><br /><b>{fmtKg(detalle.kg_origen)} kg</b>
                {detalle.tara_origen_kg != null && <><br /><small style={{ color: 'var(--muted)' }}>Tara {fmtKg(detalle.tara_origen_kg)} · bruto {fmtKg(detalle.bruto_origen_kg)} kg</small></>}</div>
              <div><small style={{ color: 'var(--muted)' }}>Pesaje La Negra</small><br />
                <b>{detalle.kg_destino != null ? `${fmtKg(detalle.kg_destino)} kg` : 'pendiente'}</b>
                {detalle.dif_pct != null && <span style={{ color: Math.abs(detalle.dif_pct) > (tol?.mel ?? 2) ? 'var(--bad-tx)' : 'var(--muted)', fontSize: 12 }}> ({detalle.dif_pct.toFixed(2)}%)</span>}
                {detalle.kg_destino != null && detalle.kg_descontados > 0 && (
                  <><br /><small style={{ color: 'var(--muted)' }}>menos {fmtKg(detalle.kg_descontados)} kg descontados (madera u otros) = {fmtKg(detalle.kg_destino - detalle.kg_descontados)} kg</small></>
                )}
                {detalle.fecha_recepcion && <><br /><small style={{ color: 'var(--muted)' }}>recibida el {detalle.fecha_recepcion}</small></>}</div>
              {detalle.regla_peso && REGLA[detalle.regla_peso] && (
                <div title={REGLA[detalle.regla_peso][2]}><small style={{ color: 'var(--muted)' }}>Peso que rige (contrato)</small><br />
                  <b>{fmtKg(detalle.kg_contrato)} kg</b>
                  <span style={{ color: 'var(--muted)', fontSize: 12 }}> · {REGLA[detalle.regla_peso][1].toLowerCase()}</span></div>
              )}
              <div><small style={{ color: 'var(--muted)' }}>Precio congelado</small><br />
                <b>{detalle.precio_usd_tm != null ? `USD ${usd(detalle.precio_usd_tm)}/TM`
                  : detalle.precio_usd != null ? `USD ${detalle.precio_usd}/kg`
                  : detalle.precio_kg != null ? `$ ${usd(detalle.precio_kg)}/kg` : '—'}</b>
                {detalle.con_madera != null && (
                  <span style={{ color: 'var(--muted)', fontSize: 12 }}>
                    {' '}· {detalle.con_madera ? 'con madera (alt. B)' : 'sin madera (alt. A)'}</span>
                )}
                {detalle.dolar != null && <span style={{ color: 'var(--muted)', fontSize: 12 }}> · dólar $ {usd(detalle.dolar)}</span>}
                {detalle.precio_usd_tm != null && detalle.dolar != null && (
                  <span style={{ color: 'var(--muted)', fontSize: 12 }}> · $ {usd(Math.round(detalle.precio_usd_tm * detalle.dolar / 10) / 100)}/kg</span>
                )}</div>
              <div><small style={{ color: 'var(--muted)' }}>Valorización</small><br /><b>{fmtCLP(detalle.valor)}</b>
                {detalle.valor_usd != null && <span style={{ color: 'var(--muted)', fontSize: 12 }}> · USD {usd(detalle.valor_usd)}</span>}</div>
            </div>

            {(detalle.transportista || detalle.patente_tracto) && (
              <>
                <div className="ev-tit">Transporte</div>
                <div className="grid g2" style={{ gap: 10, marginBottom: 4 }}>
                  <div><small style={{ color: 'var(--muted)' }}>Transportista</small><br /><b>{detalle.transportista || '—'}</b></div>
                  <div><small style={{ color: 'var(--muted)' }}>RUT</small><br /><b className="mono">{detalle.transportista_rut || '—'}</b></div>
                  <div><small style={{ color: 'var(--muted)' }}>Patente tracto</small><br /><b className="mono">{detalle.patente_tracto || '—'}</b></div>
                  <div><small style={{ color: 'var(--muted)' }}>Patente rampla / batea</small><br /><b className="mono">{detalle.patente_rampla || '—'}</b></div>
                </div>
              </>
            )}

            {(detalle.ticket_numero || detalle.vale_numero || detalle.tara_kg != null) && (
              <>
                <div className="ev-tit">Pesaje en La Negra</div>
                <div className="grid g2" style={{ gap: 10, marginBottom: 4 }}>
                  <div><small style={{ color: 'var(--muted)' }}>N° de ticket</small><br /><b className="mono">{detalle.ticket_numero || '—'}</b></div>
                  <div><small style={{ color: 'var(--muted)' }}>N° de vale</small><br /><b className="mono">{detalle.vale_numero || '—'}</b></div>
                  <div><small style={{ color: 'var(--muted)' }}>Tara (camión vacío)</small><br />
                    <b>{detalle.tara_kg != null ? `${fmtKg(detalle.tara_kg)} kg` : '—'}</b></div>
                  <div><small style={{ color: 'var(--muted)' }}>Bruto del ticket</small><br />
                    <b>{detalle.bruto_kg != null ? `${fmtKg(detalle.bruto_kg)} kg` : '—'}</b></div>
                </div>
              </>
            )}

            {/* La sección va siempre, aunque no haya descuentos: si solo
                apareciera cuando ya existe alguno, no habría dónde agregar el
                primero y la función sería invisible. Cuando no se puede, dice
                por qué. */}
            {fn.desc_item && detalle.estado !== 'anulado' && (() => {
              const recibida = ['recepcionado', 'observado'].includes(detalle.estado);
              const abierta = recibida && !detalle.ep_folio && puedeRecep;
              return (
                <>
                  <div className="ev-tit">Descuentos de la carga <small>humedad, material ajeno, mermas</small></div>
                  {detalle.descuentos?.length > 0 ? detalle.descuentos.map((d) => (
                    <div className="pend" key={d.id}>
                      <Chip tone="bad">{descTexto(d)}</Chip>
                      <span>{d.glosa} <small style={{ color: 'var(--muted)' }}>· {d.creado_por}</small></span>
                      {puedeResolver && abierta && (
                        <button className="btn sm danger go" onClick={async () => {
                          try {
                            const r = await api(`/despachos/${detalle.id}/descuentos/${d.id}`, { method: 'DELETE' });
                            toast('Descuento eliminado · la guía quedó revalorizada');
                            setDetalle(r); load();
                          } catch (e) { toast(e.message, true); }
                        }}>Quitar</button>
                      )}
                    </div>
                  )) : (
                    <div style={{ color: 'var(--muted)', fontSize: 13, marginBottom: 8 }}>
                      Esta guía no tiene descuentos aplicados.
                    </div>
                  )}

                  {abierta ? (
                    <>
                      <div className="desc-nuevo">
                        <Select value={dForm.tipo} onChange={(e) => setDForm({ ...dForm, tipo: e.target.value })}>
                          {TIPO_DESC.map(([id, label, u]) => <option key={id} value={id}>{label} ({u})</option>)}
                        </Select>
                        <input type="number" min="0" step={dForm.tipo === 'clp' ? '1' : '0.01'} placeholder="0"
                          value={dForm.valor} onChange={(e) => setDForm({ ...dForm, valor: e.target.value })} />
                        <input placeholder="Motivo del descuento" value={dForm.glosa}
                          onChange={(e) => setDForm({ ...dForm, glosa: e.target.value })} />
                        <button className="btn sm" onClick={agregarDescGuia}>Agregar</button>
                      </div>
                      <small style={{ color: 'var(--muted)', display: 'block', marginBottom: 14 }}>
                        {TIPO_DESC.find(([t]) => t === dForm.tipo)?.[3]} La guía se revaloriza al instante.
                      </small>
                    </>
                  ) : (
                    <div className="audit-note">
                      {!recibida
                        ? <>Los descuentos se aplican <b>al recepcionar en La Negra</b>, o desde aquí una vez
                          recibida la carga. Esta guía todavía va en tránsito.</>
                        : detalle.ep_folio
                        ? <>La guía ya está en el estado de pago <b className="mono">{detalle.ep_folio}</b>: sus
                          descuentos quedaron congelados con él. Sáquela de ese EP para modificarlos.</>
                        : <>Solo La Negra, el ITO o el Coordinador pueden aplicar descuentos.</>}
                    </div>
                  )}
                </>
              );
            })()}

            {detalle.estado === 'anulado' && (
              <div className="aviso bad">
                <b>Guía anulada</b>
                <p>{detalle.motivo_anulacion} — {detalle.anulada_por}, {detalle.anulada_el}.
                {detalle.reemplazada_por && <> Fue reemplazada por otra guía del libro.</>}</p>
              </div>
            )}
            {detalle.observacion && <div className="audit-note">Observación del despacho: {detalle.observacion}</div>}
            {detalle.obs_recepcion && <div className="audit-note">Observación de la recepción: {detalle.obs_recepcion}</div>}
            <div className="ev-tit">Respaldos de la guía</div>
            {evidencia == null && <div className="loading" style={{ padding: '18px 0' }}>Cargando respaldos…</div>}
            {evidencia?.length === 0 && (
              <div style={{ color: 'var(--muted)', fontSize: 13 }}>Esta guía no tiene respaldos adjuntos.</div>
            )}
            {evidencia?.length > 0 && Object.entries(
              evidencia.reduce((acc, a) => { (acc[a.etiqueta] ??= []).push(a.url); return acc; }, {})
            ).map(([etiqueta, urls]) => (
              <div key={etiqueta} style={{ marginBottom: 12 }}>
                <small style={{ display: 'block', color: 'var(--ink-2)', fontWeight: 600, marginBottom: 6 }}>{etiqueta}</small>
                {/* contain, no cover: son documentos y deben verse completos */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(150px,1fr))', gap: 8 }}>
                  {urls.map((u) => (
                    <a key={u} href={u} target="_blank" rel="noreferrer" title="Abrir en tamaño completo">
                      {/\.pdf(\?|$)/i.test(u) ? (
                        <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 6, width: '100%', height: 130, background: 'var(--surface-2)', borderRadius: 8, border: '1px solid var(--line)', color: 'var(--ink-2)', fontSize: 13, fontWeight: 600 }}>
                          <span style={{ fontSize: 26 }}>📄</span>Ver PDF
                        </span>
                      ) : (
                        <img src={u} alt={etiqueta}
                          style={{ width: '100%', height: 130, objectFit: 'contain', background: 'var(--surface-2)', borderRadius: 8, border: '1px solid var(--line)' }} />
                      )}
                    </a>
                  ))}
                </div>
              </div>
            ))}
            {detalle.ep_folio && <div className="audit-note">Incluido en el estado de pago <b>&nbsp;{detalle.ep_folio}</b></div>}
          </>
        )}
      </Modal>

      <Modal open={nuevo} title="Registrar despacho MEL → La Negra" onClose={() => setNuevo(false)}
        footer={<>
          <button className="btn" onClick={() => setNuevo(false)}>Cancelar</button>
          <button className="btn primary" onClick={crearDespacho}>Registrar despacho</button>
        </>}>
        <div className="grid g2" style={{ gap: 0, columnGap: 14 }}>
          <Field label="N° de guía de despacho MEL"
            hint="El número del documento en papel. Se digita: la plataforma no lo lee de la foto.">
            <input value={form.guia_mel} onChange={(e) => setForm({ ...form, guia_mel: e.target.value })} placeholder="458921" />
          </Field>
          <Field label="Fecha del despacho" hint="Se propone hoy; corríjala si la guía es de otro día.">
            <DateField value={form.fecha} onChange={(e) => setForm({ ...form, fecha: e.target.value })} />
          </Field>
        </div>
        <Field label="Patio de origen">
          <Select value={form.patio_id ?? ''} onChange={(e) => setForm({ ...form, patio_id: +e.target.value })}>
            {maestros?.patios.map((p) => <option key={p.id} value={p.id}>{p.codigo} · {p.nombre}</option>)}
          </Select>
        </Field>
        <Field label="Categoría de material">
          <Select value={form.categoria_id ?? ''} onChange={(e) => setForm({ ...form, categoria_id: +e.target.value })}>
            {maestros?.categorias.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
          </Select>
        </Field>
        {/* La alternativa del contrato la declara quien despacha, que es quien ve
            como sale la carga del patio. La Negra la confirma al recibir. */}
        {fn.tm && (
          <AlternativaMadera label="¿La carga lleva madera?"
            hint="Define qué alternativa del contrato se aplica. La Negra la confirma o la corrige al recibir."
            categoria={maestros?.categorias?.find((c) => c.id === form.categoria_id)}
            valor={form.con_madera} onChange={(v) => setForm({ ...form, con_madera: v })} />
        )}
        {/* La báscula pesa el camión cargado y después vacío: el neto SALE de
            esos dos, no se digita. Antes el primer campo decía «peso en báscula»
            y se guardaba como neto, así que quien anotaba el bruto del ticket
            estaba declarando de más sin que nada lo advirtiera. */}
        {fn.tara_origen ? (<>
          <CampoPeso label="Peso bruto · camión cargado en la báscula"
            hint="El pesaje del camión con la carga, tal como sale del ticket."
            valor={form.bruto_origen} unidad={form.unidad}
            onValor={(v) => setForm({ ...form, bruto_origen: v })}
            onUnidad={(u) => setForm({ ...form, unidad: u })} />
          <CampoPeso label="Tara · camión vacío"
            hint="El pesaje del camión sin carga. Si no la tiene, deje el campo vacío."
            valor={form.tara_origen} unidad={form.unidad_tara}
            onValor={(v) => setForm({ ...form, tara_origen: v })}
            onUnidad={(u) => setForm({ ...form, unidad_tara: u })} />
          <Neto bruto={aKg(form.bruto_origen, form.unidad)} tara={aKg(form.tara_origen, form.unidad_tara)} />
        </>) : (
          <CampoPeso label="Peso neto en báscula MEL" valor={form.kg_origen} unidad={form.unidad}
            onValor={(v) => setForm({ ...form, kg_origen: v })}
            onUnidad={(u) => setForm({ ...form, unidad: u })} />
        )}

        {fn.desp_obs && (
          <Field label="Observaciones del despacho"
            hint="Lo que se vio al cargar: material mezclado, carga parcial, cualquier cosa que el receptor deba saber.">
            <textarea rows="2" value={form.observacion}
              onChange={(e) => setForm({ ...form, observacion: e.target.value })}
              placeholder="Carga con presencia de madera en la base." />
          </Field>
        )}

        {fn.transporte && <>
        <div className="ev-tit">Transporte
          <small>Obligatorio en la guía electrónica desde el 1 de noviembre de 2026 (Res. Ex. 154 del SII)</small>
        </div>
        <div className="grid g2" style={{ gap: 0, columnGap: 14 }}>
          <Field label="Transportista">
            <input value={form.transportista} onChange={(e) => setForm({ ...form, transportista: e.target.value })}
              placeholder="Nombre o razón social" />
          </Field>
          <Field label="RUT del transportista">
            <input value={form.transportista_rut} onChange={(e) => setForm({ ...form, transportista_rut: e.target.value })}
              placeholder="76.010.722-0" />
          </Field>
          <Field label="Patente del tracto">
            <input value={form.patente_tracto} onChange={(e) => setForm({ ...form, patente_tracto: e.target.value.toUpperCase() })}
              placeholder="ABCD12" />
          </Field>
          <Field label="Patente de la rampla o batea">
            <input value={form.patente_rampla} onChange={(e) => setForm({ ...form, patente_rampla: e.target.value.toUpperCase() })}
              placeholder="EFGH34" />
          </Field>
        </div>
        </>}

        <div className="ev-tit">Respaldos de la guía <small>JPG, PNG, WebP o PDF · máx. 5 MB · hasta 2 archivos por respaldo</small></div>
        {EVIDENCIA.map(([tipo, etiqueta, ayuda]) => {
          const puestas = form.ev[tipo] ?? [];
          return (
            <Field key={tipo} label={`${etiqueta}${puestas.length ? ` · ${puestas.length}` : ''}`} hint={ayuda}>
              <input type="file" multiple accept="image/jpeg,image/png,image/webp,application/pdf"
                onChange={(e) => {
                  const { buenas, malas } = revisarFotos(Array.from(e.target.files));
                  if (malas.length) toast(malas.join(' · '), true);
                  if (!buenas.length) e.target.value = '';
                  setForm({ ...form, ev: { ...form.ev, [tipo]: buenas.slice(0, 2) } });
                }} />
              {puestas.length > 0 && (
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
                  {puestas.map((f) => (
                    f.type === 'application/pdf'
                      ? <span key={f.name} title={f.name}
                          style={{ display: 'inline-flex', alignItems: 'center', gap: 4, height: 48, padding: '0 8px', fontSize: 12, fontWeight: 600, color: 'var(--ink-2)', background: 'var(--surface-2)', borderRadius: 6, border: '1px solid var(--line)' }}>📄 PDF</span>
                      : <img key={f.name} src={URL.createObjectURL(f)} alt={f.name}
                          style={{ width: 64, height: 48, objectFit: 'cover', borderRadius: 6, border: '1px solid var(--line)' }} />
                  ))}
                </div>
              )}
            </Field>
          );
        })}
        <small style={{ color: 'var(--muted)' }}>Se folia con un código interno automático (CI-####) al registrar. No es la GD del SII: esa es el «N° de guía de despacho MEL».</small>
      </Modal>

      <Modal open={!!recep} title={recep && `Recepcionar ${recep.guia} en La Negra`} onClose={() => setRecep(null)}
        footer={<>
          <button className="btn" onClick={() => setRecep(null)}>Cancelar</button>
          <button className="btn primary" onClick={recepcionar}>Validar recepción</button>
        </>}>
        {recep && (() => {
          // El neto sale del bruto menos la tara, igual que en el despacho.
          const brutoR = aKg(rForm.bruto_destino, rForm.unidad);
          const taraR = aKg(rForm.tara, rForm.unidad_tara);
          const kg = brutoR ? Math.max(brutoR - (taraR || 0), 0) : null;
          const origen = Number(recep.kg_origen);
          // Madera, pallets y otros kilos descontados se restan del pesaje de
          // La Negra antes de compararlo con el de MEL, igual que en el
          // servidor: se compara con y sin ellos, y manda lo que calce mejor.
          const kgDesc = rForm.descuentos.filter((x) => x.tipo === 'kg').reduce((a, x) => a + Number(x.valor), 0);
          const neto = kg == null ? null : Math.max(kg - kgDesc, 0);
          const ref = kg == null ? null : (Math.abs(neto - origen) <= Math.abs(kg - origen) ? neto : kg);
          const dif = ref == null ? null : ref - origen;
          const pct = dif == null ? null : (dif / origen) * 100;
          // Regla del contrato, en vivo: qué peso va a regir con lo que hay
          // escrito. Sin la migración 0019, la tolerancia única del 2%.
          const abs = pct == null ? null : Math.abs(pct);
          const regla = !fn.regla_peso || !tol || abs == null ? null
            : abs <= tol.mel ? 'mel' : abs < tol.lampa ? 'pendiente' : 'lampa';
          const fuera = regla ? regla === 'pendiente' : abs != null && abs > 2;
          return (
            <>
              <div className="cotejo">
                <span><small>Declarado por MEL en origen</small><b className="mono">{fmtKg(origen)} kg</b></span>
                <span className="vs">frente a</span>
                <span><small>Pesado en La Negra</small>
                  <b className="mono">{kg == null ? '— pendiente —' : `${fmtKg(kg)} kg`}</b></span>
              </div>
              {dif != null && (
                <div className={`dif-live ${fuera ? 'bad' : 'ok'}`}>
                  Diferencia{kgDesc > 0 ? ` (descontados ${fmtKg(kgDesc)} kg que no son material)` : ''}: <b>{dif > 0 ? '+' : ''}{fmtKg(dif)} kg ({pct > 0 ? '+' : ''}{pct.toFixed(2)} %)</b>
                  {regla === 'mel' ? ` — hasta ${tol.mel}%: rige el peso MEL según contrato, se valorizan ${fmtKg(Math.min(origen, neto))} kg.`
                    : regla === 'pendiente' ? ` — entre ${tol.mel}% y ${tol.lampa}%: la guía quedará observada hasta que MEL y Lampa acuerden el peso.`
                    : regla === 'lampa' ? ` — ${tol.lampa}% o más: rige el peso de La Negra según contrato, se valorizan ${fmtKg(neto)} kg.`
                    : fuera ? ' — supera el 2%: la guía quedará observada para que el ITO la revise.'
                    : ' — dentro de la tolerancia del 2%.'}
                </div>
              )}
              <CampoPeso label="Peso bruto · camión cargado en la romana de La Negra"
                hint="El pesaje de su propia romana. Parte vacío a propósito: esta es una declaración independiente de la de MEL."
                valor={rForm.bruto_destino} unidad={rForm.unidad}
                onValor={(v) => setRForm({ ...rForm, bruto_destino: v })}
                onUnidad={(u) => setRForm({ ...rForm, unidad: u })} />
              <CampoPeso label="Tara · camión vacío"
                hint="El pesaje del camión sin carga. Si no la tiene, deje el campo vacío."
                valor={rForm.tara} unidad={rForm.unidad_tara}
                onValor={(v) => setRForm({ ...rForm, tara: v })}
                onUnidad={(u) => setRForm({ ...rForm, unidad_tara: u })} />
              <Neto bruto={brutoR} tara={taraR} />
            </>
          );
        })()}
        {fn.fecha_recepcion && (
          <Field label="Fecha de recepción" hint="El día en que la carga llegó a La Negra, según el ticket. Se propone hoy.">
            <DateField value={rForm.fecha_recepcion} onChange={(e) => setRForm({ ...rForm, fecha_recepcion: e.target.value })} />
          </Field>
        )}
        {/* Alternativa A o B del contrato. Se decide mirando la carga, y el
            precio que se elija aquí queda congelado con la guía. */}
        {/* Si se reclasificó, el precio que rige es el de la categoría final:
            es la que se congela con la guía. */}
        {fn.tm && (
          <AlternativaMadera label="¿La carga viene con madera?"
            hint="Define qué alternativa del contrato se aplica. El precio elegido queda congelado con esta guía."
            categoria={rForm.categoria_final_id
              ? maestros?.categorias?.find((c) => c.id === rForm.categoria_final_id)
              : maestros?.categorias?.find((c) => c.nombre === recep?.categoria)}
            valor={rForm.con_madera} onChange={(v) => setRForm({ ...rForm, con_madera: v })} />
        )}

        {fn.pesaje && <>
        <div className="grid g2" style={{ gap: 0, columnGap: 14 }}>
          <Field label="N° de ticket de báscula" hint="El folio que imprime la romana de La Negra.">
            <input value={rForm.ticket_numero} onChange={(e) => setRForm({ ...rForm, ticket_numero: e.target.value })} placeholder="114523" />
          </Field>
          <Field label="N° de vale">
            <input value={rForm.vale_numero} onChange={(e) => setRForm({ ...rForm, vale_numero: e.target.value })} placeholder="8871" />
          </Field>
        </div>

        </>}

        {fn.desc_item && <>
        <div className="ev-tit">Descuentos de la carga <small>humedad, material ajeno, mermas</small></div>
        {rForm.descuentos.length > 0 && rForm.descuentos.map((d, i) => (
          <div className="pend" key={i}>
            <Chip tone="bad">{descTexto(d)}</Chip>
            <span>{d.glosa}</span>
            <button className="btn sm danger go"
              onClick={() => setRForm({ ...rForm, descuentos: rForm.descuentos.filter((_, j) => j !== i) })}>Quitar</button>
          </div>
        ))}
        <div className="desc-nuevo">
          <Select value={rForm.nuevoDesc.tipo}
            onChange={(e) => setRForm({ ...rForm, nuevoDesc: { ...rForm.nuevoDesc, tipo: e.target.value } })}>
            {TIPO_DESC.map(([id, label, u]) => <option key={id} value={id}>{label} ({u})</option>)}
          </Select>
          <input type="number" min="0" step={rForm.nuevoDesc.tipo === 'clp' ? '1' : '0.01'} placeholder="0"
            value={rForm.nuevoDesc.valor}
            onChange={(e) => setRForm({ ...rForm, nuevoDesc: { ...rForm.nuevoDesc, valor: e.target.value } })} />
          <input placeholder="Motivo del descuento" value={rForm.nuevoDesc.glosa}
            onChange={(e) => setRForm({ ...rForm, nuevoDesc: { ...rForm.nuevoDesc, glosa: e.target.value } })} />
          <button className="btn sm" onClick={agregarDesc}>Agregar</button>
        </div>
        <small style={{ color: 'var(--muted)', display: 'block', marginBottom: 14 }}>
          {TIPO_DESC.find(([t]) => t === rForm.nuevoDesc.tipo)?.[3]}
        </small>
        </>}

        <Field label="Foto del ticket de báscula La Negra" hint="Respalda el peso que acaba de declarar. Queda adjunto a la guía.">
          <input type="file" multiple accept="image/jpeg,image/png,image/webp,application/pdf"
            onChange={(e) => {
              const { buenas, malas } = revisarFotos(Array.from(e.target.files));
              if (malas.length) toast(malas.join(' · '), true);
              if (!buenas.length) e.target.value = '';
              setRForm({ ...rForm, foto: buenas.slice(0, 2) });
            }} />
        </Field>
        <Field label="Reclasificación (solo si el material se reduce)" hint="El precio se congela con la categoría final al momento de esta recepción.">
          <Select value={rForm.categoria_final_id} onChange={(e) => setRForm({ ...rForm, categoria_final_id: e.target.value ? +e.target.value : '' })}>
            <option value="">Mantener {recep?.categoria}</option>
            {maestros?.categorias.filter((c) => c.nombre !== recep?.categoria).map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
          </Select>
        </Field>
        <Field label="Observación (opcional)">
          <input value={rForm.observacion} onChange={(e) => setRForm({ ...rForm, observacion: e.target.value })} placeholder="Condición de la carga, mermas, etc." />
        </Field>
      </Modal>

      <Modal open={!!resolver}
        title={resolver && (resolver.estado === 'observado' ? `Resolver observación · ${resolver.guia}` : `Ajustar diferencia · ${resolver.guia}`)}
        onClose={() => setResolver(null)}
        footer={<>
          <button className="btn" onClick={() => setResolver(null)}>Cancelar</button>
          <button className="btn primary" onClick={resolverDiferencia}>
            {resolver?.estado === 'observado' ? 'Validar recepción' : 'Guardar ajuste'}
          </button>
        </>}>
        {resolver && (() => {
          const origen = Number(resolver.kg_origen);
          const destino = Number(resolver.kg_destino);
          const elegido = Number(String(rKg).replace(',', '.'));
          const exige = fn.regla_peso && (resolver.regla_peso === 'pendiente' || resolver.estado === 'recepcionado');
          return (<>
            {resolver.obs_recepcion && <p style={{ marginTop: 0, color: 'var(--ink-2)' }}>{resolver.obs_recepcion}</p>}
            {fn.regla_peso && resolver.kg_destino != null && <>
              <div className="cotejo">
                <span><small>Pesaje MEL (origen)</small><b className="mono">{fmtKg(origen)} kg</b></span>
                <span className="vs">frente a</span>
                <span><small>Pesaje La Negra</small><b className="mono">{fmtKg(destino)} kg</b>
                  {resolver.dif_pct != null && <small> {resolver.dif_pct > 0 ? '+' : ''}{resolver.dif_pct.toFixed(2)} %</small>}</span>
              </div>
              {resolver.regla_peso && REGLA[resolver.regla_peso] && (
                <div className="audit-note" style={{ marginBottom: 12 }}>
                  Hoy rige: <b>&nbsp;{fmtKg(resolver.kg_contrato)} kg</b>&nbsp;· {REGLA[resolver.regla_peso][2]}
                </div>
              )}
              <Field label={exige ? 'Peso que rige (kg)' : 'Peso que rige (kg) · opcional'}
                hint={resolver.regla_peso === 'pendiente'
                  ? `La diferencia está entre ${tol?.mel}% y ${tol?.lampa}%: el contrato deja el peso al acuerdo entre MEL y Lampa. Elija uno de los dos o escriba el acordado.`
                  : 'El peso que escriba es el que se valoriza, tal cual: los kilos de madera u otros descontados en La Negra no se le restan otra vez. El precio congelado no cambia.'}>
                <div className="alternativas" style={{ marginBottom: 8 }}>
                  {[[origen, 'Peso MEL', 'báscula de origen'], [destino, 'Peso La Negra', 'romana del vendor'],
                    ...(resolver.kg_descontados > 0 && destino - resolver.kg_descontados !== origen
                      ? [[destino - resolver.kg_descontados, 'La Negra sin madera', `menos ${fmtKg(resolver.kg_descontados)} kg descontados`]] : []),
                  ].map(([val, tit, sub]) => (
                    <button key={tit} type="button" className={`alt${elegido === val ? ' sel' : ''}`} onClick={() => setRKg(String(val))}>
                      <b>{tit}</b><small>{sub}</small><span className="mono">{fmtKg(val)} kg</span>
                    </button>
                  ))}
                </div>
                <input type="number" min="0" step="0.1" value={rKg} onChange={(e) => setRKg(e.target.value)}
                  placeholder="o el peso acordado, en kg" />
              </Field>
            </>}
            <Field label="Justificación (obligatoria)" hint="Queda en la guía y en la bitácora de auditoría, con quién la hizo.">
              <textarea rows="2" value={obs} onChange={(e) => setObs(e.target.value)}
                placeholder="Ej.: diferencia justificada por humedad; MEL y Lampa acuerdan el peso de La Negra." />
            </Field>
          </>);
        })()}
      </Modal>

      <Modal open={!!corregir} title={corregir && `Corregir recepción · ${corregir.guia}`} onClose={() => setCorregir(null)}
        footer={<>
          <button className="btn" onClick={() => setCorregir(null)}>Cancelar</button>
          <button className="btn primary" onClick={guardarCorreccion}>Guardar corrección</button>
        </>}>
        <div className="aviso">
          <b>El precio no se recalcula</b>
          <p>Quedó congelado al recepcionar y se mantiene. Corregir el peso cambia los kilos y el
          valor que resulta de ellos, <b>no lo que valía el material ese día</b>.
          {fn.regla_peso && tol
            ? <> Si cambia el peso de La Negra, la regla del contrato se aplica de nuevo: hasta {tol.mel}% rige MEL,
              desde {tol.lampa}% rige La Negra y, entre medio, la guía queda observada hasta acordar el peso.</>
            : <> Si la diferencia contra el peso de origen queda sobre 2%, la guía vuelve a marcarse observada.</>}
          {fn.tm && corregir?.precio_usd_tm != null && <> Solo si cambia la alternativa se aplica el precio de la
          otra, vigente a la fecha de la guía, con el mismo dólar congelado.</>}
          {fn.desc_item && <> Los descuentos por humedad, material ajeno o mermas que faltaron al
          recepcionar se agregan o se quitan desde aquí, con el mismo motivo.</>}</p>
        </div>
        {fn.tm && corregir?.precio_usd_tm != null && (
          <AlternativaMadera label="¿La carga venía con madera?"
            hint={`Hoy: ${corregir.con_madera ? 'con madera (B)' : 'sin madera (A)'} a USD ${usd(corregir.precio_usd_tm)}/TM.`}
            categoria={maestros?.categorias?.find((c) => c.nombre === (corregir.categoria_final ?? corregir.categoria))}
            valor={cForm.con_madera} onChange={(v) => setCForm({ ...cForm, con_madera: v })} />
        )}
        <div className="grid g2" style={{ gap: 0, columnGap: 14 }}>
          <Field label="Peso bruto · camión cargado (kg)"
            hint={corregir?.bruto_kg != null ? `Actual: ${fmtKg(corregir.bruto_kg)}` : 'El pesaje del camión con la carga.'}>
            <input type="number" min="0" step="0.1" value={cForm.bruto_destino}
              onChange={(e) => setCForm({ ...cForm, bruto_destino: e.target.value })} />
          </Field>
          {fn.pesaje && (
            <Field label="Tara · camión vacío (kg)"
              hint={corregir?.tara_kg != null ? `Actual: ${fmtKg(corregir.tara_kg)}` : 'Déjela vacía si no la tiene.'}>
              <input type="number" min="0" step="0.1" value={cForm.tara_kg}
                onChange={(e) => setCForm({ ...cForm, tara_kg: e.target.value })} />
            </Field>
          )}
        </div>
        <Neto bruto={Number(cForm.bruto_destino) || 0} tara={Number(cForm.tara_kg) || 0} />
        {fn.pesaje && (
          <div className="grid g2" style={{ gap: 0, columnGap: 14 }}>
            <Field label="N° de ticket">
              <input value={cForm.ticket_numero} onChange={(e) => setCForm({ ...cForm, ticket_numero: e.target.value })} />
            </Field>
            <Field label="N° de vale">
              <input value={cForm.vale_numero} onChange={(e) => setCForm({ ...cForm, vale_numero: e.target.value })} />
            </Field>
          </div>
        )}
        {fn.fecha_recepcion && (
          <Field label="Fecha de recepción" hint={corregir?.fecha_recepcion ? `Actual: ${corregir.fecha_recepcion}` : 'No se registró al recepcionar.'}>
            <DateField value={cForm.fecha_recepcion} onChange={(e) => setCForm({ ...cForm, fecha_recepcion: e.target.value })} />
          </Field>
        )}
        {fn.desc_item && <>
        <div className="ev-tit">Descuentos de la carga <small>humedad, material ajeno, mermas</small></div>
        {cForm.descuentos.length === 0 && cForm.nuevos.length === 0 && (
          <div style={{ color: 'var(--muted)', fontSize: 13, marginBottom: 8 }}>
            Esta guía no tiene descuentos aplicados.
          </div>
        )}
        {cForm.descuentos.map((d) => {
          const sale = cForm.quitar.includes(d.id);
          return (
            <div className="pend" key={d.id} style={sale ? { opacity: .55 } : undefined}>
              <Chip tone="bad">{descTexto(d)}</Chip>
              <span style={sale ? { textDecoration: 'line-through' } : undefined}>
                {d.glosa} <small style={{ color: 'var(--muted)' }}>· {d.creado_por}</small>
              </span>
              {sale
                ? <button className="btn sm go" onClick={() => setCForm({ ...cForm, quitar: cForm.quitar.filter((id) => id !== d.id) })}>Mantener</button>
                : <button className="btn sm danger go" onClick={() => setCForm({ ...cForm, quitar: [...cForm.quitar, d.id] })}>Quitar</button>}
            </div>
          );
        })}
        {cForm.nuevos.map((d, i) => (
          <div className="pend" key={`n${i}`}>
            <Chip tone="bad">{descTexto(d)}</Chip>
            <span>{d.glosa} <small style={{ color: 'var(--muted)' }}>· nuevo, se guarda con la corrección</small></span>
            <button className="btn sm danger go"
              onClick={() => setCForm({ ...cForm, nuevos: cForm.nuevos.filter((_, j) => j !== i) })}>Quitar</button>
          </div>
        ))}
        <div className="desc-nuevo">
          <Select value={cForm.nuevoDesc.tipo}
            onChange={(e) => setCForm({ ...cForm, nuevoDesc: { ...cForm.nuevoDesc, tipo: e.target.value } })}>
            {TIPO_DESC.map(([id, label, u]) => <option key={id} value={id}>{label} ({u})</option>)}
          </Select>
          <input type="number" min="0" step={cForm.nuevoDesc.tipo === 'clp' ? '1' : '0.01'} placeholder="0"
            value={cForm.nuevoDesc.valor}
            onChange={(e) => setCForm({ ...cForm, nuevoDesc: { ...cForm.nuevoDesc, valor: e.target.value } })} />
          <input placeholder="Motivo del descuento" value={cForm.nuevoDesc.glosa}
            onChange={(e) => setCForm({ ...cForm, nuevoDesc: { ...cForm.nuevoDesc, glosa: e.target.value } })} />
          <button className="btn sm" onClick={agregarDescCorr}>Agregar</button>
        </div>
        <small style={{ color: 'var(--muted)', display: 'block', marginBottom: 14 }}>
          {TIPO_DESC.find(([t]) => t === cForm.nuevoDesc.tipo)?.[3]} Se aplica al guardar la corrección y la guía se revaloriza.
        </small>
        </>}
        <Field label="Motivo de la corrección" hint="Obligatorio. Queda en la bitácora junto al antes y el después.">
          <textarea rows="2" value={cForm.motivo} onChange={(e) => setCForm({ ...cForm, motivo: e.target.value })}
            placeholder="Error de digitación: el ticket de báscula indica 12.040 kg." />
        </Field>
      </Modal>

      <Modal open={!!anular} title={anular && `Anular ${anular.guia}`} onClose={() => setAnular(null)}
        footer={<>
          <button className="btn" onClick={() => setAnular(null)}>Cancelar</button>
          <button className="btn danger" onClick={anularGuia}>
            {aForm.reemplazar ? 'Anular y emitir reemplazo' : 'Anular guía'}
          </button>
        </>}>
        {anular?.estado === 'recepcionado' && (
          <div className="aviso" style={{ borderColor: 'var(--bad-line)', background: 'var(--bad-bg)' }}>
            <b style={{ color: 'var(--bad-tx)' }}>Esta guía ya fue recepcionada en La Negra</b>
            <p>El vendor ya la pesó y aceptó. Anularla deshace un movimiento que la otra parte
            dio por bueno, y va a aparecer como diferencia en la cuadratura de la semana.
            Si es solo un error de digitación, <b>Editar</b> corrige sin anular.</p>
          </div>
        )}
        <div className="aviso">
          <b>La guía no se borra</b>
          <p>Queda en el libro marcada como anulada, con su motivo y quién la anuló. El folio
          <b className="mono"> {anular?.guia}</b> sigue consumido, igual que una guía de papel anulada,
          y deja de sumar a la cuadratura, al estado de pago y al flujo del mes.</p>
        </div>
        <Field label="Motivo de la anulación (obligatorio)"
          hint="Queda en la guía y en la bitácora de auditoría. Es lo que va a leer un auditor.">
          <textarea rows="2" value={aForm.motivo} onChange={(e) => setAForm({ ...aForm, motivo: e.target.value })}
            placeholder="Ej.: error en el peso de origen; el camión volvió al patio sin descargar." />
        </Field>
        <label className="check-linea">
          <input type="checkbox" checked={aForm.reemplazar}
            onChange={(e) => setAForm({ ...aForm, reemplazar: e.target.checked })} />
          <span>
            <b>Emitir la guía que la reemplaza</b>
            <small>Se crea una guía nueva con folio propio, copiando patio, categoría, peso y transporte
            de {anular?.guia}. Las dos quedan enlazadas.</small>
          </span>
        </label>
      </Modal>

      <Modal open={nuevoTras} title="Despachar traslado La Negra → Lampa" onClose={() => setNuevoTras(false)}
        footer={<>
          <button className="btn" onClick={() => setNuevoTras(false)}>Cancelar</button>
          <button className="btn primary" onClick={post('/traslados',
            { categoria_id: tForm.categoria_id, kg: aKg(tForm.kg, tForm.unidad) },
            'Traslado despachado con guía foliada', () => { setNuevoTras(false); setTForm({ ...tForm, kg: '' }); })}>Despachar</button>
        </>}>
        {/* El origen es fijo por diseño: el vendor consolida en La Negra y de ahí
            re-despacha. Se afirma como dato, no como un control deshabilitado:
            una caja gris se lee como "no me deja elegir", no como "es así". */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '11px 14px', marginBottom: 14,
          background: 'var(--surface-2)', border: '1px solid var(--line)', borderRadius: 'var(--radius-s)' }}>
          <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: '.1em', textTransform: 'uppercase', color: 'var(--muted)' }}>Origen</span>
          <b>La Negra</b>
          <small style={{ color: 'var(--muted)', marginLeft: 'auto', textAlign: 'right' }}>
            Patio del vendor → destino final en Lampa
          </small>
        </div>
        <Field label="Categoría de material">
          <Select value={tForm.categoria_id ?? ''} onChange={(e) => setTForm({ ...tForm, categoria_id: +e.target.value })}>
            {maestros?.categorias.map((c) => <option key={c.id} value={c.id}>{c.nombre}{precioRef(c)}</option>)}
          </Select>
        </Field>
        <CampoPeso label="Peso despachado desde La Negra" hint="La guía se folia automáticamente (GT-####)."
          valor={tForm.kg} unidad={tForm.unidad}
          onValor={(v) => setTForm({ ...tForm, kg: v })}
          onUnidad={(u) => setTForm({ ...tForm, unidad: u })} />
      </Modal>

      <Modal open={!!corrTras} title={corrTras && `Corregir traslado · ${corrTras.t.guia}`} onClose={() => setCorrTras(null)}
        footer={<>
          <button className="btn" onClick={() => setCorrTras(null)}>Cancelar</button>
          <button className="btn primary" onClick={guardarCorrTras}>Guardar corrección</button>
        </>}>
        {corrTras && <>
          <p style={{ marginTop: 0, color: 'var(--ink-2)', fontSize: 13.5 }}>
            Para corregir kilos o categoría mal ingresados. Queda en la bitácora con el antes y el después.
            {corrTras.t.cert_folio && <> El certificado <b>{corrTras.t.cert_folio}</b> conserva su folio y pasa a certificar los kilos corregidos.</>}
          </p>
          <Field label="Categoría de material">
            <Select value={corrTras.categoria_id ?? ''} onChange={(e) => setCorrTras({ ...corrTras, categoria_id: +e.target.value })}>
              {maestros?.categorias.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
            </Select>
          </Field>
          <CampoPeso label="Peso despachado desde La Negra" hint={`Registrado: ${fmtKg(corrTras.t.kg)} kg.`}
            valor={corrTras.kg} unidad={corrTras.unidad}
            onValor={(v) => setCorrTras({ ...corrTras, kg: v })}
            onUnidad={(u) => setCorrTras({ ...corrTras, unidad: u })} />
          {corrTras.t.estado === 'recepcionado' && (
            <CampoPeso label="Peso recibido en Lampa" hint={`Registrado: ${fmtKg(corrTras.t.kg_lampa)} kg.`}
              valor={corrTras.kg_lampa} unidad={corrTras.unidad_lampa}
              onValor={(v) => setCorrTras({ ...corrTras, kg_lampa: v })}
              onUnidad={(u) => setCorrTras({ ...corrTras, unidad_lampa: u })} />
          )}
          {fn.fecha_recepcion && corrTras.t.estado === 'recepcionado' && (
            <Field label="Fecha de recepción en Lampa" hint={corrTras.t.fecha_recepcion ? `Registrada: ${corrTras.t.fecha_recepcion}.` : 'No se registró al recepcionar.'}>
              <DateField value={corrTras.fecha_recepcion ?? ''} onChange={(e) => setCorrTras({ ...corrTras, fecha_recepcion: e.target.value })} />
            </Field>
          )}
          <Field label="Motivo de la corrección" hint="Obligatorio. Queda en la bitácora.">
            <textarea rows="2" value={corrTras.motivo} onChange={(e) => setCorrTras({ ...corrTras, motivo: e.target.value })}
              placeholder="Se ingresaron toneladas como kilos: la guía GT indica 10.000 kg." />
          </Field>
        </>}
      </Modal>

      <Modal open={!!recepTras} title={recepTras && `Recepcionar ${recepTras.guia} en Lampa`} onClose={() => { setRecepTras(null); setCdfFile([]); }}
        footer={<>
          <button className="btn" onClick={() => { setRecepTras(null); setCdfFile([]); }}>Cancelar</button>
          <button className="btn primary" onClick={recepcionarLampa}>Recepcionar y emitir CDF</button>
        </>}>
        <CampoPeso label="Peso validado en báscula Lampa"
          hint={`Despachado desde La Negra: ${recepTras && fmtKg(recepTras.kg)} kg. Al validar se emite el certificado de disposición final foliado (CDF-####).`}
          valor={lampa.valor} unidad={lampa.unidad}
          onValor={(v) => setLampa({ ...lampa, valor: v })}
          onUnidad={(u) => setLampa({ ...lampa, unidad: u })} />
        {fn.fecha_recepcion && (
          <Field label="Fecha de recepción" hint="El día en que la carga llegó a Lampa, según el ticket. Se propone hoy.">
            <DateField value={lampa.fecha} onChange={(e) => setLampa({ ...lampa, fecha: e.target.value })} />
          </Field>
        )}
        {fn.cdf_doc && (
          <Field label="Documento del certificado de disposición final (opcional)"
            hint="Adjunte el CDF firmado en PDF o foto. Queda asociado al certificado foliado.">
            <input type="file" multiple accept="image/jpeg,image/png,image/webp,application/pdf"
              onChange={(e) => {
                const { buenas, malas } = revisarFotos(Array.from(e.target.files));
                if (malas.length) toast(malas.join(' · '), true);
                if (!buenas.length) e.target.value = '';
                setCdfFile(buenas.slice(0, 2));
              }} />
            {cdfFile.length > 0 && <small style={{ color: 'var(--muted)', display: 'block', marginTop: 6 }}>{cdfFile.length} documento(s) adjunto(s).</small>}
          </Field>
        )}
      </Modal>

      <Modal open={!!adjCdf} title={adjCdf && `Adjuntar documento · ${adjCdf.cert_folio}`}
        onClose={() => { setAdjCdf(null); setCdfFile([]); }}
        footer={<>
          <button className="btn" onClick={() => { setAdjCdf(null); setCdfFile([]); }}>Cancelar</button>
          <button className="btn primary" onClick={adjuntarCdf}>Adjuntar</button>
        </>}>
        <p style={{ marginTop: 0 }}>
          Certificado <b className="mono">{adjCdf?.cert_folio}</b> del traslado <b className="mono">{adjCdf?.guia}</b>.
        </p>
        <p style={{ color: 'var(--ink-2)', fontSize: 13.5 }}>
          El certificado ya está emitido y foliado. Acá se adjunta el documento firmado, que
          normalmente llega después de recibir el material.
          {adjCdf?.cert_fotos > 0 && <> Ya tiene <b>{adjCdf.cert_fotos}</b> documento(s): estos se suman.</>}
        </p>
        <Field label="Documento del certificado" hint="PDF o foto · hasta 4 archivos · 5 MB cada uno.">
          <input type="file" multiple accept="image/jpeg,image/png,image/webp,application/pdf"
            onChange={(e) => {
              const buenas = Array.from(e.target.files).filter((f) => ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'].includes(f.type));
              if (buenas.length < e.target.files.length) toast('Solo se aceptan PDF, JPG, PNG o WebP', true);
              if (!buenas.length) e.target.value = '';
              setCdfFile(buenas.slice(0, 4));
            }} />
          {cdfFile.length > 0 && <small style={{ color: 'var(--muted)', display: 'block', marginTop: 6 }}>{cdfFile.length} documento(s) listo(s) para adjuntar.</small>}
        </Field>
      </Modal>

      <Modal open={!!verCdf} title={verCdf && `Certificado ${verCdf.traslado.cert_folio}`} onClose={() => setVerCdf(null)}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(150px,1fr))', gap: 8 }}>
          {verCdf?.archivos.map((a) => (
            <a key={a.url} href={a.url} target="_blank" rel="noreferrer" title="Abrir en tamaño completo">
              {/\.pdf(\?|$)/i.test(a.url)
                ? <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 6, width: '100%', height: 130, background: 'var(--surface-2)', borderRadius: 8, border: '1px solid var(--line)', color: 'var(--ink-2)', fontSize: 13, fontWeight: 600 }}><span style={{ fontSize: 26 }}>📄</span>Ver PDF</span>
                : <img src={a.url} alt="CDF" style={{ width: '100%', height: 130, objectFit: 'contain', background: 'var(--surface-2)', borderRadius: 8, border: '1px solid var(--line)' }} />}
            </a>
          ))}
        </div>
      </Modal>

      <Modal open={!!editar} title={editar && (editar.completar ? `Completar guía · ${editar.guia}` : `Corregir datos · ${editar.guia}`)}
        onClose={() => { setEditar(null); setEForm(null); }}
        footer={<>
          <button className="btn" onClick={() => { setEditar(null); setEForm(null); }}>Cancelar</button>
          <button className="btn primary" onClick={guardarEdicion}>{editar?.completar ? 'Completar y despachar' : 'Guardar corrección'}</button>
        </>}>
        {eForm && <>
        {editar.completar ? (
          <div className="alerta info" style={{ marginBottom: 14 }}>
            <b>Obsoleto {editar.componente_codigo ?? ''}</b>
            <span>{editar.componente_nombre ? `${editar.componente_nombre}. ` : ''}Al derivarlo se estimaron
              {' '}<b>{fmtKg(editar.kg_origen)} kg</b>. Ingrese la guía de despacho MEL, el pesaje real de la báscula
              y los respaldos: al guardar queda en tránsito a La Negra.</span>
          </div>
        ) : (
          <small style={{ color: 'var(--muted)', display: 'block', marginBottom: 12 }}>
            Solo datos del documento de origen. Los kilos y el precio de la recepción no se editan aquí: para eso se anula la guía y se rehace.
          </small>
        )}
        <div className="grid g2" style={{ gap: 0, columnGap: 14 }}>
          <Field label="N° de guía de despacho MEL" hint={editar.completar ? 'Obligatorio para despachar.' : undefined}>
            <input value={eForm.guia_mel} onChange={(e) => setEForm({ ...eForm, guia_mel: e.target.value })} placeholder="458921" />
          </Field>
          <Field label="Fecha del despacho" hint={editar.completar ? 'Se propuso la fecha de retiro; ajústela a la de la guía.' : undefined}>
            <DateField value={eForm.fecha} onChange={(e) => setEForm({ ...eForm, fecha: e.target.value })} />
          </Field>
        </div>
        <Field label="Patio de origen">
          <Select value={eForm.patio_id} onChange={(e) => setEForm({ ...eForm, patio_id: +e.target.value })}>
            {maestros?.patios.map((p) => <option key={p.id} value={p.id}>{p.codigo} · {p.nombre}</option>)}
          </Select>
        </Field>
        <Field label="Categoría de material">
          <Select value={eForm.categoria_id} onChange={(e) => setEForm({ ...eForm, categoria_id: +e.target.value })}>
            {maestros?.categorias.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
          </Select>
        </Field>
        {fn.tm && (['pendiente_guia', 'en_transito'].includes(editar.estado) ? (
          <AlternativaMadera label="¿La carga lleva madera?"
            hint="Define qué alternativa del contrato se aplica. La Negra la confirma o la corrige al recibir."
            categoria={maestros?.categorias?.find((c) => c.id === eForm.categoria_id)}
            valor={eForm.con_madera} onChange={(v) => setEForm({ ...eForm, con_madera: v })} />
        ) : editar.con_madera != null && (
          <Field label="Alternativa del contrato">
            <div style={{ fontSize: 13.5 }}>
              <b>{editar.con_madera ? 'Con madera · alternativa B' : 'Sin madera · alternativa A'}</b>
              <small style={{ display: 'block', color: 'var(--muted)', marginTop: 3 }}>
                La confirmó La Negra al recibir y con ella se fijó el precio. Para cambiarla use «Corregir recepción».
              </small>
            </div>
          </Field>
        ))}
        {fn.tara_origen ? (<>
          <CampoPeso label="Peso bruto · camión cargado en la báscula"
            valor={eForm.bruto_origen} unidad={eForm.unidad}
            onValor={(v) => setEForm({ ...eForm, bruto_origen: v })}
            onUnidad={(u) => setEForm({ ...eForm, unidad: u })} />
          <CampoPeso label="Tara · camión vacío" valor={eForm.tara_origen} unidad={eForm.unidad_tara}
            onValor={(v) => setEForm({ ...eForm, tara_origen: v })}
            onUnidad={(u) => setEForm({ ...eForm, unidad_tara: u })} />
          <Neto bruto={aKg(eForm.bruto_origen, eForm.unidad)} tara={aKg(eForm.tara_origen, eForm.unidad_tara)} />
        </>) : (
          <CampoPeso label="Peso neto en báscula MEL" valor={eForm.kg_origen} unidad={eForm.unidad}
            onValor={(v) => setEForm({ ...eForm, kg_origen: v })}
            onUnidad={(u) => setEForm({ ...eForm, unidad: u })} />
        )}
        {fn.desp_obs && (
          <Field label="Observaciones del despacho">
            <textarea rows="2" value={eForm.observacion ?? ''}
              onChange={(e) => setEForm({ ...eForm, observacion: e.target.value })} />
          </Field>
        )}
        {fn.transporte && (
          <div className="grid g2" style={{ gap: 0, columnGap: 14 }}>
            <Field label="Transportista"><input value={eForm.transportista} onChange={(e) => setEForm({ ...eForm, transportista: e.target.value })} /></Field>
            <Field label="RUT del transportista"><input value={eForm.transportista_rut} onChange={(e) => setEForm({ ...eForm, transportista_rut: e.target.value })} /></Field>
            <Field label="Patente del tracto"><input value={eForm.patente_tracto} onChange={(e) => setEForm({ ...eForm, patente_tracto: e.target.value.toUpperCase() })} /></Field>
            <Field label="Patente de la rampla o batea"><input value={eForm.patente_rampla} onChange={(e) => setEForm({ ...eForm, patente_rampla: e.target.value.toUpperCase() })} /></Field>
          </div>
        )}

        {/* En terreno la foto de la carga o el ticket de báscula llegan después
            que la guía. Adjuntar solo existía al crear, así que un despacho que
            nacía sin respaldo se quedaba sin él para siempre. Acá se suman: no
            reemplazan los que ya tiene. */}
        <div className="ev-tit">Agregar respaldos
          <small>se suman a los que ya tiene{editar?.fotos > 0 ? ` (${editar.fotos})` : ''} · JPG, PNG, WebP o PDF · máx. 5 MB</small>
        </div>
        {EVIDENCIA.map(([tipo, etiqueta, ayuda]) => {
          const puestas = eForm.ev?.[tipo] ?? [];
          return (
            <Field key={tipo} label={`${etiqueta}${puestas.length ? ` · ${puestas.length}` : ''}`} hint={ayuda}>
              <input type="file" multiple accept="image/jpeg,image/png,image/webp,application/pdf"
                onChange={(e) => {
                  const { buenas, malas } = revisarFotos(Array.from(e.target.files));
                  if (malas.length) toast(malas.join(' · '), true);
                  if (!buenas.length) e.target.value = '';
                  setEForm({ ...eForm, ev: { ...(eForm.ev ?? {}), [tipo]: buenas.slice(0, 2) } });
                }} />
              {puestas.length > 0 && (
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
                  {puestas.map((f) => (
                    f.type === 'application/pdf'
                      ? <span key={f.name} title={f.name}
                          style={{ display: 'inline-flex', alignItems: 'center', gap: 4, height: 48, padding: '0 8px', fontSize: 12, fontWeight: 600, color: 'var(--ink-2)', background: 'var(--surface-2)', borderRadius: 6, border: '1px solid var(--line)' }}>📄 PDF</span>
                      : <img key={f.name} src={URL.createObjectURL(f)} alt={f.name}
                          style={{ width: 64, height: 48, objectFit: 'cover', borderRadius: 6, border: '1px solid var(--line)' }} />
                  ))}
                </div>
              )}
            </Field>
          );
        })}
        </>}
      </Modal>
    </div>
  );
}
