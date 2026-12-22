// Ofertas presentadas por el comprador, con su resultado.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { dinero, fechaLarga, leerDescripcion } from './catalogo.js';
import { usePortal, useTitulo } from './contexto.jsx';
import { Estado } from './piezas.jsx';

const ESTADO = { recibida: ['curso', 'En evaluación'], adjudicada: ['ok', 'Adjudicada a usted'], descartada: ['no', 'No adjudicada'] };

export default function MisOfertas() {
  const { esComprador, ofertas, cargarOfertas, avisos, setVentana } = usePortal();
  const [error, setError] = useState(null);
  useTitulo('Mis ofertas');
  const cargar = () => { setError(null); cargarOfertas().catch((e) => setError(e.message)); };
  useEffect(() => { if (esComprador) cargar(); }, [esComprador]); // eslint-disable-line react-hooks/exhaustive-deps

  let cuerpo;
  if (!esComprador) cuerpo = (
    <Estado titulo="Ingrese para ver sus ofertas"
      accion={<button type="button" className="po-btn principal" onClick={() => setVentana({ tipo: 'acceso' })}>Ingresar</button>}>
      Aquí verá cada oferta que haya presentado y su resultado.
    </Estado>);
  else if (error && !ofertas) cuerpo = (
    <Estado titulo="No pudimos cargar sus ofertas" accion={<button type="button" className="po-btn" onClick={cargar}>Reintentar</button>}>{error}</Estado>);
  else if (!ofertas) cuerpo = <div className="po-cargando" role="status" aria-label="Cargando ofertas"><div className="esqueleto" /><div className="esqueleto" /></div>;
  else if (!ofertas.length) cuerpo = (
    <Estado titulo="Todavía no presenta ofertas" accion={<Link className="po-btn principal" to="/portal">Ver avisos abiertos</Link>}>
      Cuando oferte por un aviso, aquí podrá seguir su resultado.
    </Estado>);
  else cuerpo = (
    <ul className="po-ofertas">
      {ofertas.map((o) => {
        const d = leerDescripcion(o.componente);
        const [tono, txt] = ESTADO[o.estado] ?? ['curso', o.estado];
        const abierto = (avisos ?? []).some((a) => a.id === o.publicacion_id);
        return (
          <li key={o.id}>
            <div className="po-of-n">
              {abierto ? <Link to={`/portal/aviso/${o.publicacion_id}`}>{d.titulo}</Link> : <b>{d.titulo}</b>}
              <small>{d.original !== d.titulo && `${d.original} · `}Código MEL {o.codigo ?? '—'}</small>
            </div>
            <div className="po-of-m">
              <b>{dinero(o.monto, o.moneda)}</b>
              {o.moneda === 'CLP' && o.monto_usd != null && <small>{dinero(o.monto_usd)} al cambio de ese día</small>}
            </div>
            <div className="po-of-c">
              {o.creado_el && <span>Presentada el {fechaLarga(o.creado_el, { dia: false })}</span>}
              <small>{[o.plazo_retiro && `Retiro en ${o.plazo_retiro}`, o.forma_pago].filter(Boolean).join(' · ')}</small>
            </div>
            <span className={`po-marca-estado ${tono}`}>{txt}</span>
          </li>
        );
      })}
    </ul>
  );
  return <div className="po-in po-pagina"><h1 className="po-h1">Mis ofertas</h1>{cuerpo}</div>;
}
