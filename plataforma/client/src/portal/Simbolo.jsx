// Símbolo del componente cuando el aviso no tiene fotos.
//
// La mayoría de los repuestos se publica sin fotografía. En vez de repetir una
// imagen genérica, cada familia lleva su símbolo de plano: válvula y bomba como
// en un diagrama de proceso, motor y contacto como en un unilineal, sellos y
// ejes con sus líneas de centro. Quien compra repuestos los lee de inmediato.
const EJE = { strokeWidth: 0.9, strokeDasharray: '7 2.5 1.5 2.5', opacity: 0.6 };

const TRAZOS = {
  todos: <path d="M10 10h18v18H10zM36 10h18v18H36zM10 36h18v18H10zM36 36h18v18H36z" />,
  valvula: <><path d="M12 25v24l40-24v24z" /><path d="M32 37V17M23 17h18" /><path d="M4 37h8M52 37h8" /></>,
  bomba: <><circle cx="32" cy="34" r="17" /><path d="M23 29.5 32 17l9 12.5z" fill="currentColor" /><path d="M32 17V6M32 51v8" /></>,
  electromotor: <><circle cx="32" cy="37" r="17" /><path d="M24.5 44V30.5l7.5 9 7.5-9V44" /><path d="M22 23V7M32 20V7M42 23V7" /></>,
  electrico: <><path d="M4 40h15M45 40h15" /><path d="M21 38.8 43 24" /><circle cx="20" cy="40" r="2.4" /><circle cx="44" cy="40" r="2.4" /><path d="M32 31V16M26 16h12" /></>,
  sensor: <><circle cx="32" cy="26" r="16" /><path d="M16 26h32M32 42v17" /><path d="M22 59h20" /></>,
  sello: <><circle cx="32" cy="32" r="21" /><circle cx="32" cy="32" r="12.5" /><path d="M32 4v56M4 32h56" style={EJE} /></>,
  eje: <><path d="M8 26h11v12H8zM19 20h26v24H19zM45 26h11v12H45z" /><path d="M3 32h58" style={EJE} /></>,
  pasador: <><path d="M15 25h38v14H15zM9 20h6v24H9z" /><circle cx="45" cy="32" r="2.6" /><path d="M4 32h56" style={EJE} /></>,
  perno: <><path d="M32 11 50.2 21.5v21L32 53 13.8 42.5v-21z" /><circle cx="32" cy="32" r="10.5" /><path d="M32 5v54M7 32h50" style={EJE} /></>,
  freno: <><circle cx="32" cy="32" r="21" /><circle cx="32" cy="32" r="7" /><path d="M46 14.5a22 22 0 0 1 0 35" strokeWidth="5" /><path d="M32 18v4M32 42v4M18 32h4" /></>,
  piston: <><path d="M17 8v34M47 8v34" /><path d="M20 17h24v15H20zM20 21.5h24" /><path d="M32 32v17" /><circle cx="32" cy="53" r="4" /></>,
  cable: <><path d="M6 44c13 0 13-24 26-24s13 24 26 24" /><path d="M6 32c13 0 13-12 26-12M32 44c13 0 13-12 26-12" opacity=".55" /><path d="M6 20c13 0 13 24 26 24s13-24 26-24" /></>,
  soporte: <><path d="M13 9h12v30h30v12H13z" /><circle cx="19" cy="18" r="2.6" /><circle cx="46" cy="45" r="2.6" /><path d="M25 27l12 12" /></>,
  desgaste: <><path d="M9 20h46v24H9z" /><path d="M9 36l16-16M9 44l24-24M17 44l24-24M27 44l24-24M37 44l18-18M47 44l8-8" strokeWidth="1" opacity=".7" /></>,
  caneria: <><path d="M5 25h17v14H5M59 25H42v14h17" /><path d="M22 16h7v32h-7zM35 16h7v32h-7z" /><path d="M2 32h60" style={EJE} /></>,
  termico: <><path d="M9 17h46v30H9z" /><path d="M3 32h12l4-8 7 16 7-16 7 16 6-8h15" /></>,
  estanque: <><path d="M14 18c0-4 8-7 18-7s18 3 18 7v28c0 4-8 7-18 7s-18-3-18-7z" /><path d="M14 18c0 4 8 7 18 7s18-3 18-7" /><path d="M14 35c0 4 8 7 18 7s18-3 18-7" strokeDasharray="3 3" opacity=".7" /></>,
  filtro: <><path d="M32 10 54 32 32 54 10 32z" /><path d="M32 10v44" strokeDasharray="4 3.2" /><path d="M2 32h8M54 32h8" /></>,
  kit: <><path d="M32 9 52 20v24L32 55 12 44V20z" /><path d="M12 20l20 11 20-11M32 31v24" /></>,
  equipo: <><circle cx="18" cy="45" r="9" /><circle cx="44" cy="45" r="9" /><path d="M9 43V29h15V14h13v15h8l7-6 8 14M27 45h8" /><path d="M24 29h13" /></>,
};

export default function Simbolo({ tipo, size = 44 }) {
  return (
    <svg className="po-simbolo" width={size} height={size} viewBox="0 0 64 64" fill="none" stroke="currentColor"
      strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {TRAZOS[tipo] ?? TRAZOS.kit}
    </svg>
  );
}
