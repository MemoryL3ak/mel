// Ingreso, registro y recuperación de contraseña del comprador.
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { usePortal } from './contexto.jsx';
import { Campo, Dialogo, correoMalo, formatoRut, rutCorto } from './piezas.jsx';

export default function VentanaCuenta() {
  const { ventana, setVentana } = usePortal();
  if (!ventana) return null;
  const cerrar = () => setVentana(null);
  const ir = (tipo, extra) => setVentana({ ...ventana, tipo, ...extra });
  const Cuerpo = { acceso: Acceso, registro: Registro, recuperar: Recuperar }[ventana.tipo];
  const titulo = { acceso: 'Ingresar', registro: 'Crear cuenta', recuperar: 'Recuperar contraseña' }[ventana.tipo];
  // key: al pasar de una a otra se parte con el formulario limpio.
  return <Dialogo titulo={titulo} onClose={cerrar}><Cuerpo key={ventana.tipo} ventana={ventana} cerrar={cerrar} ir={ir} /></Dialogo>;
}

function Acceso({ ventana, cerrar, ir }) {
  const { login, logout } = usePortal();
  const navegar = useNavigate();
  const [f, setF] = useState({ correo: ventana.correo ?? '', clave: '' });
  const [error, setError] = useState(null);
  const [enviando, setEnviando] = useState(false);
  async function enviar(e) {
    e.preventDefault();
    if (enviando) return;
    if (!f.correo.trim() || !f.clave) return setError('Escriba su correo y su contraseña.');
    setError(null); setEnviando(true);
    try {
      const u = await login(f.correo.trim().toLowerCase(), f.clave);
      if (u.role !== 'comprador') {
        logout();
        setError('Esta cuenta es de la plataforma interna, no de comprador. Use el acceso interno, al pie de la página.');
        return setEnviando(false);
      }
      cerrar();
      if (ventana.destino) navegar(ventana.destino);
    } catch (err) { setError(err.message); setEnviando(false); }
  }
  return (
    <form onSubmit={enviar} noValidate>
      <h2>Ingresar</h2>
      <p className="po-sub">{ventana.destino ? 'Para presentar una oferta necesita su cuenta de comprador.' : 'Con su cuenta de comprador puede ofertar y seguir sus ofertas.'}</p>
      {error && <p className="po-alerta" role="alert">{error}</p>}
      <Campo id="ac-correo" label="Correo">
        <input id="ac-correo" type="email" autoComplete="username" value={f.correo}
          onChange={(e) => setF({ ...f, correo: e.target.value })} />
      </Campo>
      <Campo id="ac-clave" label="Contraseña">
        <input id="ac-clave" type="password" autoComplete="current-password" value={f.clave}
          onChange={(e) => setF({ ...f, clave: e.target.value })} />
      </Campo>
      <button className="po-btn principal ancho" disabled={enviando}>{enviando ? 'Ingresando…' : 'Ingresar'}</button>
      <div className="po-dialogo-pie">
        <button type="button" className="po-enlace" onClick={() => ir('recuperar', { correo: f.correo })}>¿Olvidó su contraseña?</button>
        <button type="button" className="po-enlace" onClick={() => ir('registro')}>Crear cuenta</button>
      </div>
    </form>
  );
}

function Registro({ cerrar, ir }) {
  const { login } = usePortal();
  const [f, setF] = useState({ razon_social: '', rut: '', email: '', telefono: '', password: '' });
  const [errores, setErrores] = useState({});
  const [error, setError] = useState(null);
  const [enviando, setEnviando] = useState(false);
  const [listo, setListo] = useState(false);
  const set = (k) => (e) => { setF({ ...f, [k]: e.target.value }); setErrores((m) => (m[k] ? { ...m, [k]: undefined } : m)); };
  async function enviar(e) {
    e.preventDefault();
    if (enviando) return;
    const m = {};
    if (!f.razon_social.trim()) m.razon_social = 'Escriba la razón social o su nombre completo.';
    if (rutCorto(f.rut)) m.rut = 'Escriba un RUT válido, por ejemplo 76.632.059-7.';
    if (correoMalo(f.email)) m.email = 'Escriba un correo válido.';
    if (f.password.length < 8) m.password = 'Use al menos 8 caracteres.';
    setErrores(m); setError(null);
    if (Object.keys(m).length) return document.getElementById(`re-${Object.keys(m)[0]}`)?.focus();
    setEnviando(true);
    try {
      await api('/portal/registro', { method: 'POST', body: f });
    } catch (err) { setError(err.message); return setEnviando(false); }
    // La cuenta nace activa: se entra de inmediato, sin pedir los datos otra
    // vez. Si el ingreso falla, el registro igual quedó hecho.
    await login(f.email.trim().toLowerCase(), f.password).catch(() => {});
    setListo(true);
  }
  if (listo) return (
    <div>
      <h2>Recibimos su registro</h2>
      <p className="po-sub">Ahora revisaremos los antecedentes de <b>{f.razon_social.trim()}</b>. Le avisaremos a <b>{f.email.trim()}</b> cuando pueda presentar ofertas. Mientras tanto puede revisar el catálogo.</p>
      <button type="button" className="po-btn principal ancho" onClick={cerrar}>Ver el catálogo</button>
    </div>
  );
  return (
    <form onSubmit={enviar} noValidate>
      <h2>Crear cuenta de comprador</h2>
      <p className="po-sub">Revisamos los antecedentes de cada comprador (due diligence) antes de habilitarlo para ofertar.</p>
      {error && <p className="po-alerta" role="alert">{error}</p>}
      <Campo id="re-razon_social" label="Razón social" error={errores.razon_social}>
        <input id="re-razon_social" autoComplete="organization" value={f.razon_social} onChange={set('razon_social')} />
      </Campo>
      <div className="po-dos">
        <Campo id="re-rut" label="RUT" error={errores.rut}>
          <input id="re-rut" value={f.rut} onChange={set('rut')} onBlur={() => setF((s) => ({ ...s, rut: formatoRut(s.rut) }))} placeholder="76.632.059-7" />
        </Campo>
        <Campo id="re-telefono" label="Teléfono (opcional)">
          <input id="re-telefono" type="tel" autoComplete="tel" value={f.telefono} onChange={set('telefono')} placeholder="+56 9 8765 4321" />
        </Campo>
      </div>
      <Campo id="re-email" label="Correo" ayuda="Será su usuario, y ahí recibirá el resultado de sus ofertas." error={errores.email}>
        <input id="re-email" type="email" autoComplete="email" value={f.email} onChange={set('email')} />
      </Campo>
      <Campo id="re-password" label="Contraseña" ayuda="Mínimo 8 caracteres." error={errores.password}>
        <input id="re-password" type="password" autoComplete="new-password" value={f.password} onChange={set('password')} />
      </Campo>
      <button className="po-btn principal ancho" disabled={enviando}>{enviando ? 'Creando cuenta…' : 'Crear cuenta'}</button>
      <div className="po-dialogo-pie">
        <span>¿Ya tiene cuenta?</span>
        <button type="button" className="po-enlace" onClick={() => ir('acceso')}>Ingresar</button>
      </div>
    </form>
  );
}

function Recuperar({ ventana, cerrar, ir }) {
  const [correo, setCorreo] = useState(ventana.correo ?? '');
  const [enviado, setEnviado] = useState(null);
  const [error, setError] = useState(null);
  const [enviando, setEnviando] = useState(false);
  async function enviar(e) {
    e.preventDefault();
    if (enviando) return;
    if (correoMalo(correo)) return setError('Escriba un correo válido.');
    setError(null); setEnviando(true);
    try {
      const r = await api('/auth/recuperar', { method: 'POST', body: { correo: correo.trim(), ambito: 'portal' } });
      setEnviado(r.mensaje);
    } catch (err) { setError(err.message); setEnviando(false); }
  }
  if (enviado) return (
    <div>
      <h2>Revise su correo</h2>
      <p className="po-sub">{enviado}</p>
      <button type="button" className="po-btn principal ancho" onClick={cerrar}>Entendido</button>
    </div>
  );
  return (
    <form onSubmit={enviar} noValidate>
      <h2>Recuperar contraseña</h2>
      <p className="po-sub">Le enviaremos un enlace para definir una contraseña nueva.</p>
      <Campo id="rc-correo" label="Correo con que se registró" error={error}>
        <input id="rc-correo" type="email" autoComplete="username" value={correo} onChange={(e) => setCorreo(e.target.value)} />
      </Campo>
      <button className="po-btn principal ancho" disabled={enviando}>{enviando ? 'Enviando…' : 'Enviar enlace'}</button>
      <div className="po-dialogo-pie">
        <button type="button" className="po-enlace" onClick={() => ir('acceso')}>Volver a ingresar</button>
      </div>
    </form>
  );
}
