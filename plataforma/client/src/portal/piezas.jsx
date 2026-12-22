// Piezas propias del portal público.
import { useEffect, useRef, useState } from 'react';
import { dinero } from './catalogo.js';
import { usePortal } from './contexto.jsx';
import Simbolo from './Simbolo.jsx';

const ICONOS = {
  lupa: <><circle cx="11" cy="11" r="7" /><path d="m20 20-3.6-3.6" /></>,
  lista: <path d="M4 6h16M4 12h16M4 18h16" />,
  tarjetas: <path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z" />,
  cerrar: <path d="M6 6l12 12M18 6 6 18" />,
  volver: <path d="M19 12H5M11 6l-6 6 6 6" />,
  avanzar: <path d="M5 12h14M13 6l6 6-6 6" />,
  compartir: <path d="M12 15V4M8 7.5 12 3.5l4 4M5 12v7h14v-7" />,
  bajar: <path d="M12 4v11M8 11.5l4 4 4-4M5 19h14" />,
  check: <path d="M5 12.5 10 17.5 19 7.5" />,
  guardar: <path d="M7 4h10v16l-5-4-5 4z" />,
  copiar: <path d="M9 9h10v11H9zM15 9V4H5v11h4" />,
  ampliar: <path d="M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7" />,
  abajo: <path d="m6 9 6 6 6-6" />,
  derecha: <path d="m9 6 6 6-6 6" />,
  sube: <path d="M12 19V5M6 11l6-6 6 6" />,
  baja: <path d="M12 5v14M6 13l6 6 6-6" />,
  orden: <path d="m8 10 4-4 4 4M8 14l4 4 4-4" />,
};
export const Icono = ({ nombre, size = 18 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICONOS[nombre]}</svg>
);

// Baja al catálogo, sin animación si el sistema pide menos movimiento.
export const irAlCatalogo = () => document.getElementById('catalogo')?.scrollIntoView({
  behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
});

// «MEL» es el código interno del sitio; para quien compra es Minera Escondida.
export const sitioTxt = (s) => (s === 'MEL' ? 'Minera Escondida' : s);

export function Miniatura({ aviso, size = 54 }) {
  return (
    <span className={`po-mini${aviso.foto ? ' foto' : ''}`}>
      {aviso.foto ? <img src={aviso.foto} alt="" loading="lazy" /> : <Simbolo tipo={aviso.simbolo} size={size} />}
    </span>
  );
}

// «Caterpillar · 6T5532». El N° de parte va en monoespaciada: mezcla letras y
// ceros, y hay que poder leerlo sin dudar.
export function MarcaParte({ aviso }) {
  if (!aviso.marca && !aviso.parte) return null;
  return (
    <span className="po-marca">
      {aviso.marca}{aviso.marca && aviso.parte ? ' ' : ''}
      {aviso.parte && <code>{aviso.parte}</code>}
    </span>
  );
}

// Marcador del aviso. Se recuerda en este navegador: no exige tener cuenta.
export function Guardar({ aviso, conTexto = false }) {
  const { guardados, alternarGuardado } = usePortal();
  const on = guardados.has(aviso.id);
  return (
    <button type="button" className={`po-guardar${conTexto ? ' po-btn chico' : ''}`} aria-pressed={on} onClick={() => alternarGuardado(aviso.id)}
      aria-label={conTexto ? undefined : `Guardar ${aviso.titulo}`} title={conTexto ? undefined : on ? 'Quitar de guardados' : 'Guardar'}>
      <Icono nombre="guardar" size={conTexto ? 17 : 19} />{conTexto && (on ? 'Guardado' : 'Guardar')}
    </button>
  );
}

export function Copiar({ texto, que }) {
  const [listo, setListo] = useState(false);
  if (!navigator.clipboard) return null;
  return (
    <button type="button" className="po-copiar" title={`Copiar ${que}`} aria-label={`Copiar ${que}`}
      onClick={() => navigator.clipboard.writeText(texto).then(() => { setListo(true); setTimeout(() => setListo(false), 2000); }, () => {})}>
      <Icono nombre={listo ? 'check' : 'copiar'} size={15} /><span aria-live="polite">{listo ? 'Copiado' : ''}</span>
    </button>
  );
}

// Lo que terminaría pagando si se adjudica. Los porcentajes vienen del contrato
// a través del servidor; si no llegan, no se muestra ninguna cifra supuesta.
export function Desglose({ aviso, monto, moneda, titulo = 'Si se adjudica, pagaría' }) {
  if (aviso.comision_pct == null || aviso.iva_pct == null) return null;
  const comision = monto == null ? null : Math.round(monto * aviso.comision_pct / 100);
  const iva = monto == null ? null : Math.round((monto + comision) * aviso.iva_pct / 100);
  const pct = (n) => `${Number(n).toLocaleString('es-CL')} %`;
  return (
    <div className="po-desglose">
      {titulo && <h2>{titulo}</h2>}
      <dl>
        <div><dt>Su oferta</dt><dd>{dinero(monto, moneda)}</dd></div>
        {aviso.comision_pct > 0 && <div><dt>Comisión ({pct(aviso.comision_pct)})</dt><dd>{dinero(comision, moneda)}</dd></div>}
        <div><dt>IVA ({pct(aviso.iva_pct)})</dt><dd>{dinero(iva, moneda)}</dd></div>
        <div className="total"><dt>Total estimado</dt><dd>{dinero(monto == null ? null : monto + comision + iva, moneda)}</dd></div>
      </dl>
      {titulo && <small>La comisión es por intermediación y se paga antes de retirar los componentes.</small>}
    </div>
  );
}

// Ventana sobre la página. <dialog> nativo: encierra el foco, cierra con Escape
// y devuelve el foco al botón que la abrió. Un clic fuera solo cierra donde se
// pide: en un formulario se perdería lo escrito.
export function Dialogo({ titulo, onClose, children, className = '', cierraFuera = false }) {
  const ref = useRef(null);
  useEffect(() => {
    const d = ref.current;
    if (!d.open) d.showModal();
    d.querySelector('input')?.focus();
    return () => d.close();
  }, []);
  return (
    <dialog ref={ref} className={`po-dialogo ${className}`} aria-label={titulo}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onMouseDown={(e) => { if (cierraFuera && e.target === ref.current) onClose(); }}>
      <div className="po-dialogo-in">
        <button type="button" className="po-dialogo-x" onClick={onClose} aria-label="Cerrar"><Icono nombre="cerrar" /></button>
        {children}
      </div>
    </dialog>
  );
}

// Campo de formulario con su error al pie. El control recibe id y aria.
export function Campo({ id, label, ayuda, error, children }) {
  return (
    <div className={`po-campo${error ? ' con-error' : ''}`}>
      <label htmlFor={id}>{label}</label>
      {children}
      {error ? <small className="po-error" id={`${id}-e`} role="alert">{error}</small> : ayuda && <small>{ayuda}</small>}
    </div>
  );
}

export function Estado({ titulo, children, accion }) {
  return <div className="po-estado"><h2>{titulo}</h2><p>{children}</p>{accion}</div>;
}

// 766320597 → 76.632.059-7. El servidor guarda el RUT sin puntos pero con
// guion: escribirlo sin guion lo dejaba como si fuera otro RUT.
export function formatoRut(v) {
  const limpio = String(v || '').replace(/[^0-9kK]/g, '').toUpperCase();
  if (limpio.length < 2) return String(v || '').trim();
  return `${limpio.slice(0, -1).replace(/\B(?=(\d{3})+(?!\d))/g, '.')}-${limpio.slice(-1)}`;
}
export const rutCorto = (v) => String(v || '').replace(/[.\s]/g, '').length < 8;
export const correoMalo = (v) => !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(v || '').trim());
