// Presentación de una oferta. Va en página propia y no en una ventana: son
// varios datos, hay que leer las condiciones y conviene ver el desglose.
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import { dinero, escribirMonto, fechaLarga, leerMonto, pareceEnPesos, plazoTono, plazoTxt } from './catalogo.js';
import { usePortal, useTitulo } from './contexto.jsx';
import { AvisoNoDisponible, useAviso } from './Ficha.jsx';
import { Campo, Desglose, Estado, Icono, MarcaParte, Miniatura, correoMalo, formatoRut, rutCorto } from './piezas.jsx';

const PLAZOS = ['5 días hábiles', '10 días hábiles', '15 días hábiles'];
const PAGOS = ['Transferencia 100%', '50% + 50% a 30 días', 'Otra (indicar en comentarios)'];

// Los RUT de empresa parten en 50 millones.
const esEmpresa = (rut) => Number(String(rut || '').replace(/[.\s]/g, '').split('-')[0]) >= 50_000_000;

export default function Oferta() {
  const { id } = useParams();
  const { esComprador, cuenta, errorCuenta, puedeOfertar, cargarCuenta, setVentana } = usePortal();
  const { aviso, detalle, error, reintentar } = useAviso(id);
  const { pathname, search } = useLocation();
  useTitulo(aviso && `Oferta por ${aviso.titulo}`);

  if (error) return <AvisoNoDisponible error={error} reintentar={reintentar} />;
  const marco = (hijo) => (
    <div className="po-in po-pagina">
      <Link className="po-volver" to={`/portal/aviso/${id}`}><Icono nombre="volver" size={16} />Volver al aviso</Link>
      {hijo}
    </div>
  );
  if (!esComprador) return marco(
    <Estado titulo="Ingrese para presentar su oferta"
      accion={<div className="po-fila-btn">
        <button type="button" className="po-btn principal" onClick={() => setVentana({ tipo: 'acceso', destino: pathname + search })}>Ingresar</button>
        <button type="button" className="po-btn" onClick={() => setVentana({ tipo: 'registro' })}>Crear cuenta</button>
      </div>}>Las ofertas se presentan con una cuenta de comprador habilitada.</Estado>);
  if (errorCuenta) return marco(
    <Estado titulo="No pudimos verificar su cuenta"
      accion={<button type="button" className="po-btn" onClick={cargarCuenta}>Reintentar</button>}>{errorCuenta}</Estado>);
  if (!cuenta || !detalle) return marco(<div className="po-cargando" role="status" aria-label="Cargando"><div className="esqueleto alto" /></div>);
  if (!puedeOfertar) return marco(
    <Estado titulo={cuenta.dd_estado === 'rechazada' ? 'Su registro no fue aprobado' : 'Su cuenta está en revisión'}
      accion={<Link className="po-btn" to="/portal">Ver el catálogo</Link>}>
      {cuenta.dd_estado === 'rechazada' ? 'Con esta cuenta no es posible presentar ofertas.'
        : `Estamos revisando los antecedentes de ${cuenta.razon_social}. Le avisaremos por correo cuando pueda ofertar.`}
    </Estado>);
  return marco(<Formulario key={detalle.id} aviso={detalle} cuenta={cuenta} />);
}

function Formulario({ aviso, cuenta }) {
  const { cargarOfertas } = usePortal();
  // El monto y la moneda vienen puestos si ya los calculó en el aviso.
  const [params] = useSearchParams();
  // Los datos de la cuenta van puestos; siguen siendo editables porque quien
  // oferta no siempre es quien se registró.
  const empresa = esEmpresa(cuenta.rut);
  const [f, setF] = useState({
    solicitante_tipo: empresa ? 'empresa' : 'persona',
    solicitante_nombre: empresa ? '' : cuenta.razon_social ?? '',
    solicitante_rut: empresa ? '' : formatoRut(cuenta.rut),
    solicitante_telefono: cuenta.telefono ?? '', solicitante_email: cuenta.email ?? '',
    empresa_rut: empresa ? formatoRut(cuenta.rut) : '', empresa_razon_social: empresa ? cuenta.razon_social ?? '' : '',
    monto: leerMonto(params.get('monto')) ? escribirMonto(params.get('monto')) : '', moneda: params.get('moneda') === 'CLP' ? 'CLP' : 'USD', plazo_retiro: PLAZOS[0], forma_pago: PAGOS[0], comentarios: '',
  });
  const [errores, setErrores] = useState({});
  const [error, setError] = useState(null);
  const [enviando, setEnviando] = useState(false);
  const [hecha, setHecha] = useState(null);
  const enCurso = useRef(false);
  useEffect(() => { if (hecha) window.scrollTo(0, 0); }, [hecha]);
  // Al corregir un campo se borra su error; los demás siguen marcados.
  const set = (k) => (e) => {
    const { value } = e.target;
    setF((s) => ({ ...s, [k]: value }));
    setErrores((m) => (m[k] ? { ...m, [k]: undefined } : m));
  };
  const alSalirRut = (k) => () => setF((s) => ({ ...s, [k]: formatoRut(s[k]) }));

  // La oferta va en montos enteros.
  const monto = leerMonto(f.monto);
  const valido = monto != null;

  function revisar() {
    // En el orden de la página: el foco va al primero que falte.
    const m = {};
    if (!valido) m.monto = f.monto.trim() ? 'Escriba solo el número, por ejemplo 28.500.' : 'Escriba el monto de su oferta.';
    else if (f.moneda === 'USD' && aviso.oferta_minima != null && monto < aviso.oferta_minima) m.monto = `La oferta mínima es ${dinero(aviso.oferta_minima)}.`;
    if (f.forma_pago === PAGOS[2] && !f.comentarios.trim()) m.comentarios = 'Indique aquí la forma de pago que propone.';
    const deEmpresa = f.solicitante_tipo === 'empresa';
    if (deEmpresa && !f.empresa_razon_social.trim()) m.empresa_razon_social = 'Escriba la razón social.';
    if (deEmpresa && rutCorto(f.empresa_rut)) m.empresa_rut = 'Escriba el RUT de la empresa.';
    if (!f.solicitante_nombre.trim()) m.solicitante_nombre = 'Escriba el nombre de quien presenta la oferta.';
    if (rutCorto(f.solicitante_rut)) m.solicitante_rut = 'Escriba un RUT válido.';
    if (!f.solicitante_telefono.trim()) m.solicitante_telefono = 'Escriba un teléfono de contacto.';
    if (correoMalo(f.solicitante_email)) m.solicitante_email = 'Escriba un correo válido.';
    return m;
  }

  async function enviar(e) {
    e.preventDefault();
    const m = revisar();
    setErrores(m); setError(null);
    const primero = Object.keys(m)[0];
    if (primero) return document.getElementById(`of-${primero}`)?.focus();
    // La marca se revisa antes de esperar: un doble clic no puede dejar dos ofertas.
    if (enCurso.current) return undefined;
    enCurso.current = true; setEnviando(true);
    try {
      await api('/portal/ofertas', { method: 'POST', body: { ...f, publicacion_id: aviso.id, monto } });
      setHecha({ monto, moneda: f.moneda, correo: f.solicitante_email.trim() });
      cargarOfertas().catch(() => {});
    } catch (err) { setError(err.message); } finally { enCurso.current = false; setEnviando(false); }
    return undefined;
  }

  if (hecha) return (
    <div className="po-hecha">
      <span className="po-hecha-i"><Icono nombre="check" size={30} /></span>
      <h1>Su oferta quedó registrada</h1>
      <p>Ofertó <b>{dinero(hecha.monto, hecha.moneda)}</b> por <b>{aviso.titulo}</b>. Enviamos la confirmación a {hecha.correo}, y por ese medio le informaremos el resultado.</p>
      <div className="po-fila-btn">
        <Link className="po-btn principal" to="/portal/mis-ofertas">Ver mis ofertas</Link>
        <Link className="po-btn" to="/portal">Seguir viendo avisos</Link>
      </div>
    </div>
  );

  const campo = (k, label, extra = {}, ayuda) => (
    <Campo id={`of-${k}`} label={label} ayuda={ayuda} error={errores[k]}>
      <input id={`of-${k}`} value={f[k]} onChange={set(k)} aria-invalid={!!errores[k]} aria-describedby={errores[k] ? `of-${k}-e` : undefined} {...extra} />
    </Campo>
  );
  const desglose = <Desglose aviso={aviso} monto={valido ? monto : null} moneda={f.moneda} />;
  return (
    <form className="po-oferta" onSubmit={enviar} noValidate>
      <h1>Presentar oferta</h1>
      <div className="po-oferta-f">
        <fieldset className="po-bloque">
          <legend>Su oferta</legend>
          <div className="po-monto">
            {campo('monto', 'Monto ofertado, sin IVA', { inputMode: 'numeric', autoComplete: 'off', placeholder: '0',
              onBlur: () => setF((s) => ({ ...s, monto: escribirMonto(s.monto) })) },
              aviso.oferta_minima != null ? `Oferta mínima: ${dinero(aviso.oferta_minima)}. Sin decimales.` : 'Sin decimales.')}
            <Campo id="of-moneda" label="Moneda">
              <select id="of-moneda" value={f.moneda} onChange={set('moneda')}>
                <option value="USD">Dólares (USD)</option><option value="CLP">Pesos (CLP)</option>
              </select>
            </Campo>
          </div>
          {pareceEnPesos(monto, f.moneda) && <p className="po-ojo">Está ofertando en dólares: {dinero(monto)}. <button type="button" className="po-enlace" onClick={() => setF((s) => ({ ...s, moneda: 'CLP' }))}>Cambiar a pesos</button></p>}
          {f.moneda === 'CLP' && <p className="po-nota">Para compararla con las demás, su oferta se convierte al dólar de hoy. Ese tipo de cambio queda fijo.</p>}
          <div className="po-dos">
            <Campo id="of-plazo_retiro" label="Plazo de retiro">
              <select id="of-plazo_retiro" value={f.plazo_retiro} onChange={set('plazo_retiro')}>{PLAZOS.map((x) => <option key={x}>{x}</option>)}</select>
            </Campo>
            <Campo id="of-forma_pago" label="Forma de pago">
              <select id="of-forma_pago" value={f.forma_pago} onChange={set('forma_pago')}>{PAGOS.map((x) => <option key={x}>{x}</option>)}</select>
            </Campo>
          </div>
          <Campo id="of-comentarios" label="Comentarios (opcional)" error={errores.comentarios}>
            <textarea id="of-comentarios" rows="3" value={f.comentarios} onChange={set('comentarios')} placeholder="Condiciones de retiro, equipos de izaje, etc." />
          </Campo>
        </fieldset>

        <fieldset className="po-bloque">
          <legend>Quién presenta la oferta</legend>
          <div className="po-tipo" role="radiogroup" aria-label="Tipo de solicitante">
            {[['empresa', 'Empresa'], ['persona', 'Persona natural']].map(([v, t]) => (
              <label key={v} className={f.solicitante_tipo === v ? 'on' : ''}>
                <input type="radio" name="tipo" value={v} checked={f.solicitante_tipo === v} onChange={set('solicitante_tipo')} />{t}
              </label>
            ))}
          </div>
          {f.solicitante_tipo === 'empresa' && (
            <div className="po-dos">
              {campo('empresa_razon_social', 'Razón social', { autoComplete: 'organization' })}
              {campo('empresa_rut', 'RUT de la empresa', { onBlur: alSalirRut('empresa_rut') })}
            </div>
          )}
          <div className="po-dos">
            {campo('solicitante_nombre', f.solicitante_tipo === 'empresa' ? 'Nombre de quien presenta la oferta' : 'Nombre completo', { autoComplete: 'name' })}
            {campo('solicitante_rut', f.solicitante_tipo === 'empresa' ? 'Su RUT' : 'RUT', { onBlur: alSalirRut('solicitante_rut') })}
          </div>
          <div className="po-dos">
            {campo('solicitante_telefono', 'Teléfono', { type: 'tel', autoComplete: 'tel', placeholder: '+56 9 8765 4321' })}
            {campo('solicitante_email', 'Correo', { type: 'email', autoComplete: 'email' }, 'Ahí recibirá la confirmación de esta oferta.')}
          </div>
        </fieldset>

        {aviso.nota && (
          <section className="po-condiciones"><h2>Condiciones</h2><p className="po-texto">{aviso.nota}</p></section>
        )}
        {/* En el teléfono el desglose va aquí, junto al botón, y no arriba. */}
        <div className="solo-movil">{desglose}</div>
        {error && <p className="po-alerta" role="alert">{error}</p>}
        <div className="po-enviar">
          <button className="po-btn principal" disabled={enviando}>{enviando ? 'Enviando…' : valido ? `Ofertar ${dinero(monto, f.moneda)}` : 'Enviar oferta'}</button>
          <p>Al enviarla acepta las condiciones de la oferta.</p>
        </div>
      </div>

      <aside className="po-resumen" aria-label="Resumen de la oferta">
        <div className="po-resumen-a">
          <Miniatura aviso={{ ...aviso, foto: aviso.fotos?.[0] }} />
          <div><b>{aviso.titulo}</b><MarcaParte aviso={aviso} /></div>
        </div>
        <p className={`po-resumen-c ${plazoTono(aviso.dias_restantes)}`}>Hasta el {fechaLarga(aviso.cierra_el)}<b>{plazoTxt(aviso.dias_restantes)}</b></p>
        {desglose}
      </aside>
    </form>
  );
}
