// Cadena física del material, según el flujo real del proceso:
//   MEL (patios) → La Negra (vendor: recibe, pesa, clasifica/reduce)
//   La Negra → Lampa (vendor: consolida y traslada; Lampa emite el
//   certificado de disposición final).
import { Router } from 'express';
import multer from 'multer';
import { supa, q, ah, folio, audit, precioVigente, fmtFecha, hoy } from '../supa.js';
import { auth } from '../auth.js';
import { tiene } from '../esquema.js';
import { valorDolar, sincronizarDolar } from '../dolar.js';
import { registrarArchivos } from '../documental.js';
import { contrato, reglaPesoNeto, semanaCorteDeFecha } from '../contrato.js';

const r = Router();

const esFecha = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '');

// Peso que se valoriza en una guía: el que rige según contrato cuando la base
// ya lo guarda (0019); el de La Negra en las guías anteriores.
const kgValorizado = (d) => (d.kg_contrato != null ? Number(d.kg_contrato) : d.kg_destino == null ? null : Number(d.kg_destino));

// Kilos que La Negra descontó por no ser material (madera, pallets, cartón).
const kgDescontados = (descuentos = []) =>
  descuentos.filter((x) => x.tipo === 'kg').reduce((a, x) => a + Number(x.valor), 0);

// Descuentos que todavía hay que aplicar al valorizar. Con la regla del
// contrato (0019) el peso que rige ya viene sin los kilos descontados —se
// restaron del pesaje de La Negra al aplicar la regla, ver reglaPesoNeto()—,
// así que restarlos otra vez sería descontar la madera dos veces: eso pasaba
// cuando regía el peso de MEL o uno acordado a mano. Sin la regla (base sin
// 0019) se valoriza el pesaje de La Negra y los kilos se restan aquí.
const descuentosSobreValor = (descuentos = []) =>
  (tiene.regla_peso ? descuentos.filter((x) => x.tipo !== 'kg') : descuentos);

// Folio del código interno del despacho. Desde la migración 0006 el tipo es
// 'CI' (antes 'GD', renombrado para no confundirlo con la GD que emite el SII).
// Se intenta 'CI' y, si la base todavía no migró, se cae a 'GD'. Así el folio
// NO depende del esquema detectado al arrancar: aplicar la migración con el
// servidor encendido deja de romper la creación de despachos.
async function folioInterno() {
  try {
    return await folio('CI');
  } catch (e) {
    if (/tipo de folio desconocido/i.test(e.message || '')) return await folio('GD');
    throw e;
  }
}

// Tipos de descuento que se aplican sobre una recepción.
export const TIPO_DESCUENTO = {
  kg: 'Kilos descontados',
  pct: 'Porcentaje del valor',
  usd: 'Monto fijo en USD',
  clp: 'Monto fijo en pesos',
};

// Precio por kilo en pesos de una guía valorizada en USD/TM, con dos decimales:
// así lo calcula la guía de despacho de MEL (USD 175,30/TM a $969,80 son
// $170,01 por kilo). Devuelve null si falta el precio o el dólar.
export function precioKgClp(precio_usd_tm, dolar) {
  if (precio_usd_tm == null || dolar == null) return null;
  return Math.round(Number((Number(precio_usd_tm) * Number(dolar) / 10).toFixed(6))) / 100;
}

// Valoriza una recepción: primero los kilos descontados, después el precio, y
// sobre ese valor los descuentos porcentuales y de monto fijo. El orden importa
// y es el del contrato: no se descuenta dos veces lo mismo.
export function valorizar({ kg, precio_usd_tm, precio_usd, precio_kg, dolar, descuentos = [] }) {
  const suma = (t) => descuentos.filter((d) => d.tipo === t).reduce((a, d) => a + Number(d.valor), 0);
  const kgNeto = Math.max(Number(kg) - suma('kg'), 0);
  const pct = Math.min(suma('pct'), 100);
  const clp = suma('clp');

  // El contrato está en USD por tonelada métrica. La conversión ocurre aquí y
  // no al guardar el precio, para que la tabla conserve la cifra del contrato
  // tal como fue pactada.
  //
  // El valor en pesos sale del precio por kilo con dos decimales por los kilos,
  // igual que en la guía de despacho de MEL ($170,01 × 655 kg = $111.357). Antes
  // se multiplicaba sin redondear el precio unitario y cada guía quedaba unos
  // pesos distinta de su documento ($111.354). Se opera en centavos y décimas
  // de kilo, con enteros, para que el redondeo no dependa de la coma flotante.
  // El valor en dólares, con dos decimales, sigue saliendo del precio en USD.
  if (precio_usd_tm != null && dolar != null) {
    const bruto = (kgNeto / 1000) * Number(precio_usd_tm);
    const usd = Math.max(bruto * (1 - pct / 100) - suma('usd') - clp / dolar, 0);
    const centavosKg = Math.round(precioKgClp(precio_usd_tm, dolar) * 100);
    const brutoClp = (centavosKg * Math.round(kgNeto * 10)) / 1000;
    return {
      kg_neto: kgNeto,
      valor_usd: Math.round(usd * 100) / 100,
      valor: Math.round(Math.max(brutoClp * (1 - pct / 100) - suma('usd') * dolar - clp, 0)),
      bruto_usd: Math.round(bruto * 100) / 100,
    };
  }

  // Vigencias en USD/kg (0004, antes de que se supiera que el contrato va por
  // tonelada). Se conservan para no reescribir lo ya valorizado.
  if (precio_usd != null && dolar != null) {
    const bruto = kgNeto * precio_usd;
    // El descuento en pesos se convierte con el dólar congelado de la guía, no
    // con el de hoy: así el total en pesos y el total en dólares siguen siendo
    // la misma cifra vista en dos monedas. Y como el monto en pesos es entero,
    // restarlo antes de redondear descuenta exactamente lo que se digitó.
    const usd = Math.max(bruto * (1 - pct / 100) - suma('usd') - clp / dolar, 0);
    return {
      kg_neto: kgNeto,
      valor_usd: Math.round(usd * 10000) / 10000,
      valor: Math.round(usd * dolar),
      bruto_usd: Math.round(bruto * 10000) / 10000,
    };
  }
  // Vigencias antiguas en pesos: el descuento "usd" se ignora por no ser
  // convertible sin un tipo de cambio congelado; el de pesos sí se aplica.
  const bruto = kgNeto * Number(precio_kg ?? 0);
  return {
    kg_neto: kgNeto,
    valor_usd: null,
    valor: Math.round(Math.max(bruto * (1 - pct / 100) - clp, 0)),
    bruto_usd: null,
  };
}

// Reglas propias de cada tipo de descuento; devuelve el error o null.
export function revisarDescuento({ tipo, valor }, kg) {
  const v = Number(valor);
  if (tipo === 'pct' && v > 100) return 'Un descuento porcentual no puede superar el 100%';
  if (tipo === 'kg' && kg != null && v >= Number(kg)) {
    return 'El descuento en kilos no puede igualar ni superar el peso recibido';
  }
  // El peso chileno no tiene fracciones: un descuento de $1.500,25 no existe.
  if (tipo === 'clp' && !Number.isInteger(v)) return 'El descuento en pesos debe ser un monto entero';
  return null;
}

// Evidencia fotográfica por tipo de respaldo: el proceso exige la guía que
// viaja con el camión, el ticket de la báscula y el estado de la carga. El
// tipo va en el nombre del archivo (GD/<id>/<tipo>-<n>.<ext>), de modo que
// la evidencia queda autodescrita sin necesidad de una tabla aparte.
// Bucket privado "evidencia"; se sirven con URLs firmadas.
export const EVIDENCIA = {
  guia: 'Guía de despacho',
  bascula: 'Ticket de báscula MEL',
  carga: 'Carga en el camión',
  recepcion: 'Ticket de báscula La Negra',   // lo adjunta el vendor al recepcionar
};
const subir = multer({
  storage: multer.memoryStorage(),
  defParamCharset: 'utf8',   // el nombre original pasa al repositorio documental
  limits: { files: 6, fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, f, cb) => cb(null, ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'].includes(f.mimetype)),
});
// Respaldos que se adjuntan al despachar; el de recepción va en su propio paso.
const CAMPOS_EVIDENCIA = ['guia', 'bascula', 'carga'].map((name) => ({ name, maxCount: 2 }));
// Al corregir se puede sumar cualquiera de los cuatro, incluido el de recepción
// si la guía ya pasó por La Negra.
const CAMPOS_TODOS = Object.keys(EVIDENCIA).map((name) => ({ name, maxCount: 2 }));

// Sube los archivos de un tipo a la carpeta de la guía y devuelve cuántos entraron.
// La guía de despacho además queda en el repositorio documental (Fase 3); el
// ticket de báscula y las fotos de la carga son evidencia, no documentos.
async function subirEvidencia(despachoId, tipo, archivos = [], quien = null) {
  let n = 0;
  const subidos = [];
  // La marca de tiempo permite adjuntar en varias tandas: con un contador que
  // reinicia en cada llamada, la segunda chocaba con `guia-1` de la primera y
  // el archivo se perdia en silencio (el error solo se logueaba).
  const marca = Date.now();
  for (const f of archivos) {
    const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' }[f.mimetype];
    if (!ext) continue;
    const path = `GD/${despachoId}/${tipo}-${marca}-${n + 1}.${ext}`;
    const { error } = await supa.storage.from('evidencia').upload(path, f.buffer, { contentType: f.mimetype });
    if (error) { console.error('[GEA] evidencia:', error.message); continue; }
    subidos.push({ bucket: 'evidencia', path, nombre: f.originalname, mime: f.mimetype, bytes: f.size });
    n++;
  }
  if (tipo === 'guia' && subidos.length) {
    await registrarArchivos({ tipo: 'ch_guia_despacho', hito: 'despacho', refId: despachoId, archivos: subidos, quien });
  }
  return n;
}
// Documento del certificado de disposición final que emite Lampa. Va en su
// propia carpeta (CDF/<trasladoId>/) del mismo bucket privado.
// El nombre lleva marca de tiempo porque el documento puede adjuntarse en
// varias tandas: con un contador que reinicia en cada llamada, la segunda
// chocaba con `cdf-1` de la primera y el archivo se perdía en silencio.
// También queda en el repositorio documental como certificado del traslado.
async function subirCDF(trasladoId, archivos = [], quien = null) {
  let n = 0;
  const marca = Date.now();
  const subidos = [];
  for (const f of archivos) {
    const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' }[f.mimetype];
    if (!ext) continue;
    const path = `CDF/${trasladoId}/cdf-${marca}-${n + 1}.${ext}`;
    const { error } = await supa.storage.from('evidencia').upload(path, f.buffer, { contentType: f.mimetype });
    if (error) { console.error('[GEA] CDF:', error.message); continue; }
    subidos.push({ bucket: 'evidencia', path, nombre: f.originalname, mime: f.mimetype, bytes: f.size });
    n++;
  }
  if (subidos.length) {
    await registrarArchivos({ tipo: 'ch_cdf', hito: 'traslado', refId: trasladoId, archivos: subidos, quien });
  }
  return n;
}
const DESP_BASE = '*, patios(codigo, nombre), cat:categorias!despachos_categoria_id_fkey(nombre), catf:categorias!despachos_categoria_final_id_fkey(nombre), estados_pago(folio)';
// El componente de origen (obsoleto derivado a chatarra) existe desde 0013: la
// lista lo muestra para distinguir esos despachos de los retiros de patio.
const despSel = () => (tiene.desp_componente
  ? `${DESP_BASE}, comp:componentes!despachos_componente_id_fkey(codigo, nombre)`
  : DESP_BASE);
const TRAS_SEL = '*, categorias(nombre)';

const num = (v) => (v == null ? null : Number(v));

const view = (d, descuentos = []) => ({
  id: d.id, guia: d.guia, guia_mel: d.guia_mel ?? null, fecha: d.fecha, estado: d.estado, fotos: d.fotos,
  patio: d.patios?.codigo, patio_nombre: d.patios?.nombre,
  categoria: d.cat?.nombre, categoria_final: d.catf?.nombre ?? null,
  kg_origen: Number(d.kg_origen), kg_destino: num(d.kg_destino),
  // tara y bruto declarados en el despacho de origen (báscula MEL)
  tara_origen_kg: num(d.tara_origen_kg),
  bruto_origen_kg: d.tara_origen_kg != null ? Number(d.kg_origen) + Number(d.tara_origen_kg) : null,
  // Diferencia entre MEL y La Negra tal como la mide la regla: si hay kilos
  // descontados y al quitarlos los pesos se acercan, se compara sin ellos.
  dif_pct: d.kg_destino == null ? null : (() => {
    const o = Number(d.kg_origen), ln = Number(d.kg_destino);
    const neto = ln - kgDescontados(descuentos);
    const ref = Math.abs(neto - o) <= Math.abs(ln - o) ? neto : ln;
    return Math.round(((ref - o) / o) * 10000) / 100;
  })(),
  kg_descontados: kgDescontados(descuentos),
  // peso que rige según contrato (el que se valoriza) y por qué regla
  kg_contrato: kgValorizado(d),
  regla_peso: d.regla_peso ?? null,
  fecha_recepcion: d.fecha_recepcion ?? null,
  observacion: d.observacion ?? null,
  precio_kg: num(d.precio_kg),
  valor: num(d.valor),
  obs_recepcion: d.obs_recepcion, recepcionado_el: d.recepcionado_el && fmtFecha(d.recepcionado_el),
  ep_folio: d.estados_pago?.folio ?? null, creado_por: d.creado_por,
  // obsoleto no vendido del que nace este despacho
  componente_id: d.componente_id ?? null,
  componente_codigo: d.comp?.codigo ?? null, componente_nombre: d.comp?.nombre ?? null,
  // transporte (Res. Ex. 154 del SII)
  transportista: d.transportista ?? null, transportista_rut: d.transportista_rut ?? null,
  patente_tracto: d.patente_tracto ?? null, patente_rampla: d.patente_rampla ?? null,
  // pesaje declarado en la recepción
  ticket_numero: d.ticket_numero ?? null, vale_numero: d.vale_numero ?? null,
  tara_kg: num(d.tara_kg),
  // bruto del ticket: neto + tara, cuando la romana pesó el camión completo
  bruto_kg: d.tara_kg != null && d.kg_destino != null ? Number(d.tara_kg) + Number(d.kg_destino) : null,
  // valorización en dólares
  precio_usd: num(d.precio_usd), dolar: num(d.dolar), valor_usd: num(d.valor_usd),
  precio_usd_tm: num(d.precio_usd_tm), con_madera: d.con_madera ?? null,
  // anulación
  anulada_el: d.anulada_el ? fmtFecha(d.anulada_el) : null,
  anulada_por: d.anulada_por ?? null, motivo_anulacion: d.motivo_anulacion ?? null,
  reemplazada_por: d.reemplazada_por ?? null,
  // descuentos por ítem
  descuentos: descuentos.map((x) => ({
    id: x.id, tipo: x.tipo, valor: Number(x.valor), glosa: x.glosa,
    etiqueta: TIPO_DESCUENTO[x.tipo] ?? x.tipo, creado_por: x.creado_por,
  })),
});

// El tipo 'clp' se agregó después de la primera versión de 0004. Si la base
// todavía tiene la restricción antigua, el rechazo dice qué hay que ejecutar,
// en vez de devolver el mensaje crudo de Postgres.
async function guardarDescuentos(filas) {
  try {
    return await q(supa.from('despacho_descuentos').insert(filas).select('id'));
  } catch (e) {
    if (/despacho_descuentos_tipo_check/.test(e.message)) {
      throw new Error('La base todavía no acepta descuentos en pesos: vuelva a ejecutar db/0004_operacion.sql');
    }
    throw e;
  }
}

// Descuentos de un conjunto de guías, en una sola consulta.
async function descuentosDe(ids) {
  if (!tiene.desc_item || !ids.length) return new Map();
  const rows = await q(supa.from('despacho_descuentos').select('*').in('despacho_id', ids).order('id'));
  const m = new Map();
  for (const x of rows) {
    if (!m.has(x.despacho_id)) m.set(x.despacho_id, []);
    m.get(x.despacho_id).push(x);
  }
  return m;
}

// Recalcula la valorización de una guía con los descuentos que tenga en ese
// momento. Se usa al recepcionar y cada vez que un descuento entra o sale.
async function revalorizar(id) {
  const d = await q(supa.from('despachos').select('*').eq('id', id).single());
  if (d.kg_destino == null) return d;
  const descuentos = tiene.desc_item
    ? await q(supa.from('despacho_descuentos').select('tipo,valor').eq('despacho_id', id))
    : [];
  // Los kilos descontados son parte de la regla del contrato (se restan del
  // pesaje de La Negra antes de compararlo con el de MEL): si cambian, la
  // regla se aplica de nuevo. Un peso acordado a mano se respeta tal cual.
  if (tiene.regla_peso && d.regla_peso !== 'acuerdo') {
    const regla = reglaPesoNeto(d.kg_origen, d.kg_destino, kgDescontados(descuentos), await contrato());
    const { cambios } = cambiosPorRegla(d, regla, descuentos);
    if (cambios) return q(supa.from('despachos').update(cambios).eq('id', id).select('*').single());
  }
  const v = valorizar({
    kg: kgValorizado(d), precio_usd_tm: num(d.precio_usd_tm),
    precio_usd: num(d.precio_usd), precio_kg: num(d.precio_kg),
    dolar: num(d.dolar), descuentos: descuentosSobreValor(descuentos),
  });
  return q(supa.from('despachos').update({
    valor: v.valor,
    ...(tiene.usd ? { valor_usd: v.valor_usd } : {}),
  }).eq('id', id).select('*').single());
}

// Nota automática de una recepción con diferencia de peso (la de antes de la
// regla y la que deja la regla). Una nota escrita por una persona no calza y
// se conserva tal cual.
const NOTA_AUTO = /^Diferencia de peso [\d.]+%( \(|$)/;
const rigeTxt = (regla) => (regla === 'mel' ? 'MEL' : regla === 'lampa' ? 'La Negra' : regla === 'acuerdo' ? 'lo ya acordado' : 'pendiente de acuerdo');

// Lo que cambia en una guía ya recepcionada cuando se le aplica la regla del
// contrato: el peso que rige, el estado (solo la franja de acuerdo manual
// queda observada), la nota automática y la valorización, con el precio, el
// dólar y los descuentos que la guía ya tenía congelados. Devuelve
// { error } si los kilos descontados no caben en el pesaje de La Negra. La
// regla llega de reglaPesoNeto(): su peso ya viene sin esos kilos.
function cambiosPorRegla(d, regla, descuentos = []) {
  const kgDesc = kgDescontados(descuentos);
  if (kgDesc > 0 && !(regla.kg > 0)) return { error: `los ${kgDesc} kg descontados no caben en el pesaje de La Negra` };
  const v = valorizar({
    kg: regla.kg, precio_usd_tm: num(d.precio_usd_tm), precio_usd: num(d.precio_usd),
    precio_kg: num(d.precio_kg), dolar: num(d.dolar), descuentos: descuentosSobreValor(descuentos),
  });
  const cambios = {
    kg_contrato: regla.kg, regla_peso: regla.regla,
    estado: regla.regla === 'pendiente' ? 'observado' : 'recepcionado',
    valor: v.valor, ...(tiene.usd ? { valor_usd: v.valor_usd } : {}),
  };
  if (!d.obs_recepcion || NOTA_AUTO.test(d.obs_recepcion)) {
    cambios.obs_recepcion = regla.dif_pct > 0 ? regla.texto : null;
  }
  return { cambios };
}

// La regla del contrato sobre las recepciones que no la tienen: las que se
// registraron antes de que existiera (0019) seguían valorizadas con el peso de
// La Negra y, si diferían más de 2%, observadas a la espera de que alguien las
// resolviera a mano. El contrato ya dice qué peso manda, así que se corrigen
// solas: hasta la tolerancia de MEL rige MEL, desde la de Lampa rige La Negra.
// La franja intermedia sigue necesitando el acuerdo de las partes: queda
// observada si nadie la resolvió, y si el ITO ya la había validado se respeta
// esa decisión como acuerdo. No se tocan las guías anuladas ni las que ya
// están en un estado de pago. Corre al arrancar y con el barrido periódico
// (jobs.js); con `simular` solo informa lo que haría.
//
// También repasa las recepciones con kilos descontados (madera, pallets): la
// regla se les aplicaba comparando el pesaje de La Negra con la madera puesta,
// de modo que una guía cuya única diferencia era la madera quedaba «por
// acordar» o con «rige La Negra». Se dejan como las deja reglaPesoNeto(). Un
// peso acordado a mano no se toca.
export async function aplicarReglaAnteriores({ simular = false } = {}) {
  if (!tiene.regla_peso) return [];
  const base = () => supa.from('despachos').select('*')
    .not('kg_destino', 'is', null).is('ep_id', null).in('estado', ['recepcionado', 'observado']);
  const descKg = tiene.desc_item
    ? await q(supa.from('despacho_descuentos').select('despacho_id').eq('tipo', 'kg').limit(5000))
    : [];
  const idsConKg = [...new Set(descKg.map((x) => x.despacho_id))];
  const [sinRegla, conKg] = await Promise.all([
    q(base().is('regla_peso', null).order('id')),
    idsConKg.length ? q(base().in('id', idsConKg).not('regla_peso', 'is', null).neq('regla_peso', 'acuerdo').order('id')) : [],
  ]);
  const guias = [...sinRegla, ...conKg];
  if (!guias.length) return [];
  const cfg = await contrato();
  const descDe = new Map();
  if (tiene.desc_item) {
    const filas = await q(supa.from('despacho_descuentos').select('despacho_id,tipo,valor').in('despacho_id', guias.map((g) => g.id)));
    for (const x of filas) {
      if (!descDe.has(x.despacho_id)) descDe.set(x.despacho_id, []);
      descDe.get(x.despacho_id).push(x);
    }
  }
  const hechas = [];
  for (const d of guias) {
    const descuentos = descDe.get(d.id) ?? [];
    const kgDesc = kgDescontados(descuentos);
    let regla = reglaPesoNeto(d.kg_origen, d.kg_destino, kgDesc, cfg);
    // Franja de acuerdo ya validada por el ITO: se mantiene lo que se valorizó.
    if (d.regla_peso == null && regla.regla === 'pendiente' && d.estado === 'recepcionado') regla = { ...regla, regla: 'acuerdo' };
    const { cambios, error } = cambiosPorRegla(d, regla, descuentos);
    // Una guía que ya tenía regla solo se toca si algo cambia de verdad.
    if (d.regla_peso != null && !error && cambios.regla_peso === d.regla_peso
      && cambios.kg_contrato === num(d.kg_contrato) && cambios.valor === num(d.valor) && cambios.estado === d.estado) continue;
    const fila = {
      guia: d.guia, kg_origen: Number(d.kg_origen), kg_destino: Number(d.kg_destino), kg_descontados: kgDesc, dif_pct: regla.dif_pct,
      regla: [d.regla_peso ?? null, regla.regla], kg_contrato: [num(d.kg_contrato), regla.kg],
      estado: [d.estado, cambios?.estado ?? d.estado], valor: [num(d.valor), cambios?.valor ?? num(d.valor)],
      error: error ?? null,
    };
    hechas.push(fila);
    if (error) { console.error(`[GEA] regla de pesos: ${d.guia} sin aplicar, ${error}`); continue; }
    if (regla.regla === 'acuerdo') delete cambios.obs_recepcion;   // la nota es la resolución del ITO
    if (simular) continue;
    const ok = await q(supa.from('despachos').update(cambios).eq('id', d.id).is('ep_id', null).select('id'));
    if (!ok.length) continue;
    await audit('Sistema', 'sistema',
      d.regla_peso == null ? 'Aplicó la regla de pesos del contrato a una recepción anterior'
        : 'Aplicó la regla de pesos descontando los kilos que no son material',
      `${d.guia} · MEL ${fila.kg_origen} kg, La Negra ${fila.kg_destino} kg${kgDesc ? ` menos ${kgDesc} kg descontados` : ''} (${regla.dif_pct.toFixed(2)}%) · rige ${rigeTxt(regla.regla)}: ${regla.kg} kg`
      + (cambios.estado !== d.estado ? ` · estado ${d.estado} → ${cambios.estado}` : '')
      + (cambios.valor !== num(d.valor) ? ` · valor ${d.valor} → ${cambios.valor}` : ''));
  }
  if (!simular && hechas.length) console.log(`[GEA] regla de pesos: aplicada a ${hechas.filter((x) => !x.error).length} recepción(es)`);
  return hechas;
}

// El dólar de una recepción es el publicado para la fecha de su guía (o el
// último anterior, si ese día no hubo publicación). Al recepcionar puede no
// estar disponible —todavía no sale el del día, o las fuentes no responden— y
// la guía queda valorizada con el último que había: un valor provisorio. Esto
// lo vuelve definitivo: sincroniza la serie y revaloriza cada recepción cuyo
// dólar no sea el de su fecha, con el precio, el peso y los descuentos que ya
// tenía. Solo toca fechas con publicación ya firme, y nunca guías anuladas ni
// en un estado de pago. Nació de las 20 guías que entre oct y nov-2026
// quedaron con un dólar arrastrado de días anteriores sin que nadie lo notara.
// Corre al arrancar, cada hora (jobs.js) y antes de generar un EP.
const DIAS_SIN_PUBLICAR = 10;   // el mismo hueco máximo que recorre valorDolar()
//
// De paso comprueba que el valor guardado de cada recepción sea el que resulta
// de su peso, su precio, su dólar y sus descuentos, y lo corrige si no. Existe
// porque el 13-nov-2026 este barrido y el de la regla de pesos corrieron a la
// vez sobre las mismas guías: uno dejó el dólar nuevo y el otro, que había
// leído la guía antes, le escribió encima un valor calculado con el dólar
// viejo. Comparar solo el dólar no lo veía; ahora se compara también el valor,
// y los dos barridos corren uno después del otro (jobs.js).
export async function corregirDolarRecepciones({ simular = false } = {}) {
  if (!tiene.usd) return { ok: false, hechas: [] };
  const guias = await q(supa.from('despachos').select('*')
    .not('kg_destino', 'is', null).is('ep_id', null)
    .in('estado', ['recepcionado', 'observado']).order('id').limit(5000));
  const anios = [hoy().slice(0, 4), ...guias.map((g) => String(g.fecha).slice(0, 4))];
  const sinc = await sincronizarDolar({ anios, simular });
  if (!sinc.ok) console.error('[GEA] dólar: ninguna fuente respondió (SII, mindicador); se reintenta en la próxima pasada');
  else if (sinc.nuevos && !simular) console.log(`[GEA] dólar: ${sinc.nuevos} fecha(s) nueva(s) desde ${sinc.fuente}; última publicación ${sinc.ultima}`);

  const fechas = sinc.ok ? [...sinc.serie.keys()].sort() : [];
  // Última publicación hasta esa fecha, por búsqueda binaria.
  const oficial = (fecha) => {
    let a = 0, b = fechas.length - 1, r = -1;
    while (a <= b) { const m = (a + b) >> 1; if (fechas[m] <= fecha) { r = m; a = m + 1; } else b = m - 1; }
    return r < 0 ? null : { fecha: fechas[r], valor: sinc.serie.get(fechas[r]) };
  };
  const dias = (a, b) => Math.round((new Date(`${b}T12:00:00Z`) - new Date(`${a}T12:00:00Z`)) / 86400000);
  // Dólar definitivo de una guía, o null si todavía no se puede afirmar: sin
  // fuentes, o con una fecha cuya publicación aún puede aparecer.
  const dolarFirme = (d) => {
    if (!sinc.ok || d.dolar == null || (d.precio_usd_tm == null && d.precio_usd == null)) return null;
    if (d.fecha > sinc.ultima) return null;
    const o = oficial(d.fecha);
    return o && dias(o.fecha, d.fecha) <= DIAS_SIN_PUBLICAR ? o : null;
  };

  const descDe = new Map();
  if (tiene.desc_item) {
    const filas = await q(supa.from('despacho_descuentos').select('despacho_id,tipo,valor').limit(10000));
    for (const x of filas) {
      if (!descDe.has(x.despacho_id)) descDe.set(x.despacho_id, []);
      descDe.get(x.despacho_id).push(x);
    }
  }
  const hechas = [];
  for (const d of guias) {
    // Sin el peso que rige todavía no hay nada que comprobar: lo pone primero
    // aplicarReglaAnteriores().
    if (tiene.regla_peso && d.kg_contrato == null) continue;
    const o = dolarFirme(d);
    const cambiaDolar = !!o && Math.abs(o.valor - Number(d.dolar)) >= 0.005;
    const dolar = cambiaDolar ? o.valor : num(d.dolar);
    const v = valorizar({
      kg: kgValorizado(d), precio_usd_tm: num(d.precio_usd_tm), precio_usd: num(d.precio_usd),
      precio_kg: num(d.precio_kg), dolar, descuentos: descuentosSobreValor(descDe.get(d.id) ?? []),
    });
    if (!cambiaDolar && v.valor === num(d.valor)) continue;
    hechas.push({ guia: d.guia, fecha: d.fecha, dolar: [num(d.dolar), dolar], del: o?.fecha ?? null, valor: [num(d.valor), v.valor] });
    if (simular) continue;
    const ok = await q(supa.from('despachos').update({ ...(cambiaDolar ? { dolar } : {}), valor: v.valor, valor_usd: v.valor_usd })
      .eq('id', d.id).is('ep_id', null).select('id'));
    if (!ok.length) continue;   // entró a un EP mientras tanto: ya no se toca
    await audit('Sistema', 'sistema',
      cambiaDolar ? 'Corrigió el dólar de una recepción' : 'Corrigió el valor de una recepción',
      cambiaDolar
        ? `${d.guia} · guía del ${d.fecha} · dólar $${Number(d.dolar)} → $${o.valor}`
          + `${o.fecha !== d.fecha ? ` (publicado el ${o.fecha})` : ''} · valor $${d.valor} → $${v.valor}`
        : `${d.guia} · el valor guardado no era el de su peso, precio y dólar · valor $${d.valor} → $${v.valor}`);
  }
  if (!simular && hechas.length) console.log(`[GEA] valorización: ${hechas.length} recepción(es) corregida(s)`);
  return { ok: sinc.ok, hechas };
}

// Los dos repasos de valorización, siempre en este orden y nunca dos a la vez:
// primero el peso que rige, después el dólar y la coherencia del valor. Cada
// uno lee las guías y escribe sobre ellas; corriendo en paralelo, el que había
// leído antes pisa lo que el otro acaba de corregir. Lo llaman el barrido
// horario (jobs.js) y la generación de un EP; si ya hay una pasada en curso,
// el segundo espera a esa misma en vez de lanzar otra.
let repasoEnCurso = null;
export function repasarValorizacion() {
  repasoEnCurso ??= (async () => {
    try {
      const regla = await aplicarReglaAnteriores();
      const dolar = await corregirDolarRecepciones();
      return { regla, dolar };
    } finally {
      repasoEnCurso = null;
    }
  })();
  return repasoEnCurso;
}

/* ---------- despachos MEL → La Negra ---------- */

// Hasta 1.000 guías: el buscador por N° de guía de la pantalla filtra sobre
// lo cargado, y con 300 una guía de hace unos meses quedaba fuera de alcance.
r.get('/despachos', auth(), ah(async (_req, res) => {
  const rows = await q(supa.from('despachos').select(despSel()).order('id', { ascending: false }).limit(1000));
  const desc = await descuentosDe(rows.map((d) => d.id));
  res.json(rows.map((d) => view(d, desc.get(d.id) ?? [])));
}));

// Datos de transporte que la Res. Ex. 154 del SII exige en la guía a contar
// del 1-nov-2026. Se digitan del documento: la plataforma no los deduce.
const transporteDe = (b) => (tiene.transporte ? {
  transportista: (b.transportista || '').trim() || null,
  transportista_rut: (b.transportista_rut || '').trim().toUpperCase() || null,
  patente_tracto: (b.patente_tracto || '').trim().toUpperCase() || null,
  patente_rampla: (b.patente_rampla || '').trim().toUpperCase() || null,
} : {});

r.post('/despachos', auth('limpieza', 'ito', 'coordinador'), subir.fields(CAMPOS_EVIDENCIA), ah(async (req, res) => {
  const { patio_id, categoria_id, kg_origen, guia_mel, fecha } = req.body || {};
  if (!patio_id || !categoria_id || !(Number(kg_origen) > 0)) {
    return res.status(400).json({ error: 'Patio, categoría y peso de báscula son obligatorios' });
  }
  // La guía de despacho de MEL y su fecha se digitan del documento en papel:
  // la plataforma no los deduce ni los lee de la fotografía.
  if (fecha && !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
    return res.status(400).json({ error: 'Fecha inválida' });
  }
  // Tara del camión en la báscula de origen (opcional). El neto declarado por
  // MEL sigue siendo kg_origen; la tara solo respalda el bruto del ticket.
  const taraOrigen = Number(req.body?.tara_origen_kg);
  if (req.body?.tara_origen_kg && !(taraOrigen > 0)) {
    return res.status(400).json({ error: 'La tara debe ser un peso mayor que cero' });
  }
  const archivos = Object.entries(req.files ?? {})
    .flatMap(([tipo, lista]) => lista.map((f, i) => ({ tipo, n: i + 1, f })));
  const guia = await folioInterno();
  // Alternativa del contrato (A sin madera / B con madera): la declara quien
  // despacha, porque es quien ve como sale la carga del patio. Quien recibe en
  // La Negra la confirma o la corrige, y recien ahi se congela el precio.
  const conMaderaOrigen = ['true', '1', 'on', 'si', 'sí'].includes(String(req.body?.con_madera ?? '').toLowerCase());
  const row = await q(supa.from('despachos').insert({
    guia, patio_id: Number(patio_id), categoria_id: Number(categoria_id), kg_origen: Number(kg_origen),
    ...(tiene.guia_mel ? { guia_mel: (guia_mel || '').trim() || null } : {}),
    ...(tiene.tm ? { con_madera: conMaderaOrigen } : {}),
    ...(tiene.desp_obs ? { observacion: (req.body?.observacion || '').trim() || null } : {}),
    ...(fecha ? { fecha } : {}),
    ...(tiene.tara_origen && taraOrigen > 0 ? { tara_origen_kg: taraOrigen } : {}),
    ...transporteDe(req.body || {}),
    fotos: archivos.length, creado_por: req.user.name,
  }).select(despSel()).single());

  for (const [tipo, lista] of Object.entries(req.files ?? {})) {
    await subirEvidencia(row.id, tipo, lista, req.user);
  }
  const resumen = Object.keys(req.files ?? {}).map((t) => EVIDENCIA[t]).join(', ');
  await audit(req.user.name, req.user.role, 'Registró despacho a La Negra',
    `${guia}${row.guia_mel ? ` (guía MEL ${row.guia_mel})` : ''} · ${kg_origen} kg${resumen ? ' · respaldo: ' + resumen : ''}`);
  res.json(view(row));
}));

// URLs firmadas (1 hora) de la evidencia de una guía, etiquetada por tipo.
r.get('/despachos/:id/evidencia', auth(), ah(async (req, res) => {
  const carpeta = `GD/${Number(req.params.id)}`;
  const { data: lista, error } = await supa.storage.from('evidencia').list(carpeta);
  if (error) throw new Error(error.message);
  if (!lista?.length) return res.json({ archivos: [] });
  const { data: firmadas, error: e2 } = await supa.storage.from('evidencia')
    .createSignedUrls(lista.map((f) => `${carpeta}/${f.name}`), 3600);
  if (e2) throw new Error(e2.message);
  // createSignedUrls responde en el mismo orden que se pidió: de ahí sale el nombre.
  // Se devuelven en el orden del proceso (guía, báscula, carga), no alfabético.
  const orden = Object.keys(EVIDENCIA);
  const archivos = firmadas
    .map((f, i) => ({ url: f.signedUrl, tipo: lista[i].name.split('-')[0] }))
    .filter((f) => f.url)
    .map((f) => ({ ...f, etiqueta: EVIDENCIA[f.tipo] ?? 'Evidencia adjunta' }))
    .sort((a, b) => (orden.indexOf(a.tipo) + 1 || 99) - (orden.indexOf(b.tipo) + 1 || 99));
  res.json({ archivos });
}));

// Recepción y pesaje en La Negra. Es una declaración INDEPENDIENTE: el vendor
// pesa en su propia báscula y registra ese peso, que puede adjuntar con el
// ticket de su romana. La plataforma conserva los dos pesajes y compara; una
// diferencia mayor al 2% deja la guía observada para el ITO.
// El vendor puede además reclasificar ("reducir") la carga: el precio se
// congela con la categoría final al momento de la recepción.
r.post('/despachos/:id/recepcionar', auth('vendor', 'ito', 'coordinador'),
  subir.fields([{ name: 'recepcion', maxCount: 2 }]), ah(async (req, res) => {
  const kg = Number(req.body?.kg_destino);
  if (!(kg > 0)) return res.status(400).json({ error: 'Ingrese el peso validado en báscula de La Negra' });

  const d = await q(supa.from('despachos').select('*').eq('id', req.params.id).single());
  if (d.estado === 'anulado') return res.status(409).json({ error: 'La guía está anulada' });
  if (d.estado === 'pendiente_guia') {
    return res.status(409).json({ error: 'El despacho aún no sale del patio: primero se completa su guía de despacho MEL' });
  }
  if (d.estado !== 'en_transito') return res.status(409).json({ error: 'El despacho ya fue recepcionado' });

  const tara = Number(req.body?.tara_kg);
  if (req.body?.tara_kg && !(tara > 0)) return res.status(400).json({ error: 'La tara debe ser un peso mayor que cero' });
  // Fecha en que se recibió la carga, digitada del ticket: la marca de tiempo
  // del sistema dice cuándo se registró, que no siempre es el mismo día.
  const fechaRecepcion = (req.body?.fecha_recepcion || '').trim();
  if (fechaRecepcion && !esFecha(fechaRecepcion)) return res.status(400).json({ error: 'Fecha de recepción inválida' });

  // Descuentos aplicados en el mismo acto de recepcionar, si los hay. Los
  // kilos descontados (madera, pallets) salen del pesaje de La Negra, así que
  // se revisan contra ese peso.
  let descuentos = [];
  if (req.body?.descuentos) {
    try { descuentos = JSON.parse(req.body.descuentos); } catch { descuentos = []; }
    if (!Array.isArray(descuentos)) descuentos = [];
    descuentos = descuentos
      .filter((x) => TIPO_DESCUENTO[x?.tipo] && Number(x.valor) > 0 && (x.glosa || '').trim())
      .map((x) => ({ tipo: x.tipo, valor: Number(x.valor), glosa: String(x.glosa).trim() }));
    for (const x of descuentos) {
      const mal = revisarDescuento(x, kg);
      if (mal) return res.status(400).json({ error: mal });
    }
    if (kgDescontados(descuentos) >= kg) {
      return res.status(400).json({ error: 'Los kilos descontados no pueden igualar ni superar el peso recibido' });
    }
  }

  // Regla del contrato: según la diferencia entre el pesaje de MEL y el de La
  // Negra (sin los kilos descontados), se valoriza uno u otro, o queda
  // pendiente de acuerdo. Los dos pesajes se guardan igual; la regla solo
  // decide cuál manda.
  const regla = tiene.regla_peso ? reglaPesoNeto(d.kg_origen, kg, kgDescontados(descuentos), await contrato()) : null;
  const kgValor = regla ? regla.kg : kg;

  const catFinal = Number(req.body?.categoria_final_id) || Number(d.categoria_id);
  const precio = await precioVigente(catFinal, d.fecha, tiene.usd, tiene.tm);

  // Alternativa A (sin madera) o B (con madera): lo declara quien recibe, según
  // cómo llegó la carga, y queda congelado con la guía.
  const conMadera = tiene.tm && ['true', '1', 'on', 'si', 'sí'].includes(String(req.body?.con_madera ?? '').toLowerCase());
  const precioTm = !tiene.tm ? null
    : conMadera ? (precio.precio_usd_tm_madera ?? precio.precio_usd_tm)
    : precio.precio_usd_tm;

  // El tipo de cambio es el de la fecha de la guía y se guarda con ella. Si
  // ese día todavía no tiene publicación se usa el último conocido, y
  // corregirDolarRecepciones() lo reemplaza cuando aparezca el definitivo.
  const enDolares = precioTm != null || precio.precio_usd != null;
  const dol = enDolares ? await valorDolar(d.fecha) : null;
  if (enDolares && !dol) {
    return res.status(503).json({ error: 'No hay valor del dólar disponible para la fecha de la guía. Regístrelo en Valorización y reintente.' });
  }
  const v = valorizar({
    kg: kgValor, precio_usd_tm: precioTm, precio_usd: precio.precio_usd, precio_kg: precio.precio_kg,
    dolar: dol?.valor ?? null, descuentos: descuentosSobreValor(descuentos),
  });

  const dif = regla ? regla.dif_pct / 100 : Math.abs((kg - Number(d.kg_origen)) / Number(d.kg_origen));
  // Con la regla del contrato solo queda observada la franja intermedia, que
  // espera el acuerdo entre MEL y Lampa; sin ella (base sin 0019), toda
  // diferencia sobre 2% como antes.
  const observado = regla ? regla.regla === 'pendiente' : dif > 0.02;
  const notaAuto = regla
    ? (dif > 0 ? regla.texto : null)
    : (observado ? `Diferencia de peso ${(dif * 100).toFixed(2)}%` : null);
  const fotos = await subirEvidencia(d.id, 'recepcion', req.files?.recepcion);

  await q(supa.from('despachos').update({
    kg_destino: kg,
    ...(regla ? { kg_contrato: kgValor, regla_peso: regla.regla } : {}),
    ...(tiene.fecha_recepcion ? { fecha_recepcion: fechaRecepcion || null } : {}),
    categoria_final_id: catFinal === Number(d.categoria_id) ? null : catFinal,
    estado: observado ? 'observado' : 'recepcionado',
    obs_recepcion: req.body?.observacion || notaAuto,
    precio_kg: precio.precio_kg,
    valor: v.valor,
    ...(tiene.usd ? { precio_usd: precio.precio_usd, dolar: dol?.valor ?? null, valor_usd: v.valor_usd } : {}),
    ...(tiene.tm ? { con_madera: conMadera, precio_usd_tm: precioTm } : {}),
    ...(tiene.pesaje ? {
      ticket_numero: (req.body?.ticket_numero || '').trim() || null,
      vale_numero: (req.body?.vale_numero || '').trim() || null,
      tara_kg: tara > 0 ? tara : null,
    } : {}),
    fotos: Number(d.fotos ?? 0) + fotos,
    recepcionado_por: req.user.name,
    recepcionado_el: new Date().toISOString(),
  }).eq('id', req.params.id).select('id').single());

  if (descuentos.length && tiene.desc_item) {
    await guardarDescuentos(descuentos.map((x) => ({ ...x, despacho_id: d.id, creado_por: req.user.name })));
  }
  const row = await q(supa.from('despachos').select(despSel()).eq('id', d.id).single());
  const desc = await descuentosDe([d.id]);

  const rige = regla ? ` · rige ${regla.regla === 'mel' ? 'MEL' : regla.regla === 'lampa' ? 'La Negra' : 'pendiente de acuerdo'} (${regla.dif_pct.toFixed(2)}%): ${kgValor} kg valorizados` : '';
  await audit(req.user.name, req.user.role,
    observado ? (regla ? 'Recepción observada en La Negra (diferencia por acordar)' : 'Recepción observada en La Negra (dif. > 2%)')
      : 'Recepción validada en La Negra',
    `${row.guia} · ${kg} kg${fechaRecepcion ? ` · recibida el ${fechaRecepcion}` : ''}${rige}${descuentos.length ? ` · ${descuentos.length} descuento(s)` : ''}` +
    `${precioTm != null ? ` · USD ${Number(precioTm).toFixed(2)}/TM (${conMadera ? 'con' : 'sin'} madera) a $${Number(dol.valor).toFixed(2)} ($${precioKgClp(precioTm, dol.valor).toFixed(2)}/kg)`
      : dol ? ` · USD ${precio.precio_usd}/kg a $${dol.valor}` : ''}`
    // Dólar de otro día: queda provisorio y corregirDolarRecepciones() lo
    // reemplaza cuando se publique el de la fecha de la guía.
    + (dol?.estimado && dol.fecha !== d.fecha ? ` (dólar del ${dol.fecha}, provisorio)` : ''));
  res.json(view(row, desc.get(d.id) ?? []));
}));

/* ---------- descuentos por ítem sobre una recepción ---------- */

const puedeDescontar = (d) => ['recepcionado', 'observado'].includes(d.estado) && !d.ep_id;

r.post('/despachos/:id/descuentos', auth('vendor', 'ito', 'coordinador'), ah(async (req, res) => {
  if (!tiene.desc_item) return res.status(503).json({ error: 'Esta función requiere aplicar db/0004_operacion.sql en la base de datos' });
  const { tipo, valor, glosa } = req.body || {};
  if (!TIPO_DESCUENTO[tipo] || !(Number(valor) > 0) || !(glosa || '').trim()) {
    return res.status(400).json({ error: 'Tipo, monto válido y glosa son obligatorios' });
  }
  const d = await q(supa.from('despachos').select('*').eq('id', req.params.id).single());
  if (!puedeDescontar(d)) {
    return res.status(409).json({ error: d.ep_id ? 'La guía ya está en un estado de pago' : 'La guía aún no se recepciona' });
  }
  // Los kilos descontados salen del pesaje de La Negra: tienen que caber en él
  // junto con los que la guía ya tiene.
  const mal = revisarDescuento({ tipo, valor }, tiene.regla_peso ? Number(d.kg_destino) : kgValorizado(d));
  if (mal) return res.status(400).json({ error: mal });
  if (tipo === 'kg' && tiene.regla_peso) {
    const previos = await q(supa.from('despacho_descuentos').select('tipo,valor').eq('despacho_id', d.id));
    if (kgDescontados(previos) + Number(valor) >= Number(d.kg_destino)) {
      return res.status(400).json({ error: 'Los kilos descontados no pueden igualar ni superar el peso recibido en La Negra' });
    }
  }
  await guardarDescuentos({ despacho_id: d.id, tipo, valor: Number(valor), glosa: String(glosa).trim(), creado_por: req.user.name });
  await revalorizar(d.id);
  const row = await q(supa.from('despachos').select(despSel()).eq('id', d.id).single());
  const desc = await descuentosDe([d.id]);
  await audit(req.user.name, req.user.role, 'Aplicó descuento a una recepción',
    `${row.guia} · ${TIPO_DESCUENTO[tipo]} ${valor} · ${glosa}`);
  res.json(view(row, desc.get(d.id) ?? []));
}));

r.delete('/despachos/:id/descuentos/:descId', auth('ito', 'coordinador'), ah(async (req, res) => {
  if (!tiene.desc_item) return res.status(503).json({ error: 'Esta función requiere aplicar db/0004_operacion.sql en la base de datos' });
  const d = await q(supa.from('despachos').select('*').eq('id', req.params.id).single());
  if (!puedeDescontar(d)) return res.status(409).json({ error: 'La guía ya no admite cambios de descuentos' });
  await q(supa.from('despacho_descuentos').delete()
    .eq('id', req.params.descId).eq('despacho_id', d.id).select('id'));
  await revalorizar(d.id);
  const row = await q(supa.from('despachos').select(despSel()).eq('id', d.id).single());
  const desc = await descuentosDe([d.id]);
  await audit(req.user.name, req.user.role, 'Quitó un descuento de una recepción', row.guia);
  res.json(view(row, desc.get(d.id) ?? []));
}));

/* ---------- anulación y reemplazo de guías ---------- */

// Una guía no se borra: se anula con motivo y queda en el libro. El folio
// sigue consumido, igual que una guía de papel anulada. Opcionalmente se emite
// en el acto la guía que la reemplaza, copiando los datos del despacho.
// Limpieza registra el despacho, asi que tambien corrige y anula el suyo: un
// error de digitacion no deberia necesitar al ITO. Los limites siguen siendo
// los mismos para todos —no se toca una guia anulada ni una que ya esta en un
// estado de pago—, y la anulacion siempre exige motivo y queda en bitacora.
r.post('/despachos/:id/anular', auth('limpieza', 'ito', 'coordinador'), ah(async (req, res) => {
  if (!tiene.anulacion) return res.status(503).json({ error: 'Esta función requiere aplicar db/0004_operacion.sql en la base de datos' });
  const motivo = (req.body?.motivo || '').trim();
  if (!motivo) return res.status(400).json({ error: 'El motivo de la anulación es obligatorio' });

  const d = await q(supa.from('despachos').select('*').eq('id', req.params.id).single());
  if (d.estado === 'anulado') return res.status(409).json({ error: 'La guía ya está anulada' });
  if (d.ep_id) {
    const ep = await q(supa.from('estados_pago').select('folio,estado').eq('id', d.ep_id).single());
    return res.status(409).json({
      error: `La guía está incluida en el estado de pago ${ep.folio} (${ep.estado}). Sáquela de ese EP antes de anularla.`,
    });
  }

  // Reemplazo: nace una guía nueva con folio propio y los datos corregidos.
  let nueva = null;
  if (req.body?.reemplazar) {
    const b = req.body.nueva || {};
    const guia = await folioInterno();
    nueva = await q(supa.from('despachos').insert({
      guia,
      patio_id: Number(b.patio_id) || d.patio_id,
      categoria_id: Number(b.categoria_id) || d.categoria_id,
      kg_origen: Number(b.kg_origen) > 0 ? Number(b.kg_origen) : Number(d.kg_origen),
      fecha: /^\d{4}-\d{2}-\d{2}$/.test(b.fecha || '') ? b.fecha : d.fecha,
      ...(tiene.guia_mel ? { guia_mel: (b.guia_mel || '').trim() || d.guia_mel } : {}),
      ...(tiene.transporte ? {
        transportista: b.transportista ?? d.transportista,
        transportista_rut: b.transportista_rut ?? d.transportista_rut,
        patente_tracto: b.patente_tracto ?? d.patente_tracto,
        patente_rampla: b.patente_rampla ?? d.patente_rampla,
      } : {}),
      fotos: 0, creado_por: req.user.name,
    }).select('*').single());
  }

  const row = await q(supa.from('despachos').update({
    estado: 'anulado',
    anulada_el: new Date().toISOString(),
    anulada_por: req.user.name,
    motivo_anulacion: motivo,
    reemplazada_por: nueva?.id ?? null,
  }).eq('id', d.id).select(despSel()).single());

  await audit(req.user.name, req.user.role, 'Anuló una guía de despacho',
    `${row.guia} · ${motivo}${nueva ? ` · reemplazada por ${nueva.guia}` : ''}`);
  res.json({ anulada: view(row), reemplazo: nueva ? view(nueva) : null });
}));

// Resolución de una diferencia de pesaje. Dos usos, con la misma justificación
// obligatoria y la misma bitácora:
//   · una recepción observada (franja intermedia del contrato, o >2% en bases
//     sin 0019) se valida: en la franja hay que decir qué peso se acordó;
//   · una recepción ya validada con diferencia se AJUSTA: el ITO de MEL o el
//     auditor de Lampa fijan a mano el peso que rige, aunque la regla ya
//     hubiera elegido uno. El precio congelado no se toca; se revaloriza con
//     los descuentos que la guía ya tiene.
// La hacen el ITO o el coordinador por MEL, y el usuario de Lampa por el vendor.
r.post('/despachos/:id/resolver', auth('ito', 'coordinador', 'lampa'), ah(async (req, res) => {
  const obs = (req.body?.observacion || '').trim();
  if (!obs) return res.status(400).json({ error: 'Indique cómo se resolvió la diferencia' });
  const d = await q(supa.from('despachos').select('*').eq('id', Number(req.params.id) || 0).maybeSingle());
  if (!d) return res.status(404).json({ error: 'Guía no encontrada' });
  if (d.estado === 'anulado') return res.status(409).json({ error: 'La guía está anulada' });
  if (!['observado', 'recepcionado'].includes(d.estado)) {
    return res.status(409).json({ error: 'La guía todavía no se recepciona: no hay diferencia que resolver' });
  }
  if (d.ep_id) {
    const ep = await q(supa.from('estados_pago').select('folio,estado').eq('id', d.ep_id).single());
    return res.status(409).json({ error: `La guía está en el estado de pago ${ep.folio} (${ep.estado}). Sáquela de ese EP antes de ajustarla.` });
  }

  const cambios = { estado: 'recepcionado', obs_recepcion: obs };
  const bitacora = [];
  const pedido = req.body?.kg_contrato;
  if (pedido !== undefined && pedido !== null && pedido !== '') {
    if (!tiene.regla_peso) return res.status(503).json({ error: 'Esta función requiere aplicar db/0019_regla_peso.sql en la base de datos' });
    const kgAcordado = Number(pedido);
    if (!(kgAcordado > 0)) return res.status(400).json({ error: 'El peso acordado debe ser mayor que cero' });
    {
      // El peso acordado es el que se valoriza, tal cual se escribe: los kilos
      // descontados en La Negra (madera, pallets) no se le restan otra vez.
      // Restarlos era el error que dejaba una guía ajustada al peso de MEL
      // valorizada por debajo de ese peso.
      const descuentos = tiene.desc_item
        ? await q(supa.from('despacho_descuentos').select('tipo,valor').eq('despacho_id', d.id))
        : [];
      const v = valorizar({
        kg: kgAcordado, precio_usd_tm: num(d.precio_usd_tm), precio_usd: num(d.precio_usd),
        precio_kg: num(d.precio_kg), dolar: num(d.dolar), descuentos: descuentosSobreValor(descuentos),
      });
      cambios.valor = v.valor;
      if (tiene.usd) cambios.valor_usd = v.valor_usd;
      if (kgAcordado !== kgValorizado(d)) bitacora.push(`kg que rigen ${kgValorizado(d)} → ${kgAcordado}`);
      if (v.valor !== num(d.valor)) bitacora.push(`valor ${d.valor} → ${v.valor}`);
    }
    cambios.kg_contrato = kgAcordado;
    cambios.regla_peso = 'acuerdo';
  } else if (d.estado === 'observado' && d.regla_peso === 'pendiente') {
    return res.status(400).json({ error: 'Indique el peso acordado entre MEL y Lampa: la diferencia está en la franja que el contrato deja a acuerdo' });
  } else if (d.estado === 'recepcionado') {
    return res.status(400).json({ error: 'La guía ya está validada: para ajustar la diferencia indique el peso que rige' });
  }
  if (d.estado === 'observado') bitacora.push('estado → recepcionado');

  const row = await q(supa.from('despachos').update(cambios).eq('id', d.id).select(despSel()).single());
  const desc = await descuentosDe([d.id]);
  await audit(req.user.name, req.user.role,
    d.estado === 'observado' ? 'Resolvió recepción observada' : 'Ajustó la diferencia de peso de una recepción',
    `${row.guia}${bitacora.length ? ` · ${bitacora.join(' · ')}` : ''} · ${obs}`);
  res.json(view(row, desc.get(d.id) ?? []));
}));

// Corrección de datos de digitación de una guía, MIENTRAS no haya entrado a un
// estado de pago. No se editan los kilos ni el precio de la recepción (eso
// altera lo valorizado: para eso se anula y se rehace); solo los datos del
// documento de origen: guía MEL, fecha, patio, categoría, transporte y tara.
// Corrección de la recepción ya aceptada. Es el otro lado de la observación de
// MEL: el despacho se podía corregir, la recepción no, y la única salida era
// anular la guía entera y rehacerla por un error de digitación en la báscula.
//
// Mueve plata, así que es más estricta que la corrección del despacho: la hace
// el ITO o el coordinador (no el vendor que la digitó), exige motivo, y todo
// queda en bitácora con el antes y el después.
//
// El precio y el dólar NO se recalculan: quedaron congelados al recepcionar y
// se reusan tal cual. Corregir un peso cambia los kilos, no lo que valía el
// material ese día.
//
// En el mismo acto se pueden agregar descuentos por diferencias (humedad,
// material ajeno, mermas) que no se cargaron al recepcionar, o quitar los que
// estaban de más: `descuentos` trae los nuevos y `quitar_descuentos` los ids
// que salen. Van con el mismo motivo y en la misma línea de bitácora.
r.patch('/despachos/:id/recepcion', auth('ito', 'coordinador'), ah(async (req, res) => {
  const motivo = (req.body?.motivo || '').trim();
  if (!motivo) return res.status(400).json({ error: 'El motivo de la corrección es obligatorio' });

  const d = await q(supa.from('despachos').select('*').eq('id', req.params.id).single());
  if (d.estado === 'anulado') return res.status(409).json({ error: 'La guía está anulada; no se corrige' });
  if (!['recepcionado', 'observado'].includes(d.estado)) {
    return res.status(409).json({ error: 'Esta guía todavía no se recepciona: no hay recepción que corregir' });
  }
  if (d.ep_id) {
    const ep = await q(supa.from('estados_pago').select('folio,estado').eq('id', d.ep_id).single());
    return res.status(409).json({ error: `La guía está en el estado de pago ${ep.folio} (${ep.estado}). Sáquela de ese EP antes de corregirla.` });
  }

  const cambios = {};
  const bitacora = [];
  const kg = req.body?.kg_destino !== undefined ? Number(req.body.kg_destino) : Number(d.kg_destino);
  if (req.body?.kg_destino !== undefined) {
    if (!(kg > 0)) return res.status(400).json({ error: 'El peso recibido debe ser mayor que cero' });
    if (kg !== Number(d.kg_destino)) bitacora.push(`kg recibidos ${d.kg_destino} → ${kg}`);
    cambios.kg_destino = kg;
  }
  if (tiene.fecha_recepcion && req.body?.fecha_recepcion !== undefined) {
    const f = (req.body.fecha_recepcion || '').trim();
    if (f && !esFecha(f)) return res.status(400).json({ error: 'Fecha de recepción inválida' });
    if ((f || null) !== (d.fecha_recepcion ?? null)) {
      cambios.fecha_recepcion = f || null;
      bitacora.push(`fecha de recepción → ${f || '—'}`);
    }
  }
  // El peso que rige se decide más abajo, cuando ya se sabe con qué descuentos
  // queda la guía: los kilos descontados son parte de la regla.
  let kgValor = kgValorizado(d);
  let regla = null;
  if (tiene.pesaje) {
    for (const campo of ['ticket_numero', 'vale_numero']) {
      if (req.body?.[campo] !== undefined) {
        cambios[campo] = (req.body[campo] || '').trim() || null;
        bitacora.push(`${campo.replace('_', ' ')} → ${cambios[campo] ?? '—'}`);
      }
    }
    if (req.body?.tara_kg !== undefined) {
      const t = Number(req.body.tara_kg);
      if (req.body.tara_kg && !(t > 0)) return res.status(400).json({ error: 'La tara debe ser un peso mayor que cero' });
      cambios.tara_kg = t > 0 ? t : null;
      bitacora.push(`tara → ${cambios.tara_kg ?? '—'}`);
    }
  }
  // Alternativa A (sin madera) o B (con madera). La confirma La Negra al
  // recibir y con ella se congela el precio; si estuvo mal, se corrige aquí y
  // se aplica el precio de la otra alternativa vigente a la fecha de la guía,
  // con el mismo dólar congelado.
  let precioTm = num(d.precio_usd_tm);
  if (tiene.tm && req.body?.con_madera !== undefined && d.precio_usd_tm != null) {
    const conMadera = ['true', '1', 'on', 'si', 'sí'].includes(String(req.body.con_madera).toLowerCase());
    if (conMadera !== !!d.con_madera) {
      const precio = await precioVigente(Number(d.categoria_final_id ?? d.categoria_id), d.fecha, tiene.usd, tiene.tm);
      const nuevo = conMadera ? (precio.precio_usd_tm_madera ?? precio.precio_usd_tm) : precio.precio_usd_tm;
      if (nuevo == null) return res.status(400).json({ error: 'No hay precio vigente de esa alternativa para la fecha de la guía' });
      cambios.con_madera = conMadera;
      cambios.precio_usd_tm = Number(nuevo);
      precioTm = Number(nuevo);
      bitacora.push(`alternativa → ${conMadera ? 'con madera (B)' : 'sin madera (A)'}, USD ${d.precio_usd_tm} → ${nuevo}/TM`);
    }
  }
  // Descuentos por diferencias que entran o salen con la corrección. Los
  // nuevos se validan contra el peso ya corregido, no contra el anterior.
  const nuevosDesc = Array.isArray(req.body?.descuentos)
    ? req.body.descuentos
      .filter((x) => TIPO_DESCUENTO[x?.tipo] && Number(x.valor) > 0 && (x.glosa || '').trim())
      .map((x) => ({ tipo: x.tipo, valor: Number(x.valor), glosa: String(x.glosa).trim() }))
    : [];
  const quitarDesc = Array.isArray(req.body?.quitar_descuentos)
    ? [...new Set(req.body.quitar_descuentos.map(Number).filter((n) => Number.isInteger(n) && n > 0))]
    : [];
  if ((nuevosDesc.length || quitarDesc.length) && !tiene.desc_item) {
    return res.status(503).json({ error: 'Esta función requiere aplicar db/0004_operacion.sql en la base de datos' });
  }
  // Los kilos descontados salen del pesaje de La Negra (ya corregido).
  const pesoBase = tiene.regla_peso ? kg : kgValor;
  for (const x of nuevosDesc) {
    const mal = revisarDescuento(x, pesoBase);
    if (mal) return res.status(400).json({ error: mal });
  }
  const actuales = tiene.desc_item
    ? await q(supa.from('despacho_descuentos').select('id,tipo,valor,glosa').eq('despacho_id', d.id))
    : [];
  const quitados = actuales.filter((x) => quitarDesc.includes(x.id));
  if (quitados.length !== quitarDesc.length) {
    return res.status(409).json({ error: 'Alguno de los descuentos que quiere quitar ya no está en esta guía' });
  }
  const descuentos = [...actuales.filter((x) => !quitarDesc.includes(x.id)), ...nuevosDesc];
  const kgDesc = kgDescontados(descuentos);
  if (kgDesc >= pesoBase) {
    return res.status(400).json({ error: tiene.regla_peso
      ? 'Los kilos descontados no pueden igualar ni superar el peso recibido en La Negra'
      : 'Los kilos descontados no pueden igualar ni superar el peso que se valoriza' });
  }
  const tocaDesc = nuevosDesc.length > 0 || quitados.length > 0;
  const tocaKilos = [...nuevosDesc, ...quitados].some((x) => x.tipo === 'kg');
  for (const x of quitados) bitacora.push(`descuento quitado: ${TIPO_DESCUENTO[x.tipo]} ${x.valor} · ${x.glosa}`);
  for (const x of nuevosDesc) bitacora.push(`descuento agregado: ${TIPO_DESCUENTO[x.tipo]} ${x.valor} · ${x.glosa}`);

  if (!Object.keys(cambios).length && !tocaDesc) return res.status(400).json({ error: 'No hay cambios que guardar' });

  // Peso que rige según contrato. Si el pesaje de La Negra cambió, la regla se
  // aplica de nuevo sobre el peso corregido (un acuerdo anterior se refería al
  // pesaje anterior). Si lo que cambió son los kilos descontados también,
  // porque se restan de ese pesaje antes de compararlo con el de MEL; ahí un
  // peso acordado a mano se respeta. Si no cambió nada de eso, se conserva.
  const pesoCambia = kg !== Number(d.kg_destino);
  if (tiene.regla_peso && (pesoCambia || (tocaKilos && d.regla_peso !== 'acuerdo'))) {
    regla = reglaPesoNeto(d.kg_origen, kg, kgDesc, await contrato());
    kgValor = regla.kg;
    cambios.kg_contrato = kgValor;
    cambios.regla_peso = regla.regla;
    bitacora.push(`rige ${rigeTxt(regla.regla)} (${regla.dif_pct.toFixed(2)}%): ${kgValor} kg`);
  }

  // Se revaloriza si cambiaron los kilos, la alternativa o los descuentos, con
  // el tipo de cambio congelado en la guía.
  if (cambios.kg_destino !== undefined || cambios.precio_usd_tm !== undefined || tocaDesc) {
    const v = valorizar({
      kg: kgValor, precio_usd_tm: precioTm, precio_usd: num(d.precio_usd),
      precio_kg: num(d.precio_kg), dolar: num(d.dolar), descuentos: descuentosSobreValor(descuentos),
    });
    cambios.valor = v.valor;
    if (tiene.usd) cambios.valor_usd = v.valor_usd;
    if (v.valor !== Number(d.valor)) bitacora.push(`valor ${d.valor} → ${v.valor}`);
  }

  // La marca de observado sale de la regla cuando se aplicó de nuevo: solo la
  // franja de acuerdo manual queda observada. Un número de ticket, una fecha o
  // un descuento que no es de kilos no reabren una observación ya resuelta.
  // Sin la regla (base sin 0019), la diferencia sobre 2% contra el origen.
  if (regla) {
    cambios.estado = regla.regla === 'pendiente' ? 'observado' : 'recepcionado';
    if (cambios.estado !== d.estado) bitacora.push(`estado → ${cambios.estado}`);
  } else if (pesoCambia) {
    const dif = Math.abs((kg - Number(d.kg_origen)) / Number(d.kg_origen));
    cambios.estado = dif > 0.02 ? 'observado' : 'recepcionado';
    if (cambios.estado !== d.estado) bitacora.push(`estado → ${cambios.estado}`);
  }

  // Los descuentos se escriben antes que la guía, para que el valor guardado
  // corresponda siempre a los descuentos que quedaron.
  if (quitados.length) {
    await q(supa.from('despacho_descuentos').delete()
      .in('id', quitados.map((x) => x.id)).eq('despacho_id', d.id).select('id'));
  }
  if (nuevosDesc.length) {
    await guardarDescuentos(nuevosDesc.map((x) => ({ ...x, despacho_id: d.id, creado_por: req.user.name })));
  }
  const row = await q(supa.from('despachos').update(cambios).eq('id', d.id).select(despSel()).single());
  const desc = await descuentosDe([d.id]);
  await audit(req.user.name, req.user.role, 'Corrigió la recepción de una guía',
    `${d.guia} · ${bitacora.join(' · ')} · motivo: ${motivo}`);
  res.json(view(row, desc.get(d.id) ?? []));
}));

r.patch('/despachos/:id', auth('limpieza', 'ito', 'coordinador'),
  subir.fields(CAMPOS_TODOS), ah(async (req, res) => {
  const d = await q(supa.from('despachos').select('*').eq('id', req.params.id).single());
  if (d.estado === 'anulado') return res.status(409).json({ error: 'La guía está anulada; no se edita' });
  if (d.ep_id) {
    const ep = await q(supa.from('estados_pago').select('folio,estado').eq('id', d.ep_id).single());
    return res.status(409).json({ error: `La guía está en el estado de pago ${ep.folio} (${ep.estado}). Sáquela de ese EP antes de corregirla.` });
  }

  const b = req.body || {};
  const cambios = {};
  const bitacora = [];
  if (b.guia_mel !== undefined && tiene.guia_mel) {
    cambios.guia_mel = (b.guia_mel || '').trim() || null;
    bitacora.push(`guía MEL → ${cambios.guia_mel ?? '—'}`);
  }
  if (b.fecha !== undefined) {
    if (b.fecha && !/^\d{4}-\d{2}-\d{2}$/.test(b.fecha)) return res.status(400).json({ error: 'Fecha inválida' });
    if (b.fecha) { cambios.fecha = b.fecha; if (b.fecha !== d.fecha) bitacora.push(`fecha → ${b.fecha}`); }
  }
  if (b.patio_id !== undefined && Number(b.patio_id) > 0) { cambios.patio_id = Number(b.patio_id); bitacora.push('patio'); }
  // La alternativa que declara quien despacha se corrige mientras la guía no
  // se recepciona; después la fija La Negra y se cambia en «Corregir recepción».
  if (tiene.tm && b.con_madera !== undefined && ['pendiente_guia', 'en_transito'].includes(d.estado)) {
    const conMadera = ['true', '1', 'on', 'si', 'sí'].includes(String(b.con_madera).toLowerCase());
    if (conMadera !== !!d.con_madera) {
      cambios.con_madera = conMadera;
      bitacora.push(`alternativa → ${conMadera ? 'con madera (B)' : 'sin madera (A)'}`);
    }
  }
  if (b.categoria_id !== undefined && Number(b.categoria_id) > 0) { cambios.categoria_id = Number(b.categoria_id); bitacora.push('categoría'); }
  if (b.kg_origen !== undefined) {
    if (!(Number(b.kg_origen) > 0)) return res.status(400).json({ error: 'El peso de origen debe ser mayor que cero' });
    cambios.kg_origen = Number(b.kg_origen); bitacora.push(`kg origen → ${cambios.kg_origen}`);
    // Si la guía ya se recepcionó, el peso de origen es uno de los dos lados
    // de la regla del contrato: al corregirlo, la regla se aplica de nuevo
    // sola (peso que rige, estado y valorización). Sin esto una guía quedaba
    // observada por una diferencia que la corrección ya había eliminado.
    if (tiene.regla_peso && d.kg_destino != null && ['recepcionado', 'observado'].includes(d.estado)
      && cambios.kg_origen !== Number(d.kg_origen)) {
      const descuentos = tiene.desc_item
        ? await q(supa.from('despacho_descuentos').select('tipo,valor').eq('despacho_id', d.id))
        : [];
      const regla = reglaPesoNeto(cambios.kg_origen, d.kg_destino, kgDescontados(descuentos), await contrato());
      const r = cambiosPorRegla(d, regla, descuentos);
      if (r.error) return res.status(400).json({ error: `Con ese peso de origen, ${r.error}. Quite o corrija primero los descuentos de la recepción.` });
      Object.assign(cambios, r.cambios);
      bitacora.push(`rige ${rigeTxt(regla.regla)} (${regla.dif_pct.toFixed(2)}%): ${regla.kg} kg`);
      if (r.cambios.estado !== d.estado) bitacora.push(`estado → ${r.cambios.estado}`);
      if (r.cambios.valor !== num(d.valor)) bitacora.push(`valor ${d.valor} → ${r.cambios.valor}`);
    }
  }
  if (tiene.tara_origen && b.tara_origen_kg !== undefined) {
    const t = Number(b.tara_origen_kg);
    if (b.tara_origen_kg && !(t > 0)) return res.status(400).json({ error: 'La tara debe ser un peso mayor que cero' });
    cambios.tara_origen_kg = t > 0 ? t : null; bitacora.push('tara de origen');
  }
  if (tiene.desp_obs && b.observacion !== undefined) {
    cambios.observacion = (b.observacion || '').trim() || null;
    bitacora.push('observación');
  }
  if (tiene.transporte) {
    const tr = transporteDe(b);
    for (const [k, v] of Object.entries(tr)) {
      if (b[k] !== undefined) { cambios[k] = v; }
    }
    if (['transportista', 'transportista_rut', 'patente_tracto', 'patente_rampla'].some((k) => b[k] !== undefined)) bitacora.push('transporte');
  }
  // Respaldos que llegan después. En terreno la foto de la carga o el ticket de
  // báscula muchas veces aparecen más tarde que la guía, y hasta ahora un
  // despacho que nació sin respaldo se quedaba sin él para siempre: adjuntar
  // solo existía en el momento de crear.
  let nuevos = 0;
  for (const [tipo, lista] of Object.entries(req.files ?? {})) {
    if (!EVIDENCIA[tipo] || !lista?.length) continue;
    const n = await subirEvidencia(d.id, tipo, lista, req.user);
    if (n) { nuevos += n; bitacora.push(`${n} ${EVIDENCIA[tipo].toLowerCase()}`); }
  }
  if (nuevos) cambios.fotos = Number(d.fotos ?? 0) + nuevos;

  // Completar la guía de un despacho que nació pendiente (obsoleto derivado a
  // chatarra): con el N° de guía MEL el camión puede salir, y el despacho pasa
  // a tránsito para que La Negra lo recepcione.
  const despachar = ['1', 'true', 'on'].includes(String(b.despachar ?? ''));
  if (despachar) {
    if (d.estado !== 'pendiente_guia') return res.status(409).json({ error: 'Este despacho ya tiene su guía' });
    const guiaMel = cambios.guia_mel !== undefined ? cambios.guia_mel : d.guia_mel;
    if (!guiaMel) return res.status(400).json({ error: 'Ingrese el N° de la guía de despacho MEL' });
    cambios.estado = 'en_transito';
    bitacora.push('guía completada, en tránsito a La Negra');
  }

  // Con la fecha de la guía cambia el dólar que le corresponde. Si ya está
  // recepcionada se revaloriza en el acto con el de la fecha nueva: esperar al
  // repaso periódico dejaba la guía un rato con la fecha corregida y el valor
  // antiguo. Si el dólar de esa fecha aún no está publicado queda el último
  // conocido, y el repaso lo reemplaza cuando salga.
  if (tiene.usd && cambios.fecha && cambios.fecha !== d.fecha && d.kg_destino != null
    && ['recepcionado', 'observado'].includes(d.estado) && (d.precio_usd_tm != null || d.precio_usd != null)) {
    const dol = await valorDolar(cambios.fecha).catch(() => null);
    if (dol && Number(dol.valor) !== num(cambios.dolar ?? d.dolar)) {
      const descuentos = tiene.desc_item
        ? await q(supa.from('despacho_descuentos').select('tipo,valor').eq('despacho_id', d.id))
        : [];
      const v = valorizar({
        kg: cambios.kg_contrato ?? kgValorizado(d), precio_usd_tm: num(d.precio_usd_tm), precio_usd: num(d.precio_usd),
        precio_kg: num(d.precio_kg), dolar: Number(dol.valor), descuentos: descuentosSobreValor(descuentos),
      });
      bitacora.push(`dólar $${d.dolar} → $${dol.valor}${dol.estimado ? ` (del ${dol.fecha}, provisorio)` : ''}`,
        `valor ${cambios.valor ?? d.valor} → ${v.valor}`);
      cambios.dolar = Number(dol.valor);
      cambios.valor = v.valor;
      cambios.valor_usd = v.valor_usd;
    }
  }

  // Adjuntar sin corregir nada es un uso válido: no se exige cambiar datos.
  if (!Object.keys(cambios).length) return res.status(400).json({ error: 'No hay cambios ni respaldos que guardar' });

  const row = await q(supa.from('despachos').update(cambios).eq('id', req.params.id).select(despSel()).single());
  await audit(req.user.name, req.user.role,
    despachar ? 'Completó la guía del despacho'
      : nuevos && bitacora.length === 1 ? 'Adjuntó respaldos a la guía' : 'Corrigió datos de la guía',
    `${row.guia} · ${bitacora.join(', ')}`);
  const desc = await descuentosDe([row.id]);
  res.json(view(row, desc.get(row.id) ?? []));
}));

/* ---------- traslados La Negra → Lampa ---------- */

r.get('/traslados', auth(), ah(async (_req, res) => {
  const rows = await q(supa.from('traslados').select(TRAS_SEL).order('id', { ascending: false }).limit(1000));
  res.json(rows.map((t) => ({
    ...t, kg: Number(t.kg), kg_lampa: t.kg_lampa == null ? null : Number(t.kg_lampa),
    categoria: t.categorias?.nombre, recepcionado_el: t.recepcionado_el && fmtFecha(t.recepcionado_el),
  })));
}));

r.post('/traslados', auth('vendor', 'coordinador'), ah(async (req, res) => {
  const { categoria_id, kg } = req.body || {};
  if (!categoria_id || !(Number(kg) > 0)) return res.status(400).json({ error: 'Categoría y kilos son obligatorios' });
  const guia = await folio('GT');
  const row = await q(supa.from('traslados').insert({
    guia, categoria_id, kg: Number(kg), creado_por: req.user.name,
  }).select(TRAS_SEL).single());
  await audit(req.user.name, req.user.role, 'Despachó traslado a Lampa', `${guia} · ${kg} kg`);
  res.json(row);
}));

// Recepción en Lampa: pesa y emite el certificado de disposición final (CDF).
r.post('/traslados/:id/recepcionar', auth('vendor', 'coordinador', 'lampa'),
  subir.fields([{ name: 'cdf', maxCount: 2 }]), ah(async (req, res) => {
  const kg = Number(req.body?.kg_lampa);
  if (!(kg > 0)) return res.status(400).json({ error: 'Ingrese el peso validado en báscula de Lampa' });
  const t = await q(supa.from('traslados').select('*').eq('id', req.params.id).single());
  if (t.estado !== 'en_transito') return res.status(409).json({ error: 'El traslado ya fue recepcionado' });
  // Fecha en que llegó la carga a Lampa, digitada del ticket.
  const fechaRecepcion = (req.body?.fecha_recepcion || '').trim();
  if (fechaRecepcion && !esFecha(fechaRecepcion)) return res.status(400).json({ error: 'Fecha de recepción inválida' });

  const cert = await folio('CDF');
  // El documento físico del CDF (PDF o foto) es opcional al recepcionar.
  const cdfN = await subirCDF(t.id, req.files?.cdf, req.user);
  const row = await q(supa.from('traslados').update({
    estado: 'recepcionado', kg_lampa: kg, cert_folio: cert,
    recepcionado_el: new Date().toISOString(),
    ...(tiene.fecha_recepcion ? { fecha_recepcion: fechaRecepcion || null } : {}),
    ...(tiene.cdf_doc ? { cert_fotos: cdfN } : {}),
  }).eq('id', req.params.id).select(TRAS_SEL).single());
  await audit(req.user.name, req.user.role, 'Recepcionó en Lampa y emitió certificado de disposición final',
    `${row.guia} → ${cert}${fechaRecepcion ? ` · recibido el ${fechaRecepcion}` : ''}${cdfN ? ` · ${cdfN} documento(s)` : ''}`);
  res.json({ ...row, kg: Number(row.kg), kg_lampa: row.kg_lampa == null ? null : Number(row.kg_lampa), categoria: row.categorias?.nombre });
}));

// Adjunta el documento del CDF a un traslado ya recepcionado. En la práctica el
// certificado firmado llega después de recibir el material, y antes solo se
// aceptaba en el mismo instante de recepcionar: si no lo tenías a mano en ese
// momento, no había ninguna forma de agregarlo nunca.
r.post('/traslados/:id/cdf', auth('vendor', 'coordinador', 'lampa'),
  subir.fields([{ name: 'cdf', maxCount: 4 }]), ah(async (req, res) => {
  const t = await q(supa.from('traslados').select('*').eq('id', req.params.id).single());
  if (t.estado !== 'recepcionado') {
    return res.status(409).json({ error: 'El certificado se emite al recepcionar en Lampa: registre primero la recepción.' });
  }
  const archivos = req.files?.cdf ?? [];
  if (!archivos.length) return res.status(400).json({ error: 'Adjunte el documento del certificado (PDF, JPG, PNG o WebP).' });
  const n = await subirCDF(t.id, archivos, req.user);
  if (!n) return res.status(400).json({ error: 'No se pudo adjuntar el documento. Revise el formato y que pese menos de 5 MB.' });
  if (tiene.cdf_doc) {
    await q(supa.from('traslados').update({ cert_fotos: (t.cert_fotos ?? 0) + n })
      .eq('id', t.id).select('id').single());
  }
  await audit(req.user.name, req.user.role, 'Adjuntó documento al certificado de disposición final',
    `${t.guia} · ${t.cert_folio} · ${n} documento(s)`);
  res.json({ ok: true, adjuntados: n, cert_fotos: (t.cert_fotos ?? 0) + n });
}));

// Corrección de un traslado a Lampa: los kilos o la categoría mal digitados al
// despachar desde La Negra, o el peso recibido en Lampa. Antes no había forma
// de arreglarlos y el error quedaba para siempre en la cuadratura y en el
// certificado. Exige motivo y queda en la bitácora con el antes y el después;
// el folio del certificado no cambia, solo los kilos que certifica.
r.patch('/traslados/:id', auth('vendor', 'coordinador', 'lampa', 'ito'), ah(async (req, res) => {
  const motivo = String(req.body?.motivo || '').trim();
  if (!motivo) return res.status(400).json({ error: 'Indique el motivo de la corrección' });
  const t = await q(supa.from('traslados').select('*').eq('id', req.params.id).single());
  const b = req.body || {};
  const cambios = {};
  const bitacora = [];
  if (b.kg !== undefined) {
    const kg = Number(b.kg);
    if (!(kg > 0)) return res.status(400).json({ error: 'El peso despachado debe ser mayor que cero' });
    if (kg !== Number(t.kg)) { cambios.kg = kg; bitacora.push(`kg despachados ${t.kg} → ${kg}`); }
  }
  if (b.categoria_id !== undefined && Number(b.categoria_id) > 0 && Number(b.categoria_id) !== Number(t.categoria_id)) {
    cambios.categoria_id = Number(b.categoria_id);
    bitacora.push('categoría');
  }
  if (b.kg_lampa !== undefined && b.kg_lampa !== null && b.kg_lampa !== '') {
    if (t.estado !== 'recepcionado') return res.status(409).json({ error: 'El traslado aún no se recepciona en Lampa' });
    const kl = Number(b.kg_lampa);
    if (!(kl > 0)) return res.status(400).json({ error: 'El peso recibido en Lampa debe ser mayor que cero' });
    if (kl !== Number(t.kg_lampa)) { cambios.kg_lampa = kl; bitacora.push(`kg recibidos en Lampa ${t.kg_lampa} → ${kl}`); }
  }
  if (tiene.fecha_recepcion && b.fecha_recepcion !== undefined && b.fecha_recepcion !== null) {
    if (t.estado !== 'recepcionado') return res.status(409).json({ error: 'El traslado aún no se recepciona en Lampa' });
    const f = String(b.fecha_recepcion).trim();
    if (f && !esFecha(f)) return res.status(400).json({ error: 'Fecha de recepción inválida' });
    if ((f || null) !== (t.fecha_recepcion ?? null)) { cambios.fecha_recepcion = f || null; bitacora.push(`fecha de recepción → ${f || '—'}`); }
  }
  if (!Object.keys(cambios).length) return res.status(400).json({ error: 'No hay cambios que guardar' });

  const row = await q(supa.from('traslados').update(cambios).eq('id', t.id).select(TRAS_SEL).single());
  await audit(req.user.name, req.user.role, 'Corrigió traslado a Lampa',
    `${t.guia}${t.cert_folio ? ` · ${t.cert_folio}` : ''} · ${bitacora.join(' · ')} · motivo: ${motivo}`);

  // Si la semana del traslado ya tiene la cuadratura cerrada, esa foto no
  // cambia sola: se avisa para que el ITO rehaga el cierre.
  const { anio, semana } = semanaCorteDeFecha(t.fecha, (await contrato()).dia_corte);
  const cerrada = await q(supa.from('cuadraturas').select('id').eq('anio', anio).eq('semana', semana).maybeSingle());
  res.json({
    ...row, kg: Number(row.kg), kg_lampa: row.kg_lampa == null ? null : Number(row.kg_lampa), categoria: row.categorias?.nombre,
    cuadratura_cerrada: cerrada ? { anio, semana } : null,
  });
}));

// Documento(s) del certificado de disposición final de un traslado.
r.get('/traslados/:id/cdf', auth(), ah(async (req, res) => {
  const carpeta = `CDF/${Number(req.params.id)}`;
  const { data: lista, error } = await supa.storage.from('evidencia').list(carpeta);
  if (error) throw new Error(error.message);
  if (!lista?.length) return res.json({ archivos: [] });
  const { data: firmadas, error: e2 } = await supa.storage.from('evidencia')
    .createSignedUrls(lista.map((f) => `${carpeta}/${f.name}`), 3600);
  if (e2) throw new Error(e2.message);
  res.json({ archivos: firmadas.filter((f) => f.signedUrl).map((f) => ({ url: f.signedUrl })) });
}));

export default r;
