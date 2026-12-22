// Estado compartido del portal público: catálogo, cuenta del comprador y las
// ventanas de ingreso y registro, que se abren desde cualquier página.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { prepararAviso } from './catalogo.js';

const Ctx = createContext(null);
const GUARDADOS = 'gea_portal_guardados';
const leerGuardados = () => {
  try { return new Set(JSON.parse(localStorage.getItem(GUARDADOS)) ?? []); } catch { return new Set(); }
};
export const usePortal = () => useContext(Ctx);

export function PortalProvider({ children }) {
  const { user, login, logout } = useAuth();
  const esComprador = user?.role === 'comprador';
  // null = cargando. El error se guarda aparte: sin eso, una caída del servidor
  // se veía igual que un catálogo vacío.
  const [avisos, setAvisos] = useState(null);
  const [errorAvisos, setErrorAvisos] = useState(null);
  const [cuenta, setCuenta] = useState(null);
  const [errorCuenta, setErrorCuenta] = useState(null);
  const [ofertas, setOfertas] = useState(null);
  // Ventana abierta: null | { tipo: 'acceso' | 'registro' | 'recuperar', destino?, correo? }.
  // `destino` es la página de la oferta que pidió el ingreso: se retoma al entrar.
  const [ventana, setVentana] = useState(null);
  const scrollCatalogo = useRef(0);
  const [guardados, setGuardados] = useState(leerGuardados);
  const alternarGuardado = useCallback((id) => setGuardados((prev) => {
    const s = new Set(prev);
    if (!s.delete(id)) s.add(id);
    localStorage.setItem(GUARDADOS, JSON.stringify([...s]));
    return s;
  }), []);

  const cargarAvisos = useCallback(() => {
    setErrorAvisos(null);
    return api('/portal/publicaciones')
      .then((xs) => setAvisos(xs.map(prepararAviso)))
      .catch((e) => setErrorAvisos(e.message));
  }, []);
  const cargarOfertas = useCallback(() => api('/portal/mis-ofertas').then(setOfertas), []);
  const cargarCuenta = useCallback(() => {
    setErrorCuenta(null);
    return api('/portal/mi-cuenta').then(setCuenta).catch((e) => setErrorCuenta(e.message));
  }, []);

  useEffect(() => { cargarAvisos(); }, [cargarAvisos]);
  useEffect(() => {
    if (!esComprador) { setCuenta(null); setErrorCuenta(null); setOfertas(null); return; }
    cargarCuenta();
    cargarOfertas().catch(() => {});
  }, [esComprador, cargarCuenta, cargarOfertas]);

  const valor = useMemo(() => ({
    user, esComprador, login, logout,
    avisos, errorAvisos, cargarAvisos,
    cuenta, errorCuenta, cargarCuenta, puedeOfertar: esComprador && cuenta?.dd_estado === 'aprobada',
    ofertas, cargarOfertas,
    ventana, setVentana, scrollCatalogo, guardados, alternarGuardado,
  }), [user, esComprador, avisos, errorAvisos, cuenta, errorCuenta, ofertas, ventana, guardados]); // eslint-disable-line react-hooks/exhaustive-deps
  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>;
}

// Título de la pestaña: es lo que se lee al compartir o guardar un aviso.
export function useTitulo(titulo) {
  useEffect(() => {
    const antes = document.title;
    document.title = titulo ? `${titulo} · Venta de activos Escondida` : 'Venta de activos · Minera Escondida';
    return () => { document.title = antes; };
  }, [titulo]);
}
