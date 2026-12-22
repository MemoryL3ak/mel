// Ficha de un aviso, con dirección propia para poder compartirla.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { FAMILIAS, dinero, escribirMonto, esProveedor, fechaCorta, fechaLarga, leerMonto, pareceEnPesos, plazoTono, plazoTxt, prepararAviso } from './catalogo.js';
import { usePortal, useTitulo } from './contexto.jsx';
import { Fila, Tabla } from './Catalogo.jsx';
import { Copiar, Desglose, Dialogo, Estado, Guardar, Icono, sitioTxt } from './piezas.jsx';
import Simbolo from './Simbolo.jsx';

// Detalle de un aviso. Mientras llega se muestra lo que ya trajo el catálogo;
// las fotos y la ficha técnica vienen con enlaces firmados que duran una hora.
export function useAviso(id) {
  const { avisos, cargarAvisos } = usePortal();
  const [r, setR] = useState({ id, detalle: null, error: null });
  const [intento, setIntento] = useState(0);
  useEffect(() => {
    let vigente = true;
    setR({ id, detalle: null, error: null });
    api(`/portal/publicaciones/${encodeURIComponent(id)}`)
      .then((d) => { if (vigente) setR({ id, detalle: prepararAviso(d), error: null }); })
      .catch((e) => {
        if (!vigente) return;
        setR({ id, detalle: null, error: e.message });
        if (/cerr|no encontrada/i.test(e.message)) cargarAvisos();   // ya venció: el catálogo está atrasado
      });
    return () => { vigente = false; };
  }, [id, intento]); // eslint-disable-line react-hooks/exhaustive-deps
  const previo = avisos?.find((a) => String(a.id) === String(id)) ?? null;
  const actual = r.id === id ? r : { detalle: null, error: null };
  return { aviso: actual.detalle ?? previo, detalle: actual.detalle, error: actual.error, reintentar: () => setIntento((n) => n + 1) };
}

export function AvisoNoDisponible({ error, reintentar }) {
  const cerrado = /cerr|no encontrada/i.test(error);
  return (
    <div className="po-in po-pagina">
      <Estado titulo={cerrado ? 'Este aviso ya no está disponible' : 'No pudimos cargar el aviso'}
        accion={cerrado ? <Link className="po-btn principal" to="/portal">Ver avisos abiertos</Link>
          : <button type="button" className="po-btn" onClick={reintentar}>Reintentar</button>}>
        {cerrado ? 'Cerró su plazo, fue adjudicado o se retiró de la venta.' : error}
      </Estado>
    </div>
  );
}

export default function Ficha() {
  const { id } = useParams();
  const { avisos } = usePortal();
  const { aviso: a, detalle, error, reintentar } = useAviso(id);
  useTitulo(a?.titulo);

  // Otros avisos parecidos: primero la misma familia y marca.
  const parecidos = useMemo(() => {
    if (!a || !avisos) return [];
    const puntos = (x) => (x.familia === a.familia ? 2 : 0) + (a.marca && x.marca === a.marca ? 1 : 0);
    return avisos.filter((x) => x.id !== a.id && puntos(x) > 0).sort((x, y) => puntos(y) - puntos(x)).slice(0, 5);
  }, [a?.id, avisos]); // eslint-disable-line react-hooks/exhaustive-deps

  if (error) return <AvisoNoDisponible error={error} reintentar={reintentar} />;
  if (!a) return <div className="po-in po-pagina"><div className="po-cargando" role="status" aria-label="Cargando aviso"><div className="esqueleto alto" /></div></div>;

  const fotos = detalle?.fotos ?? (a.foto ? [a.foto] : []);
  return (
    <div className="po-in po-pagina">
      <nav className="po-ruta" aria-label="Ruta">
        <Link to="/portal">Avisos</Link><Icono nombre="derecha" size={14} />
        <Link to={`/portal?tipo=${a.familia}`}>{FAMILIAS[a.familia]}</Link><Icono nombre="derecha" size={14} />
        <span aria-current="page">{a.titulo}</span>
      </nav>
      <div className="po-ficha">
        <div className="po-ficha-cab">
          <h1>{a.titulo}</h1>
          <div className="po-ficha-acc"><Guardar aviso={a} conTexto /><Compartir titulo={a.titulo} /></div>
        </div>

        <div className="po-ficha-id">
          {fotos.length > 0 && <Galeria key={a.id} aviso={a} fotos={fotos} />}
          <Placa aviso={a} publicado={detalle?.publicado_el} conSimbolo={!fotos.length} />
        </div>

        <Panel key={`p${a.id}`} aviso={a} detalle={detalle} />

        <div className="po-ficha-cuerpo">
          {detalle?.nota && (
            <section>
              <h2>Condiciones de la oferta</h2>
              <p className="po-texto">{detalle.nota}</p>
            </section>
          )}
        </div>
      </div>
      {parecidos.length > 0 && (
        <section className="po-parecidos">
          <h2>Avisos parecidos</h2>
          <Tabla conCierre>
            <ul className="po-lista">{parecidos.map((x) => <li key={x.id}><Fila aviso={x} conCierre /></li>)}</ul>
          </Tabla>
        </section>
      )}
    </div>
  );
}

// Placa de identificación, como la que trae atornillada cualquier equipo: el
// N° de parte y la marca primero, que es con lo que se reconoce un repuesto.
function Placa({ aviso: a, publicado, conSimbolo }) {
  const sitio = [a.sitio && sitioTxt(a.sitio), a.ubicacion && a.ubicacion !== a.sitio ? a.ubicacion : null].filter(Boolean).join(', ');
  const cortas = [
    a.parte && ['N° de parte', <><code>{a.parte}</code><Copiar texto={a.parte} que="N° de parte" /></>, 'grande'],
    a.marca && ['Marca', a.marca, a.parte && 'grande'],
    a.codigo && ['Código MEL', <>{a.codigo}<Copiar texto={a.codigo} que="código MEL" /></>],
    ['Tipo', FAMILIAS[a.familia]],
    sitio && ['Ubicación', sitio],
    publicado && ['Publicado', fechaLarga(publicado, { dia: false })],
  ].filter(Boolean);
  const largas = [
    a.catalogo && ['Descripción en el catálogo de materiales', a.catalogo],
    a.especificaciones && [esProveedor(a.especificaciones) ? 'Fabricante o proveedor' : 'Especificaciones', a.especificaciones],
  ].filter(Boolean);
  return (
    <section className={`po-placa${conSimbolo ? ' con-simbolo' : ''}`} aria-label="Identificación">
      {conSimbolo && <div className="po-placa-s"><Simbolo tipo={a.simbolo} size={116} /><small>Aviso sin fotografías</small></div>}
      <dl>
        {cortas.map(([k, v, c], i) => (
          // Con un número impar de casillas, la última ocupa el ancho completo.
          <div key={k} className={[c, i === cortas.length - 1 && cortas.length % 2 ? 'ancha' : ''].filter(Boolean).join(' ')}><dt>{k}</dt><dd>{v}</dd></div>
        ))}
        {largas.map(([k, v]) => <div key={k} className="ancha"><dt>{k}</dt><dd>{v}</dd></div>)}
      </dl>
      {a.traducido && <p>El título en español es una referencia. Para confirmar compatibilidad use la descripción del catálogo{a.parte ? ' y el N° de parte' : ''}.</p>}
    </section>
  );
}

// Plazo, monto y total a la vista antes de comprometerse a nada.
function Panel({ aviso: a, detalle }) {
  const { ofertas } = usePortal();
  const [monto, setMonto] = useState('');
  const [moneda, setMoneda] = useState('USD');
  const caja = useRef(null);
  const [aLaVista, setALaVista] = useState(true);
  useEffect(() => {
    const o = new IntersectionObserver(([e]) => setALaVista(e.isIntersecting));
    o.observe(caja.current);
    return () => o.disconnect();
  }, []);
  const n = leerMonto(monto);
  const valido = n != null;
  const mias = (ofertas ?? []).filter((o) => String(o.publicacion_id) === String(a.id) && o.estado === 'recibida');
  const tono = plazoTono(a.dias_restantes);
  return (
    <aside className="po-panel" aria-label="Presentar oferta" ref={caja}>
      <div className={`po-panel-cierre ${tono}`}><b>Cierra el {fechaLarga(a.cierra_el)}</b><span>{plazoTxt(a.dias_restantes)}</span></div>
      <div className="po-panel-in">
        {mias.length > 0 && (
          <p className="po-aviso-ok"><Icono nombre="check" size={16} />
            <span>Ya ofertó {mias.map((o) => dinero(o.monto, o.moneda)).join(' y ')} por este aviso. <Link to="/portal/mis-ofertas">Ver mis ofertas</Link></span></p>
        )}
        <div className="po-calc">
          <label htmlFor="ca-monto">¿Cuánto ofrece?</label>
          <div className="po-calc-m">
            <input id="ca-monto" type="text" inputMode="numeric" autoComplete="off" placeholder="Monto sin IVA" value={monto}
              onChange={(e) => setMonto(e.target.value)} onBlur={() => setMonto(escribirMonto)} aria-describedby="ca-ayuda" />
            <div role="radiogroup" aria-label="Moneda">
              {['USD', 'CLP'].map((m) => (
                <label key={m} className={moneda === m ? 'on' : ''}><input type="radio" name="ca-moneda" className="po-oculto" checked={moneda === m} onChange={() => setMoneda(m)} />{m}</label>
              ))}
            </div>
          </div>
          <small id="ca-ayuda">{monto.trim() && !valido ? 'Escriba solo el número, por ejemplo 28.500.' : a.oferta_minima != null ? `Oferta mínima: ${dinero(a.oferta_minima)}.` : 'Sin oferta mínima: usted propone el precio.'}</small>
        </div>
        {pareceEnPesos(n, moneda) && <p className="po-ojo">Está ofertando en dólares: {dinero(n)}. <button type="button" className="po-enlace" onClick={() => setMoneda('CLP')}>Cambiar a pesos</button></p>}
        {valido && detalle && <Desglose aviso={detalle} monto={n} moneda={moneda} titulo={null} />}
        <BotonOferta aviso={a} otra={mias.length > 0} oferta={valido ? { monto: n, moneda } : null} />
        {detalle?.ficha && (
          <a className="po-btn ancho" href={detalle.ficha.url} target="_blank" rel="noreferrer">
            <Icono nombre="bajar" size={17} />Ficha técnica <small>({detalle.ficha.tipo})</small>
          </a>
        )}
        <p className="po-panel-pie">
          {!valido && detalle?.comision_pct > 0 && <>A su oferta se suman la comisión de {Number(detalle.comision_pct).toLocaleString('es-CL')} % y el IVA. </>}
          Se evalúan el precio, el plazo de retiro, los antecedentes y la forma de pago. <Link to="/portal/como-comprar">Cómo comprar</Link>
        </p>
      </div>
      {/* En el teléfono el panel queda bajo la placa: el plazo y el acceso a
          ofertar se mantienen a mano mientras no se vea. */}
      {!aLaVista && (
        <div className="po-fija">
          <span><b>{plazoTxt(a.dias_restantes)}</b><small>Hasta el {fechaCorta(a.cierra_el)}</small></span>
          <button type="button" className="po-btn principal" onClick={() => caja.current.scrollIntoView({ block: 'center' })}>Ofertar</button>
        </div>
      )}
    </aside>
  );
}

// El botón siempre dice qué falta para ofertar, en vez de fallar al apretarlo.
function BotonOferta({ aviso, otra, oferta }) {
  const { esComprador, cuenta, errorCuenta, puedeOfertar, setVentana } = usePortal();
  const destino = `/portal/aviso/${aviso.id}/oferta${oferta ? `?monto=${oferta.monto}&moneda=${oferta.moneda}` : ''}`;
  const txt = oferta ? `Continuar con ${dinero(oferta.monto, oferta.moneda)}` : otra ? 'Presentar otra oferta' : 'Presentar oferta';
  if (!esComprador) return (
    <div className="po-panel-acc">
      <button type="button" className="po-btn principal ancho" onClick={() => setVentana({ tipo: 'acceso', destino })}>{txt}</button>
      <p>Necesita una cuenta de comprador. <button type="button" className="po-enlace" onClick={() => setVentana({ tipo: 'registro' })}>Crear cuenta</button></p>
    </div>
  );
  if (puedeOfertar) return (
    <div className="po-panel-acc"><Link className={`po-btn ${otra && !oferta ? '' : 'principal'} ancho`} to={destino}>{txt}</Link></div>
  );
  return (
    <div className="po-panel-acc">
      <button type="button" className="po-btn principal ancho" disabled>Presentar oferta</button>
      <p>{errorCuenta ? 'No pudimos verificar su cuenta. Recargue la página.'
        : !cuenta ? 'Verificando su cuenta…'
          : cuenta.dd_estado === 'rechazada' ? 'Su registro no fue aprobado para ofertar.'
            : 'Estamos revisando sus antecedentes. Le avisaremos por correo cuando pueda ofertar.'}</p>
    </div>
  );
}

function Compartir({ titulo }) {
  const [copiado, setCopiado] = useState(false);
  async function compartir() {
    const url = window.location.href;
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
      try { await navigator.share({ title: titulo, url }); } catch { /* cancelado */ }
      return;
    }
    try { await navigator.clipboard.writeText(url); setCopiado(true); setTimeout(() => setCopiado(false), 2500); } catch { window.prompt('Copie el enlace del aviso:', url); }
  }
  return (
    <button type="button" className="po-btn chico" onClick={compartir}>
      <Icono nombre={copiado ? 'check' : 'compartir'} size={17} /><span aria-live="polite">{copiado ? 'Enlace copiado' : 'Compartir'}</span>
    </button>
  );
}

function Galeria({ aviso, fotos }) {
  const [i, setI] = useState(0);
  const [grande, setGrande] = useState(false);
  const mover = (d) => setI((n) => (n + d + fotos.length) % fotos.length);
  // Con la foto ampliada, las flechas pasan las fotos esté donde esté el foco.
  useEffect(() => {
    if (!grande) return undefined;
    const tecla = (e) => { if (e.key === 'ArrowRight') mover(1); else if (e.key === 'ArrowLeft') mover(-1); };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [grande, fotos.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const actual = Math.min(i, fotos.length - 1);
  return (
    <div className="po-galeria">
      <button type="button" className="po-foto" onClick={() => setGrande(true)} aria-label="Ampliar foto">
        <img src={fotos[actual]} alt={`${aviso.titulo}, foto ${actual + 1} de ${fotos.length}`} />
        <span className="po-foto-n"><Icono nombre="ampliar" size={14} />{fotos.length > 1 ? `${actual + 1} / ${fotos.length}` : 'Ampliar'}</span>
      </button>
      {fotos.length > 1 && (
        <div className="po-tiras">
          {fotos.map((u, n) => (
            <button key={n} type="button" aria-pressed={n === actual} onClick={() => setI(n)} aria-label={`Ver foto ${n + 1}`}><img src={u} alt="" /></button>
          ))}
        </div>
      )}
      {grande && (
        <Dialogo titulo={`Fotos de ${aviso.titulo}`} className="visor" cierraFuera onClose={() => setGrande(false)}>
          <div className="po-visor">
            <img src={fotos[actual]} alt={`${aviso.titulo}, foto ${actual + 1} de ${fotos.length}`} />
            {fotos.length > 1 && (
              <div className="po-visor-nav">
                <button type="button" onClick={() => mover(-1)} aria-label="Foto anterior"><Icono nombre="volver" /></button>
                <span>{actual + 1} / {fotos.length}</span>
                <button type="button" onClick={() => mover(1)} aria-label="Foto siguiente"><Icono nombre="avanzar" /></button>
              </div>
            )}
          </div>
        </Dialogo>
      )}
    </div>
  );
}
