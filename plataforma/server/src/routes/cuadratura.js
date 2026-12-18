// Cuadratura semanal del ITO: cruza los movimientos de la semana entre
// MEL (guías de despacho), La Negra (recepciones) y Lampa (traslados
// recepcionados), por categoría. El cierre guarda un snapshot inmutable.
import { Router } from 'express';
import { supa, q, ah, audit, hoy } from '../supa.js';
import { auth } from '../auth.js';
import { tiene } from '../esquema.js';
import { valorDolar } from '../dolar.js';
import { contrato, epDeSemana, rangoSemanaCorte, semanaCorteDeFecha } from '../contrato.js';
import { unidadGuia } from '../guias.js';

// Sobre este porcentaje, los descuentos de una categoría dejan de ser ruido
// y pasan a ser algo que la semana tiene que explicar antes de cerrarse.
const UMBRAL_DESCUENTO_PCT = 5;

const r = Router();

// Fechas que cuadra una semana: de lunes a domingo, salvo que el EDP corte a
// mitad de semana. Ahí la semana termina el día de corte y los días que siguen
// pasan a la semana siguiente (ver `rangoSemanaCorte`).
const rangoSemana = async (anio, semana) => rangoSemanaCorte(anio, semana, (await contrato()).dia_corte);

// Descuentos por ítem de las guías de la semana, agrupados por guía.
async function descuentosDeSemana(ids) {
  if (!tiene.desc_item || !ids.length) return new Map();
  const rows = await q(supa.from('despacho_descuentos').select('*').in('despacho_id', ids));
  const m = new Map();
  for (const x of rows) {
    if (!m.has(x.despacho_id)) m.set(x.despacho_id, []);
    m.get(x.despacho_id).push(x);
  }
  return m;
}

// Diferencia de kilos (en %) desde la que una fila de la semana tiene algo que
// explicar: la tolerancia de MEL del contrato cuando la base ya la guarda
// (hasta ahí rige el peso de MEL y no hay nada que discutir); 2% antes.
async function umbralDiferencia() {
  return tiene.regla_peso ? Number((await contrato()).tol_mel_pct) : 2;
}

async function calcular(anio, semana) {
  const { desde, hasta } = await rangoSemana(anio, semana);
  const umbral = await umbralDiferencia();
  const [cats, precios, despTodos, tras, dolHoy] = await Promise.all([
    q(supa.from('categorias').select('*').order('id')),
    q(supa.from('precios').select('*').order('vigente_desde', { ascending: false })),
    // `*` y no una lista: así el folio de MEL entra cuando la columna existe,
    // sin romper la consulta mientras la migración esté pendiente.
    q(supa.from('despachos').select('*').gte('fecha', desde).lte('fecha', hasta)),
    q(supa.from('traslados').select('categoria_id, kg, kg_lampa, estado')
      .gte('fecha', desde).lte('fecha', hasta)),
    valorDolar().catch(() => null),
  ]);
  let desp = despTodos;
  const dolarRef = dolHoy?.valor ?? null;
  // Una guía anulada no existe para la cuadratura: queda en el libro con su
  // motivo, pero no suma kilos, ni guías, ni montos.
  const anuladas = desp.filter((d) => d.estado === 'anulado');
  // Un despacho pendiente de guía todavía no sale del patio: su peso es una
  // estimación y no puede cuadrar contra nada.
  desp = desp.filter((d) => !['anulado', 'pendiente_guia'].includes(d.estado));

  const descuentos = await descuentosDeSemana(desp.map((d) => d.id));

  // Componente obsoleto del que nace cada despacho (su SKU y su nombre): el
  // detalle guía a guía agrupa con eso los que viajaron en la misma guía MEL.
  const idsComp = [...new Set(desp.map((d) => d.componente_id).filter(Boolean))];
  const comps = new Map(idsComp.length
    ? (await q(supa.from('componentes').select('id, codigo, nombre').in('id', idsComp))).map((c) => [c.id, c])
    : []);

  // Lo que MEL despachó y La Negra aún no recepciona no tiene precio congelado.
  // Para poder cuadrar montos igual que kilos, esas guías se valorizan con el
  // precio que regía a su fecha; la fila avisa cuántas van estimadas así.
  // Siempre expresado en pesos por KILO, que es la unidad con la que la
  // cuadratura multiplica los kilos de cada fila.
  const precioRef = (catId, fecha) => {
    const p = precios.find((x) => x.categoria_id === catId && x.vigente_desde <= fecha);
    if (!p) return 0;
    // El contrato va en USD por tonelada: a pesos por kilo con el último dólar.
    if (p.precio_usd_tm != null) return (Number(p.precio_usd_tm) / 1000) * (dolarRef ?? 0);
    if (p.precio_usd != null) return Number(p.precio_usd) * (dolarRef ?? 0);
    return Number(p.precio_kg ?? 0);
  };
  // Precio de una guía en pesos por kilo. Manda el que quedó congelado con
  // ella; si todavía no tiene ninguno, el de referencia de su fecha.
  const precioPesosKg = (d) =>
    d.precio_usd_tm != null && d.dolar != null ? (Number(d.precio_usd_tm) / 1000) * Number(d.dolar)
    : d.precio_usd != null && d.dolar != null ? Number(d.precio_usd) * Number(d.dolar)
    : d.precio_kg != null ? Number(d.precio_kg)
    : precioRef(d.categoria_id, d.fecha);

  // Kilos que La Negra descontó por no ser material (madera, pallets, cartón).
  // No se valorizan y no son una diferencia de pesaje: se restan del pesaje de
  // La Negra antes de compararlo con el de MEL.
  const kgDescDe = (d) => (descuentos.get(d.id) ?? [])
    .filter((x) => x.tipo === 'kg').reduce((a, x) => a + Number(x.valor), 0);
  // Pesaje de La Negra con el que se mide la diferencia contra MEL: con o sin
  // los kilos descontados, lo que deje menos diferencia. Es la misma
  // comparación que hace la regla del contrato (reglaPesoNeto).
  const kgComparable = (d) => {
    const o = Number(d.kg_origen), ln = Number(d.kg_destino), neto = ln - kgDescDe(d);
    return Math.abs(neto - o) <= Math.abs(ln - o) ? neto : ln;
  };

  // Valor que habría tenido la recepción sin descuentos: la diferencia contra
  // lo efectivamente valorizado es, exactamente, lo que costaron los descuentos.
  // Se calcula sobre el pesaje que rige según contrato ANTES de quitarle los
  // kilos descontados: el de MEL si rige MEL, el de La Negra si rige La Negra
  // o está por acordar, y el acordado tal cual. Así, cuando la madera es toda
  // la diferencia entre los dos pesajes (rige MEL y se valoriza el peso de
  // MEL), el descuento no cuesta nada; y cuando venía dentro de un peso en que
  // ambos coincidían, cuesta lo que pesa. En guías anteriores a 0019, el
  // pesaje de La Negra.
  const brutoDe = (d) => {
    if (d.kg_destino == null) return 0;
    const rige = d.kg_contrato == null ? Number(d.kg_destino) : Number(d.kg_contrato);
    const kg = d.kg_contrato == null || d.regla_peso === 'acuerdo' ? rige
      : d.regla_peso === 'mel' ? Math.max(Number(d.kg_origen), rige)
      : Math.max(Number(d.kg_destino), rige);
    if (d.precio_usd_tm != null && d.dolar != null) {
      return Math.round((kg / 1000) * Number(d.precio_usd_tm) * Number(d.dolar));
    }
    if (d.precio_usd != null && d.dolar != null) return Math.round(kg * Number(d.precio_usd) * Number(d.dolar));
    return Math.round(kg * Number(d.precio_kg ?? 0));
  };

  // Una guía es el documento de MEL, no cada registro: los componentes
  // obsoletos que viajaron con la misma guía cuentan como una sola (la «guía
  // madre» del detalle). Un despacho normal cuenta por sí mismo.
  const unidad = unidadGuia;
  // Una guía con varios componentes se da por recepcionada cuando llegaron todos.
  const incompletas = new Set(desp.filter((d) => d.kg_destino == null).map(unidad));

  const detalle = cats.map((c) => {
    // Las guías despachadas se cuentan por la categoría declarada en origen y
    // las recepcionadas por la categoría final: si hubo reclasificación, la
    // diferencia entre ambas columnas es justamente lo que hay que explicar.
    const dMel = desp.filter((d) => d.categoria_id === c.id);
    const dLN = desp.filter((d) => (d.categoria_final_id ?? d.categoria_id) === c.id && d.kg_destino != null);
    const tLP = tras.filter((t) => t.categoria_id === c.id);
    const kgMel = dMel.reduce((a, d) => a + Number(d.kg_origen), 0);
    const kgLN = dLN.reduce((a, d) => a + Number(d.kg_destino), 0);
    const kgLPd = tLP.reduce((a, t) => a + Number(t.kg), 0);
    const kgLPr = tLP.reduce((a, t) => a + Number(t.kg_lampa ?? 0), 0);
    // La diferencia de la fila se mide sin los kilos descontados que explican
    // la diferencia de cada guía; el pesaje físico de La Negra se sigue
    // mostrando completo, con esos kilos aparte.
    const kgLNcomp = dLN.reduce((a, d) => a + kgComparable(d), 0);
    const kgDescontados = dLN.reduce((a, d) => a + kgDescDe(d), 0);
    const montoMel = dMel.reduce((a, d) => a + Number(d.kg_origen) * precioPesosKg(d), 0);
    const montoLN = dLN.reduce((a, d) => a + Number(d.valor ?? 0), 0);

    // Guía por guía: de dónde nace cada diferencia de la fila. Una guía
    // reclasificada aparece en dos categorías —en una aporta al lado MEL y en
    // la otra al lado La Negra—, y `lado` es lo que lo explica.
    const nombreCat = (id) => cats.find((x) => x.id === id)?.nombre ?? '—';
    const guias = [...new Set([...dMel, ...dLN])].map((d) => {
      const enMel = d.categoria_id === c.id;
      const enLN = (d.categoria_final_id ?? d.categoria_id) === c.id && d.kg_destino != null;
      // El precio congelado manda; si la guía viene en dólares se lleva a pesos
      // con el tipo de cambio que se congeló con ella.
      const precio = precioPesosKg(d);
      const kgO = Number(d.kg_origen);
      const kgD = d.kg_destino == null ? null : Number(d.kg_destino);
      const desc = descuentos.get(d.id) ?? [];
      return {
        guia: d.guia, guia_mel: d.guia_mel ?? null, fecha: d.fecha, estado: d.estado,
        componente_codigo: comps.get(d.componente_id)?.codigo ?? null,
        componente_nombre: comps.get(d.componente_id)?.nombre ?? null,
        descuentos: desc.map((x) => ({ tipo: x.tipo, valor: Number(x.valor), glosa: x.glosa })),
        desc_monto: enLN && desc.length ? Math.round(brutoDe(d) - Number(d.valor ?? 0)) : null,
        precio_usd: d.precio_usd == null ? null : Number(d.precio_usd),
        precio_usd_tm: d.precio_usd_tm == null ? null : Number(d.precio_usd_tm),
        con_madera: d.con_madera ?? null,
        dolar: d.dolar == null ? null : Number(d.dolar),
        categoria_origen: nombreCat(d.categoria_id),
        categoria_final: d.categoria_final_id ? nombreCat(d.categoria_final_id) : null,
        kg_origen: enMel ? kgO : null,
        kg_destino: enLN ? kgD : null,
        kg_descontados: kgD == null ? 0 : kgDescDe(d),
        dif_kg: kgD == null ? null : Math.round((kgComparable(d) - kgO) * 10) / 10,
        dif_pct: kgD == null ? null : Math.round(((kgComparable(d) - kgO) / kgO) * 10000) / 100,
        // Peso que rige según la regla del contrato y por cuál de sus tramos.
        kg_contrato: kgD == null || d.kg_contrato == null ? null : Number(d.kg_contrato),
        regla_peso: d.regla_peso ?? null,
        precio_kg: precio || null,
        precio_estimado: d.precio_kg == null && d.precio_usd == null && d.precio_usd_tm == null,
        monto_mel: enMel ? Math.round(kgO * precio) : null,
        monto_lanegra: enLN ? Math.round(Number(d.valor ?? 0)) : null,
        lado: enMel && enLN ? 'ambos' : enMel ? 'mel' : 'lanegra',
      };
    }).sort((a, b) => (a.fecha || '').localeCompare(b.fecha || '') || (a.guia || '').localeCompare(b.guia || ''));

    return {
      categoria: c.nombre,
      guias,
      ...(() => {
        const mel = new Set(dMel.map(unidad)).size;
        const ln = new Set(dLN.map(unidad).filter((u) => !incompletas.has(u))).size;
        return { guias_mel: mel, guias_recepcionadas: ln, dif_guias: ln - mel };
      })(),
      // Componentes obsoletos que van dentro de esas guías, agrupados por guía MEL.
      componentes: dMel.filter((d) => d.componente_id).length,
      kg_mel: kgMel, kg_lanegra: kgLN, kg_lampa_desp: kgLPd, kg_lampa_rec: kgLPr,
      kg_descontados: kgDescontados,
      dif_kg: Math.round((kgLNcomp - kgMel) * 10) / 10,
      dif_pct: kgMel ? Math.round(((kgLNcomp - kgMel) / kgMel) * 10000) / 100 : null,
      monto_mel: Math.round(montoMel),
      monto_lanegra: Math.round(montoLN),
      dif_monto: Math.round(montoLN - montoMel),
      // Guías del lado MEL valorizadas con precio de referencia, no congelado.
      montos_estimados: dMel.filter((d) => d.precio_kg == null && d.precio_usd == null && d.precio_usd_tm == null).length,
      monto: Math.round(montoLN),   // compatibilidad con cierres anteriores
      pendientes_transito: dMel.filter((d) => d.estado === 'en_transito').length,
      observados: dMel.filter((d) => d.estado === 'observado').length,
      // descuentos por ítem aplicados en la recepción
      ...(() => {
        const conDesc = dLN.filter((d) => (descuentos.get(d.id) ?? []).length);
        const todos = conDesc.flatMap((d) => descuentos.get(d.id));
        const bruto = dLN.reduce((a, d) => a + brutoDe(d), 0);
        const monto = bruto - montoLN;
        return {
          desc_guias: conDesc.length,
          desc_kg: todos.filter((x) => x.tipo === 'kg').reduce((a, x) => a + Number(x.valor), 0),
          desc_usd: todos.filter((x) => x.tipo === 'usd').reduce((a, x) => a + Number(x.valor), 0),
          desc_clp: todos.filter((x) => x.tipo === 'clp').reduce((a, x) => a + Number(x.valor), 0),
          desc_monto: Math.round(monto),
          // cuánto pesan los descuentos sobre lo que se habría facturado
          desc_pct: bruto > 0 ? Math.round((monto / bruto) * 10000) / 100 : null,
          bruto_lanegra: Math.round(bruto),
        };
      })(),
    };
  }).filter((x) => x.kg_mel || x.kg_lanegra || x.kg_lampa_desp);

  // Lo que la semana tiene que explicar, dicho una vez y en un solo lugar.
  const alertas = [];
  for (const x of detalle) {
    if (x.dif_pct != null && Math.abs(x.dif_pct) > umbral) {
      alertas.push({ tono: 'bad', categoria: x.categoria, texto: `Diferencia de peso de ${x.dif_pct.toFixed(2)}% entre MEL y La Negra (sobre el ${umbral}%).` });
    }
    if (x.observados) {
      alertas.push({ tono: 'warn', categoria: x.categoria, texto: `${x.observados} recepción(es) observada(s) sin resolver.` });
    }
    if (x.desc_pct != null && x.desc_pct >= UMBRAL_DESCUENTO_PCT) {
      alertas.push({
        tono: 'bad', categoria: x.categoria,
        texto: `Los descuentos alcanzan el ${x.desc_pct.toFixed(2)}% de lo valorizado (${x.desc_guias} guía(s)).`,
      });
    } else if (x.desc_guias) {
      alertas.push({
        tono: 'warn', categoria: x.categoria,
        texto: `${x.desc_guias} guía(s) con descuentos aplicados en la recepción.`,
      });
    }
    if (x.dif_guias) {
      alertas.push({ tono: 'warn', categoria: x.categoria, texto: `Faltan ${Math.abs(x.dif_guias)} guía(s) por recepcionar.` });
    }
  }
  if (anuladas.length) {
    alertas.push({
      tono: 'info', categoria: null,
      texto: `${anuladas.length} guía(s) anulada(s) en la semana: ${anuladas.map((d) => d.guia).join(', ')}. No suman a la cuadratura.`,
    });
  }

  return {
    desde, hasta, detalle, alertas, umbral_pct: umbral,
    anuladas: anuladas.map((d) => ({
      guia: d.guia, fecha: d.fecha, motivo: d.motivo_anulacion ?? null, anulada_por: d.anulada_por ?? null,
    })),
  };
}

// Cifras que se comparan entre lo cerrado y lo que hay hoy para saber si la
// semana cambió después del cierre (una corrección, o guías de esa semana que
// se registraron o recepcionaron más tarde). El monto del lado MEL no entra: en
// las guías sin recepcionar se estima con el precio y el dólar del día, y
// cambiaría solo. El de La Negra sí, porque queda congelado al recibir.
const CAMPOS_CIERRE = ['guias_mel', 'guias_recepcionadas', 'kg_mel', 'kg_lanegra', 'kg_lampa_desp', 'kg_lampa_rec', 'monto_lanegra'];
function cambioDesdeElCierre(cerrado = [], vivo = []) {
  const antes = new Map(cerrado.map((x) => [x.categoria, x]));
  if (antes.size !== vivo.length) return true;
  return vivo.some((x) => {
    const y = antes.get(x.categoria);
    if (!y) return true;
    // Los cierres antiguos pueden no traer todas las cifras: se compara lo que
    // ambos tienen, redondeado a la décima.
    return CAMPOS_CIERRE.some((c) => {
      if (!(c in x) || !(c in y)) return false;
      // El monto se compara con una holgura de 1 en 10.000: desde dic-2026 el
      // valor de cada guía sale del precio por kilo con dos decimales (como en
      // la guía de MEL) y las semanas ya cerradas se mueven unos pesos por ese
      // redondeo, sin que nada haya cambiado de verdad. Una corrección de
      // kilos, de precio o de dólar mueve mucho más que eso.
      if (c === 'monto_lanegra') return Math.abs(Number(x[c]) - Number(y[c])) > Math.max(Math.abs(Number(y[c])) / 10000, 1);
      return Math.round(Number(x[c]) * 10) !== Math.round(Number(y[c]) * 10);
    });
  });
}

// Los cierres anteriores no guardaban de qué componente obsoleto nace cada
// guía. Es un dato para mostrar (el SKU y el nombre), no una cifra del cierre:
// se completa al leer con lo que hoy se sabe de esas guías, sin tocar lo que
// quedó guardado.
export function conComponentes(cerrada, detalleVivo = []) {
  if (!cerrada || !Array.isArray(cerrada.detalle)) return cerrada;
  const comp = new Map(detalleVivo.flatMap((x) => x.guias ?? [])
    .filter((g) => g.componente_codigo).map((g) => [g.guia, g]));
  if (!comp.size) return cerrada;
  return {
    ...cerrada,
    detalle: cerrada.detalle.map((x) => (!Array.isArray(x.guias) ? x : {
      ...x,
      guias: x.guias.map((g) => (g.componente_codigo || !comp.has(g.guia) ? g : {
        ...g, componente_codigo: comp.get(g.guia).componente_codigo, componente_nombre: comp.get(g.guia).componente_nombre,
      })),
    })),
  };
}

r.get('/cuadratura', auth('ito', 'coordinador', 'lampa'), ah(async (req, res) => {
  const diaCorte = (await contrato()).dia_corte;
  // La semana «de hoy» es la que cuadra la fecha de hoy: el sábado y el domingo
  // que siguen a un corte ya son de la semana siguiente.
  const actual = semanaCorteDeFecha(hoy(), diaCorte);
  const anio = Number(req.query.anio || actual.anio);
  const semana = Number(req.query.semana || actual.semana);
  const [{ desde, hasta, detalle, alertas, anuladas, umbral_pct }, cerradas] = await Promise.all([
    calcular(anio, semana),
    q(supa.from('cuadraturas').select('*').order('anio', { ascending: false }).order('semana', { ascending: false }).limit(12)),
  ]);
  const cerrada = conComponentes(cerradas.find((c) => c.anio === anio && c.semana === semana) ?? null, detalle);
  const ep = await epDeSemana(anio, semana, diaCorte, { cuadratura: true });
  res.json({
    anio, semana, actual, desde, hasta, ep, detalle, alertas, anuladas, cerrada, historico: cerradas, umbral_pct,
    cambios_desde_cierre: cerrada ? cambioDesdeElCierre(cerrada.detalle, detalle) : false,
  });
}));

// Cierra la cuadratura de la semana con el snapshot calculado en ese momento.
// Con `rehacer`, vuelve a tomar la foto de una semana ya cerrada cuyos datos se
// corrigieron después: exige motivo y la confirmación de Lampa se vuelve a
// pedir, porque lo que Lampa firmó ya no es lo que queda cerrado.
r.post('/cuadratura/cerrar', auth('ito', 'coordinador'), ah(async (req, res) => {
  const { anio, semana, observacion } = req.body || {};
  if (!anio || !semana) return res.status(400).json({ error: 'Año y semana son obligatorios' });
  const rehacer = !!req.body?.rehacer;
  const previa = await q(supa.from('cuadraturas').select('*').eq('anio', Number(anio)).eq('semana', Number(semana)).maybeSingle());
  if (previa && !rehacer) {
    return res.status(409).json({ error: 'La semana ya está cerrada. Si sus datos se corrigieron, use «Rehacer cierre».' });
  }
  if (rehacer && !previa) return res.status(409).json({ error: 'La semana todavía no se cierra' });
  if (rehacer && !(observacion || '').trim()) {
    return res.status(400).json({ error: 'Indique por qué se rehace el cierre' });
  }
  const { detalle, umbral_pct } = await calcular(Number(anio), Number(semana));
  if (!detalle.length) return res.status(400).json({ error: 'La semana no registra movimientos que cuadrar' });

  // Un descuento fuerte es una diferencia como cualquier otra: si se llevó más
  // del umbral de lo valorizado, la semana no se cierra sin explicarlo.
  const descFuerte = detalle.some((x) => x.desc_pct != null && x.desc_pct >= UMBRAL_DESCUENTO_PCT);
  const conDif = descFuerte || detalle.some((x) => x.observados > 0 || (x.dif_pct != null && Math.abs(x.dif_pct) > umbral_pct));
  if (conDif && !(observacion || '').trim()) {
    return res.status(400).json({
      error: descFuerte
        ? `Hay categorías con descuentos sobre el ${UMBRAL_DESCUENTO_PCT}% de lo valorizado: la observación es obligatoria`
        : `Hay diferencias sobre el ${umbral_pct}% u observados: la observación es obligatoria`,
    });
  }
  const row = await q(supa.from('cuadraturas').upsert({
    anio: Number(anio), semana: Number(semana),
    estado: conDif ? 'con_diferencias' : 'cuadrada',
    detalle, observacion: (observacion || '').trim() || null, generada_por: req.user.name,
    ...(rehacer ? { generada_el: new Date().toISOString() } : {}),
    ...(rehacer && tiene.cuad_doble ? { confirmada_por: null, confirmada_el: null } : {}),
  }, { onConflict: 'anio,semana' }).select().single());
  await audit(req.user.name, req.user.role,
    rehacer ? `Rehízo el cierre de la cuadratura (${previa.estado} → ${row.estado})` : `Cerró cuadratura semanal (${row.estado})`,
    `S${semana}/${anio}${rehacer ? ` · motivo: ${(observacion || '').trim()}` : ''}`);
  res.json(row);
}));

// Doble control: el ITO cierra la semana; el responsable de Lampa la confirma.
// Recién con la confirmación el cierre queda con doble firma.
r.post('/cuadratura/confirmar', auth('lampa', 'coordinador'), ah(async (req, res) => {
  if (!tiene.cuad_doble) return res.status(503).json({ error: 'Esta función requiere aplicar db/0006_review.sql en la base de datos' });
  const { anio, semana } = req.body || {};
  if (!anio || !semana) return res.status(400).json({ error: 'Año y semana son obligatorios' });
  const cerrada = await q(supa.from('cuadraturas').select('*').eq('anio', Number(anio)).eq('semana', Number(semana)).maybeSingle());
  if (!cerrada) return res.status(409).json({ error: 'La semana aún no ha sido cerrada por el ITO' });
  if (cerrada.confirmada_el) return res.status(409).json({ error: `Ya la confirmó ${cerrada.confirmada_por}` });
  const row = await q(supa.from('cuadraturas')
    .update({ confirmada_por: req.user.name, confirmada_el: new Date().toISOString() })
    .eq('id', cerrada.id).select().single());
  await audit(req.user.name, req.user.role, 'Confirmó cuadratura semanal (responsable Lampa)', `S${semana}/${anio}`);
  res.json(row);
}));

export default r;
