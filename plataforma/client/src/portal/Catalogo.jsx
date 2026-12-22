// Catálogo público: portada, índice por tipo y tabla de avisos vigentes.
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigationType, useSearchParams } from 'react-router-dom';
import { FAMILIAS, FAMILIA_SIMBOLO, buscar, dinero, fechaCorta, fechaLarga, plazoTono, plazoTxt } from './catalogo.js';
import { usePortal, useTitulo } from './contexto.jsx';
import { Estado, Guardar, Icono, MarcaParte, Miniatura, sitioTxt } from './piezas.jsx';
import Simbolo from './Simbolo.jsx';

const VISTA = 'gea_portal_vista';

// Orden por columna. Lo que no tiene dato va siempre al final, en ambos sentidos.
const texto = (campo) => (a, b) => String(a[campo]).localeCompare(String(b[campo]), 'es', { numeric: true });
const numero = (campo) => (a, b) => a[campo] - b[campo];
const COLUMNAS = {
  cierre: ['dias_restantes', numero('dias_restantes')],
  nombre: ['titulo', texto('titulo')],
  marca: ['marca', texto('marca')],
  parte: ['parte', texto('parte')],
  codigo: ['codigo', texto('codigo')],
  minima: ['oferta_minima', numero('oferta_minima')],
};
const leerOrden = (v) => {
  const col = String(v ?? '').replace(/^-/, '');
  return COLUMNAS[col] ? { col, baja: v[0] === '-' } : { col: 'cierre', baja: false };
};
const comparar = ({ col, baja }) => {
  const [campo, f] = COLUMNAS[col];
  return (a, b) => {
    if (a[campo] == null || b[campo] == null) return (a[campo] == null) - (b[campo] == null);
    return (baja ? -1 : 1) * f(a, b) || a.dias_restantes - b.dias_restantes;
  };
};

const contar = (xs, campo) => {
  const m = new Map();
  for (const x of xs) if (x[campo]) m.set(x[campo], (m.get(x[campo]) ?? 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]), 'es'));
};

// Filtros: [parámetro de la dirección, campo del aviso, cómo se escribe].
const FACETAS = [
  ['tipo', 'familia', (v) => FAMILIAS[v] ?? v],
  ['marca', 'marca', (v) => v],
  ['sitio', 'sitio', sitioTxt],
];

export default function Catalogo() {
  const { avisos, errorAvisos, cargarAvisos, scrollCatalogo, guardados } = usePortal();
  // Los filtros viven en la dirección: una búsqueda se puede compartir o guardar.
  const [params, setParams] = useSearchParams();
  const tipoNav = useNavigationType();
  useTitulo(null);

  // Al volver con «atrás» desde un aviso, se retoma la lista donde quedó.
  useLayoutEffect(() => {
    if (tipoNav === 'POP') window.scrollTo(0, scrollCatalogo.current);
    const guardar = () => { scrollCatalogo.current = window.scrollY; };
    window.addEventListener('scroll', guardar, { passive: true });
    return () => window.removeEventListener('scroll', guardar);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const q = params.get('q') ?? '';
  const conFoto = params.get('foto') === '1';
  const soloGuardados = params.get('guardados') === '1';
  const orden = leerOrden(params.get('orden'));
  const elegidos = Object.fromEntries(FACETAS.map(([p]) => [p, params.getAll(p)]));
  const filtrado = !!q || conFoto || soloGuardados || FACETAS.some(([p]) => elegidos[p].length);

  const poner = (cambios) => setParams((prev) => {
    const s = new URLSearchParams(prev);
    for (const [k, v] of Object.entries(cambios)) {
      s.delete(k);
      for (const x of [].concat(v ?? [])) if (x) s.append(k, x);
    }
    return s;
  }, { replace: true, preventScrollReset: true });
  const alternar = (param, v) => poner({
    [param]: elegidos[param].includes(v) ? elegidos[param].filter((x) => x !== v) : [...elegidos[param], v],
  });
  const limpiar = () => setParams({}, { replace: true });
  // Mismo encabezado otra vez: se invierte.
  const ordenar = (col) => {
    const v = orden.col === col && !orden.baja ? `-${col}` : col;
    poner({ orden: v === 'cierre' ? null : v });
  };

  const todos = avisos ?? [];
  const hallazgo = useMemo(() => (q ? buscar(todos, q) : null), [q, avisos]); // eslint-disable-line react-hooks/exhaustive-deps
  const pasa = (a, salvo) => (!hallazgo || hallazgo.hallados.has(a)) && (!conFoto || !!a.foto) && (!soloGuardados || guardados.has(a.id))
    && FACETAS.every(([p, campo]) => p === salvo || !elegidos[p].length || elegidos[p].includes(a[campo]));
  const lista = todos.filter((a) => pasa(a)).sort(comparar(orden));
  const conMinima = todos.some((a) => a.oferta_minima != null);
  const nFotos = todos.filter((a) => a.foto).length;
  const nGuardados = todos.filter((a) => guardados.has(a.id)).length;

  // Los repuestos se eligen por su número y no por su aspecto: la vista natural
  // es la tabla. Las tarjetas se ofrecen recién cuando hay fotos que mostrar.
  const hayTarjetas = nFotos * 3 >= todos.length;
  const [vistaElegida, setVistaElegida] = useState(() => localStorage.getItem(VISTA));
  const vista = hayTarjetas && vistaElegida === 'tarjetas' ? 'tarjetas' : 'lista';
  const cambiarVista = (v) => { setVistaElegida(v); localStorage.setItem(VISTA, v); };

  // Ordenado por cierre, los avisos se agrupan por el día en que cierran: el
  // plazo se dice una vez por grupo y no en cada fila.
  const porCierre = orden.col === 'cierre';
  const grupos = [];
  if (porCierre) for (const a of lista) {
    const g = grupos[grupos.length - 1];
    if (g?.cierra === a.cierra_el) g.avisos.push(a); else grupos.push({ cierra: a.cierra_el, avisos: [a] });
  } else if (lista.length) grupos.push({ avisos: lista });

  const chips = [
    q && [`«${q.trim()}»`, () => poner({ q: null })],
    soloGuardados && ['Guardados', () => poner({ guardados: null })],
    ...FACETAS.flatMap(([p, , txt]) => elegidos[p].map((v) => [txt(v), () => alternar(p, v)])),
    conFoto && ['Con fotos', () => poner({ foto: null })],
  ].filter(Boolean);

  return (
    <>
      {!q && !soloGuardados && <Portada avisos={avisos} error={errorAvisos} />}
      <div className="po-in po-catalogo" id="catalogo">
        {errorAvisos && !avisos ? (
          <Estado titulo="No pudimos cargar los avisos"
            accion={<button type="button" className="po-btn" onClick={cargarAvisos}>Reintentar</button>}>
            {errorAvisos === 'Failed to fetch' ? 'Revise su conexión e intente de nuevo.' : errorAvisos}
          </Estado>
        ) : !avisos ? <Cargando /> : !todos.length ? (
          <Estado titulo="No hay avisos abiertos en este momento"
            accion={<Link className="po-btn" to="/portal/como-comprar">Cómo comprar</Link>}>
            Cree su cuenta desde ya: la revisión de antecedentes queda lista para cuando se publiquen nuevos avisos.
          </Estado>
        ) : (<>
          <Tipos todos={todos} vivos={todos.filter((a) => pasa(a, 'tipo'))} elegidos={elegidos.tipo} poner={poner} />

          <section aria-label="Avisos">
            <div className="po-barra">
              <h2 aria-live="polite">
                {filtrado ? `${lista.length} de ${todos.length} avisos` : `${todos.length} ${todos.length === 1 ? 'aviso abierto' : 'avisos abiertos'}`}
              </h2>
              <div className="po-barra-der">
                {FACETAS.slice(1).map(([param, campo, txt]) => {
                  const opciones = contar(todos, campo);
                  if (opciones.length < 2) return null;
                  // Cada número dice cuántos avisos quedarían al elegir esa opción.
                  const vivos = new Map(contar(todos.filter((a) => pasa(a, param)), campo));
                  return (
                    <Desplegable key={param} titulo={param === 'marca' ? 'Marca' : 'Ubicación'} n={elegidos[param].length}>
                      {opciones.map(([v]) => (
                        <label key={v} className={`po-op${vivos.get(v) || elegidos[param].includes(v) ? '' : ' vacia'}`}>
                          <input type="checkbox" checked={elegidos[param].includes(v)} onChange={() => alternar(param, v)} />
                          <span>{txt(v)}</span><small>{vivos.get(v) ?? 0}</small>
                        </label>
                      ))}
                    </Desplegable>
                  );
                })}
                {nFotos > 0 && nFotos < todos.length && (
                  <button type="button" className="po-filtro" aria-pressed={conFoto} onClick={() => poner({ foto: conFoto ? null : '1' })}>Con fotos <small>{nFotos}</small></button>
                )}
                {(nGuardados > 0 || soloGuardados) && (
                  <button type="button" className="po-filtro" aria-pressed={soloGuardados} onClick={() => poner({ guardados: soloGuardados ? null : '1' })}>Guardados <small>{nGuardados}</small></button>
                )}
                <label className="po-orden">
                  <span>Ordenar por</span>
                  <select value={orden.col} onChange={(e) => poner({ orden: e.target.value === 'cierre' ? null : e.target.value })}>
                    <option value="cierre">Próximos a cerrar</option>
                    <option value="nombre">Nombre</option>
                    <option value="marca">Marca</option>
                    <option value="parte">N° de parte</option>
                    <option value="codigo">Código MEL</option>
                    {conMinima && <option value="minima">Oferta mínima</option>}
                  </select>
                </label>
                {hayTarjetas && (
                  <div className="po-vistas" role="group" aria-label="Forma de ver los avisos">
                    {['lista', 'tarjetas'].map((v) => (
                      <button key={v} type="button" aria-pressed={vista === v} onClick={() => cambiarVista(v)}
                        aria-label={v === 'lista' ? 'Ver como tabla' : 'Ver como tarjetas'}><Icono nombre={v} /></button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {chips.length > 0 && (
              <div className="po-activos">
                {chips.map(([txt, quitar]) => <button key={txt} type="button" onClick={quitar} aria-label={`Quitar filtro ${txt}`}>{txt}<Icono nombre="cerrar" size={13} /></button>)}
                <button type="button" className="todo" onClick={limpiar}>Quitar todo</button>
              </div>
            )}

            {hallazgo?.parecidos && lista.length > 0 && (
              <p className="po-parecen">Ningún aviso tiene todo lo que buscó. Estos son los más parecidos.</p>
            )}

            {!lista.length ? (
              <Estado titulo={soloGuardados && !nGuardados ? 'Todavía no guarda avisos' : 'Ningún aviso coincide'}
                accion={<button type="button" className="po-btn" onClick={limpiar}>Ver todos los avisos</button>}>
                {soloGuardados && !nGuardados ? 'Use el marcador de cada aviso para tenerlo a mano aquí.'
                  : 'Pruebe con el N° de parte, el código MEL o menos filtros. Puede buscar en español o en inglés.'}
              </Estado>
            ) : (
              <Tabla conMinima={conMinima} conCierre={!porCierre} orden={vista === 'lista' ? orden : null} ordenar={ordenar}>
                {grupos.map((g) => (
                  <section key={g.cierra ?? 'todos'} className="po-grupo">
                    {g.cierra && (
                      <header className={`po-cierre ${plazoTono(g.avisos[0].dias_restantes)}`}>
                        <h3>Cierran el {fechaLarga(g.cierra)}</h3>
                        <span>{plazoTxt(g.avisos[0].dias_restantes)}</span>
                        <small>{g.avisos.length} {g.avisos.length === 1 ? 'aviso' : 'avisos'}</small>
                      </header>
                    )}
                    <ul className={vista === 'lista' ? 'po-lista' : 'po-tarjetas'}>
                      {g.avisos.map((a) => (
                        <li key={a.id}>{vista === 'lista'
                          ? <Fila aviso={a} conMinima={conMinima} conCierre={!porCierre} />
                          : <Tarjeta aviso={a} conPlazo={!g.cierra} />}</li>
                      ))}
                    </ul>
                  </section>
                ))}
              </Tabla>
            )}
          </section>
        </>)}
      </div>
      {!filtrado && <ComoFunciona />}
    </>
  );
}

// Marco de la tabla: fija el ancho de las columnas para el encabezado y las
// filas. Con `orden` se muestran los encabezados, que además ordenan.
export function Tabla({ conMinima, conCierre, orden, ordenar, children }) {
  const anchos = (conSitio) => ['56px', 'minmax(0,2.5fr)', 'minmax(0,.9fr)', 'minmax(0,1.15fr)', 'minmax(0,.8fr)', conSitio && 'minmax(0,1fr)',
    conMinima && 'minmax(0,.9fr)', conCierre && 'minmax(0,.9fr)', '40px'].filter(Boolean).join(' ');
  const cab = (col, txt) => (
    <button type="button" className={orden.col === col ? 'on' : ''} onClick={() => ordenar(col)}
      aria-label={`Ordenar por ${txt}`} aria-pressed={orden.col === col}>
      {txt}<Icono nombre={orden.col === col ? (orden.baja ? 'baja' : 'sube') : 'orden'} size={13} />
    </button>
  );
  return (
    <div className="po-tabla" style={{ '--cols': anchos(true), '--cols-m': anchos(false) }}>
      {orden && (
        <div className="po-cab">
          <span />{cab('nombre', 'Componente')}{cab('marca', 'Marca')}{cab('parte', 'N° de parte')}{cab('codigo', 'Código MEL')}<span className="sitio">Ubicación</span>
          {conMinima && cab('minima', 'Oferta mínima')}{conCierre && cab('cierre', 'Cierra')}<span />
        </div>
      )}
      {children}
    </div>
  );
}

const Celda = ({ clase, nombre, children }) => (
  <span className={`po-c ${clase}${children ? '' : ' vacia'}`}><i className="po-oculto">{nombre}: </i>{children || '—'}</span>
);

// Toda la fila lleva al aviso: el enlace del título se estira sobre ella.
export function Fila({ aviso: a, conMinima, conCierre }) {
  return (
    <article className="po-fila">
      <Miniatura aviso={a} size={36} />
      <div className="po-fila-n">
        <Link to={`/portal/aviso/${a.id}`}>{a.titulo}</Link>
        {a.catalogo && <small>{a.catalogo}</small>}
      </div>
      <Celda clase="marca" nombre="Marca">{a.marca}</Celda>
      <Celda clase="parte" nombre="N° de parte">{a.parte && <code>{a.parte}</code>}</Celda>
      <Celda clase="codigo" nombre="Código MEL">{a.codigo}</Celda>
      <Celda clase="sitio" nombre="Ubicación">{a.sitio && sitioTxt(a.sitio)}</Celda>
      {conMinima && <Celda clase="minima" nombre="Oferta mínima">{a.oferta_minima != null && dinero(a.oferta_minima)}</Celda>}
      {conCierre && (
        <span className={`po-c cierra ${plazoTono(a.dias_restantes)}`}><i className="po-oculto">Cierra: </i>{fechaCorta(a.cierra_el)}<small>{plazoTxt(a.dias_restantes)}</small></span>
      )}
      <Guardar aviso={a} />
    </article>
  );
}

function Tarjeta({ aviso: a, conPlazo }) {
  return (
    <article className="po-tarjeta">
      <Miniatura aviso={a} size={76} />
      <Link to={`/portal/aviso/${a.id}`}>{a.titulo}</Link>
      <MarcaParte aviso={a} />
      <span className="po-tarjeta-p">
        {a.sitio && <span>{sitioTxt(a.sitio)}</span>}
        {a.oferta_minima != null && <b>Desde {dinero(a.oferta_minima)}</b>}
        {conPlazo && <span className={`po-plazo ${plazoTono(a.dias_restantes)}`}>{plazoTxt(a.dias_restantes)}</span>}
      </span>
      <Guardar aviso={a} />
    </article>
  );
}

// Índice por tipo, como el de un catálogo de partes. Se elige uno a la vez.
function Tipos({ todos, vivos, elegidos, poner }) {
  const tipos = contar(todos, 'familia');
  if (tipos.length < 3) return null;
  const n = new Map(contar(vivos, 'familia'));
  const celdas = tipos.length + 1;
  // Columnas que dejan menos casillas sueltas en la última fila.
  const cols = celdas <= 7 ? celdas : [6, 7, 5].reduce((m, c) => ((c - celdas % c) % c < (m - celdas % m) % m ? c : m));
  const celda = (v, txt, simbolo, cuantos) => {
    const on = v ? elegidos.includes(v) : !elegidos.length;
    return (
      <button key={v ?? 'todos'} type="button" aria-pressed={on} disabled={!cuantos && !on} onClick={() => poner({ tipo: on ? null : v })}>
        <Simbolo tipo={simbolo} size={34} /><span>{txt}<small>{cuantos}</small></span>
      </button>
    );
  };
  return (
    <div className="po-tipos" role="group" aria-label="Tipo de componente" style={{ '--n': cols }}>
      {celda(null, 'Todos los tipos', 'todos', vivos.length)}
      {tipos.map(([v]) => celda(v, FAMILIAS[v] ?? v, FAMILIA_SIMBOLO[v], n.get(v) ?? 0))}
    </div>
  );
}

function Desplegable({ titulo, n, children }) {
  const [abierto, setAbierto] = useState(false);
  const caja = useRef(null);
  const id = useId();
  useEffect(() => {
    if (!abierto) return undefined;
    const fuera = (e) => { if (!caja.current?.contains(e.target)) setAbierto(false); };
    const tecla = (e) => { if (e.key === 'Escape') { setAbierto(false); caja.current?.querySelector('button')?.focus(); } };
    document.addEventListener('pointerdown', fuera);
    document.addEventListener('focusin', fuera);
    document.addEventListener('keydown', tecla);
    return () => {
      document.removeEventListener('pointerdown', fuera);
      document.removeEventListener('focusin', fuera);
      document.removeEventListener('keydown', tecla);
    };
  }, [abierto]);
  return (
    <div className="po-desp" ref={caja}>
      <button type="button" className={`po-filtro${n ? ' con' : ''}`} aria-expanded={abierto} aria-controls={id} onClick={() => setAbierto(!abierto)}>
        {titulo}{n > 0 && <small>{n}</small>}<Icono nombre="abajo" size={15} />
      </button>
      <div id={id} className="po-desp-in" hidden={!abierto} role="group" aria-label={titulo}>{children}</div>
    </div>
  );
}

// Portada: la foto es siempre la de un activo que está en venta, nunca una de
// archivo. Sin ningún aviso con foto, la portada queda solo con el texto.
function Portada({ avisos, error }) {
  const destacado = useMemo(() => {
    const con = (avisos ?? []).filter((a) => a.foto);
    return con.find((a) => a.familia === 'equipos') ?? con[0] ?? null;
  }, [avisos]);
  const proximo = (avisos ?? []).reduce((m, a) => (!m || a.dias_restantes < m.dias_restantes ? a : m), null);
  const espera = !avisos && !error;
  return (
    <header className={`po-portada${destacado || espera ? ' con-foto' : ''}`}>
      <div className="po-in">
        <div className="po-portada-t">
          <h1>Repuestos y equipos mineros en venta</h1>
          <p>Minera Escondida vende por oferta los componentes y equipos que da de baja. Usted propone el precio y sigue el resultado en línea.</p>
          <p className="po-portada-d">
            {proximo && <span>El próximo cierre es el <b>{fechaLarga(proximo.cierra_el)}</b>. </span>}
            <Link to="/portal/como-comprar">Cómo comprar</Link>
          </p>
        </div>
        {destacado ? (
          <Link className="po-portada-f" to={`/portal/aviso/${destacado.id}`}>
            <img src={destacado.foto} alt={destacado.titulo} />
            <span><b>{destacado.titulo}</b><small>Recibe ofertas hasta el {fechaLarga(destacado.cierra_el, { dia: false })}</small><Icono nombre="avanzar" /></span>
          </Link>
        ) : espera ? <div className="po-portada-f" /> : null}
      </div>
    </header>
  );
}

const PASOS = [
  ['Cree su cuenta', 'Con razón social, RUT y correo. Revisamos sus antecedentes y le avisamos cuando pueda ofertar.'],
  ['Proponga su precio', 'En dólares o en pesos. Antes de enviar ve el total con comisión e IVA.'],
  ['Espere la adjudicación', 'Se evalúan el precio, el plazo de retiro, los antecedentes y la forma de pago. Le informamos el resultado.'],
  ['Pague y retire', 'Coordinamos con usted el pago y el retiro de lo adjudicado.'],
];
function ComoFunciona() {
  const { esComprador, setVentana } = usePortal();
  return (
    <section className="po-funciona">
      <div className="po-in">
        <h2>Cómo funciona la compra</h2>
        <ol>{PASOS.map(([t, d]) => <li key={t}><h3>{t}</h3><p>{d}</p></li>)}</ol>
        <div className="po-fila-btn">
          {!esComprador && <button type="button" className="po-btn principal" onClick={() => setVentana({ tipo: 'registro' })}>Crear cuenta</button>}
          <Link className="po-btn" to="/portal/como-comprar">Ver el proceso completo</Link>
        </div>
      </div>
    </section>
  );
}

function Cargando() {
  return (
    <div className="po-cargando" role="status" aria-label="Cargando avisos">
      {Array.from({ length: 8 }, (_, i) => <div key={i} className="esqueleto" />)}
    </div>
  );
}
