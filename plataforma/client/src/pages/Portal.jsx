import { useEffect, useLayoutEffect, useState } from 'react';
import { BrowserRouter, Link, NavLink, Navigate, Route, Routes, useLocation, useNavigate, useNavigationType, useSearchParams } from 'react-router-dom';
import { AuthProvider } from '../auth.jsx';
import { Logo, ToastProvider } from '../ui.jsx';
import { FAMILIAS } from '../portal/catalogo.js';
import { PortalProvider, usePortal } from '../portal/contexto.jsx';
import { Icono, irAlCatalogo } from '../portal/piezas.jsx';
import Catalogo from '../portal/Catalogo.jsx';
import Ficha from '../portal/Ficha.jsx';
import Oferta from '../portal/Oferta.jsx';
import MisOfertas from '../portal/MisOfertas.jsx';
import ComoComprar from '../portal/ComoComprar.jsx';
import VentanaCuenta from '../portal/Cuenta.jsx';
import '../portal/portal.css';

// Portal público de venta de activos. Se consulta sin credenciales; para ofertar
// hay que registrarse, pasar due diligence e iniciar sesión. El comprador es
// externo y nunca ve el panel interno, así que el portal tiene su propia
// identidad y no reusa el layout de la aplicación. Tampoco su código: es una
// aplicación aparte (ver main.jsx), para que quien entra desde el teléfono a
// mirar un repuesto no descargue el panel completo.
export default function Portal() {
  return (
    <ToastProvider><AuthProvider><BrowserRouter>
      <Routes><Route path="/portal/*" element={<Sitio />} /></Routes>
    </BrowserRouter></AuthProvider></ToastProvider>
  );
}

function Sitio() {
  // Los colores del portal se aplican al documento: los avisos emergentes se
  // dibujan fuera de esta página y tienen que verse igual.
  useLayoutEffect(() => {
    const raiz = document.documentElement;
    raiz.dataset.sitio = 'portal';
    const previa = window.history.scrollRestoration;
    window.history.scrollRestoration = 'manual';   // la posición la maneja el catálogo
    return () => { delete raiz.dataset.sitio; window.history.scrollRestoration = previa; };
  }, []);
  return (
    <PortalProvider>
      <div className="po">
        <a className="po-saltar" href="#contenido">Saltar al contenido</a>
        <Barra />
        <AvisoCuenta />
        <main id="contenido" tabIndex={-1}>
          <Routes>
            <Route index element={<Catalogo />} />
            <Route path="aviso/:id" element={<Ficha />} />
            <Route path="aviso/:id/oferta" element={<Oferta />} />
            <Route path="mis-ofertas" element={<MisOfertas />} />
            <Route path="como-comprar" element={<ComoComprar />} />
            <Route path="*" element={<Navigate to="/portal" replace />} />
          </Routes>
        </main>
        <Pie />
        <VentanaCuenta />
      </div>
      <Arriba />
    </PortalProvider>
  );
}

// Cada página nueva parte desde arriba; con «atrás», el catálogo retoma su lugar.
function Arriba() {
  const { pathname, hash } = useLocation();
  const tipo = useNavigationType();
  useLayoutEffect(() => { if (tipo !== 'POP' || pathname.replace(/\/$/, '') !== '/portal') window.scrollTo(0, 0); }, [pathname]);
  // «Preguntas frecuentes» apunta a una parte de la página.
  useEffect(() => { if (hash) document.getElementById(hash.slice(1))?.scrollIntoView(); }, [pathname, hash]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

function Barra() {
  const { user, esComprador, logout, setVentana, guardados, avisos } = usePortal();
  const n = (avisos ?? []).filter((x) => guardados.has(x.id)).length;
  return (
    <header className="po-barra-sup">
      <div className="po-in">
        <Link className="po-logo" to="/portal"><Logo size={34} /><span><b>Venta de activos</b><small>Minera Escondida</small></span></Link>
        <Buscador />
        <nav aria-label="Principal">
          <NavLink className="ancho-solo" to="/portal/como-comprar">Cómo comprar</NavLink>
          <Link className="po-nav-g" to="/portal?guardados=1" aria-label={`Guardados: ${n}`}><Icono nombre="guardar" size={19} /><span>Guardados</span>{n > 0 && <i>{n}</i>}</Link>
          {esComprador ? (<>
            <NavLink to="/portal/mis-ofertas">Mis ofertas</NavLink>
            <span className="po-quien" title={user.name}>{user.name}</span>
            <button type="button" className="po-nav-b" onClick={logout}>Salir</button>
          </>) : (<>
            <button type="button" className="po-nav-b" onClick={() => setVentana({ tipo: 'acceso' })}>Ingresar</button>
            <button type="button" className="po-btn chico principal" onClick={() => setVentana({ tipo: 'registro' })}>Crear cuenta</button>
          </>)}
        </nav>
      </div>
    </header>
  );
}

// Un solo buscador para todo el portal. En el catálogo filtra mientras se
// escribe; desde otra página lleva al catálogo al confirmar.
function Buscador() {
  const [params, setParams] = useSearchParams();
  const { pathname } = useLocation();
  const navegar = useNavigate();
  const enCatalogo = pathname.replace(/\/$/, '') === '/portal';
  const q = enCatalogo ? params.get('q') ?? '' : '';
  const [texto, setTexto] = useState(q);
  useEffect(() => { setTexto(q); }, [q]);
  const escribir = (v) => {
    setTexto(v);
    if (!enCatalogo) return;
    setParams((prev) => { const s = new URLSearchParams(prev); if (v.trim()) s.set('q', v); else s.delete('q'); return s; }, { replace: true });
  };
  return (
    <form className="po-buscar" role="search" onSubmit={(e) => {
      e.preventDefault();
      if (!enCatalogo) navegar(texto.trim() ? `/portal?q=${encodeURIComponent(texto.trim())}` : '/portal');
      else irAlCatalogo();
    }}>
      <input type="search" value={texto} onChange={(e) => escribir(e.target.value)}
        placeholder="Nombre, marca, N° de parte o código MEL" aria-label="Buscar avisos" />
      <button type="submit" aria-label="Buscar"><Icono nombre="lupa" /></button>
    </form>
  );
}

// Mientras no pueda ofertar, el comprador ve en qué va su cuenta.
function AvisoCuenta() {
  const { cuenta } = usePortal();
  if (!cuenta || cuenta.dd_estado === 'aprobada') return null;
  const no = cuenta.dd_estado === 'rechazada';
  return (
    <div className={`po-cuenta${no ? ' no' : ''}`}>
      <p className="po-in">{no
        ? <><b>Su registro no fue aprobado.</b> Con esta cuenta puede ver los avisos, pero no ofertar.</>
        : <><b>Su cuenta está en revisión.</b> Le avisaremos por correo cuando pueda presentar ofertas.</>}</p>
    </div>
  );
}

function Pie() {
  const { avisos } = usePortal();
  const n = new Map();
  for (const x of avisos ?? []) n.set(x.familia, (n.get(x.familia) ?? 0) + 1);
  const tipos = [...n].sort((x, y) => y[1] - x[1]).slice(0, 5);
  return (
    <footer className="po-pie">
      <div className="po-in">
        <div className="po-pie-m"><Logo size={34} /><p><b>Venta de activos</b>Minera Escondida Limitada<br />Antofagasta, Chile</p></div>
        {tipos.length > 0 && (
          <nav aria-label="Avisos por tipo"><b>Avisos</b>
            {tipos.map(([v]) => <Link key={v} to={`/portal?tipo=${v}`}>{FAMILIAS[v] ?? v}</Link>)}
          </nav>
        )}
        <nav aria-label="Comprar"><b>Comprar</b>
          <Link to="/portal">Todos los avisos</Link>
          <Link to="/portal/como-comprar">Cómo comprar</Link>
          <Link to="/portal/como-comprar#preguntas">Preguntas frecuentes</Link>
        </nav>
        <nav aria-label="Su cuenta"><b>Su cuenta</b>
          <Link to="/portal/mis-ofertas">Mis ofertas</Link>
          <Link to="/portal?guardados=1">Avisos guardados</Link>
          {/* Cambio de ámbito de sesión: se recarga en vez de navegar, para que el
              panel lea la suya. La del comprador queda intacta aquí. */}
          <a href="/">Acceso interno</a>
        </nav>
      </div>
    </footer>
  );
}
