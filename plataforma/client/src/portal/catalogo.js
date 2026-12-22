// Lectura de las descripciones del catálogo de MEL para el portal público.
//
// Los componentes vienen de SAP con el texto corto del material: en inglés,
// abreviado, separado por comas y cortado a 40 caracteres («VALVE ASSY,BRK,
// KOMATSU 65585540»). Un comprador externo no tiene por qué descifrarlo, así
// que aquí se separa en título en español, marca, N° de parte y familia.
//
// Reglas de la casa:
//   · Solo se traduce lo que está en estas tablas. Lo que no se reconoce se deja
//     como viene: una traducción inventada es peor que el texto original.
//   · El texto original siempre se muestra junto al título; es la referencia
//     para confirmar compatibilidad.

export const FAMILIAS = {
  equipos: 'Equipos completos',
  hidraulica: 'Válvulas y bombas',
  motor: 'Motor y refrigeración',
  transmision: 'Transmisión, frenos y rodado',
  electrico: 'Eléctrico e instrumentación',
  sellos: 'Sellos y empaquetaduras',
  fijaciones: 'Pasadores y fijaciones',
  canerias: 'Cañerías y mangueras',
  desgaste: 'Revestimientos y desgaste',
  estructura: 'Estructura y cabina',
  insumos: 'Cables, izaje e insumos',
  otros: 'Otros componentes',
};

// Símbolo que representa a cada familia en el índice por tipo.
export const FAMILIA_SIMBOLO = {
  equipos: 'equipo', hidraulica: 'valvula', motor: 'piston', transmision: 'freno', electrico: 'electromotor', sellos: 'sello',
  fijaciones: 'pasador', canerias: 'caneria', desgaste: 'desgaste', estructura: 'soporte', insumos: 'cable', otros: 'kit',
};

// Sustantivo SAP → [español, género, familia, símbolo]. El género concuerda los
// adjetivos («deflector trasero», «cubierta trasera»).
const NOMBRES = {
  ACCELEROMETER: ['acelerómetro', 'm', 'electrico', 'sensor'],
  'ACCESSORY KIT': ['kit de accesorios', 'm', 'otros', 'kit'],
  ACCUMULATOR: ['acumulador', 'm', 'hidraulica', 'estanque'],
  ACTUATOR: ['actuador', 'm', 'hidraulica', 'valvula'],
  ADAPTER: ['adaptador', 'm', 'canerias', 'caneria'],
  ADHESIVE: ['adhesivo', 'm', 'insumos', 'estanque'],
  'AIR CONDITIONING': ['aire acondicionado', 'm', 'motor', 'termico'],
  ARMREST: ['apoyabrazos', 'm', 'estructura', 'soporte'],
  BEARING: ['rodamiento', 'm', 'transmision', 'sello'],
  BLOCK: ['bloque', 'm', 'estructura', 'soporte'],
  BOLT: ['perno', 'm', 'fijaciones', 'perno'],
  BOOM: ['pluma', 'f', 'estructura', 'soporte'],
  BOX: ['caja', 'f', 'electrico', 'kit'],
  BRACKET: ['soporte', 'm', 'estructura', 'soporte'],
  BRAKE: ['freno', 'm', 'transmision', 'freno'],
  BREATHER: ['respiradero', 'm', 'motor', 'filtro'],
  BUSHING: ['buje', 'm', 'transmision', 'sello'],
  CABLE: ['cable', 'm', 'insumos', 'cable'],
  CASING: ['carcasa', 'f', 'hidraulica', 'bomba'],
  CHAIN: ['cadena', 'f', 'insumos', 'cable'],
  CHARGER: ['cargador', 'm', 'electrico', 'electrico'],
  'CIRCUIT BREAKER': ['interruptor automático', 'm', 'electrico', 'electrico'],
  CLAMP: ['abrazadera', 'f', 'fijaciones', 'soporte'],
  COLLAR: ['collar', 'm', 'transmision', 'sello'],
  CONCAVE: ['cóncava', 'f', 'desgaste', 'desgaste'],
  CONDITIONER: ['acondicionador', 'm', 'electrico', 'sensor'],
  CONNECTOR: ['conector', 'm', 'electrico', 'electrico'],
  CONTROLLER: ['controlador', 'm', 'electrico', 'electrico'],
  COOLER: ['enfriador', 'm', 'motor', 'termico'],
  COUPLING: ['acoplamiento', 'm', 'transmision', 'eje'],
  COVER: ['cubierta', 'f', 'estructura', 'soporte'],
  CYLINDER: ['cilindro', 'm', 'hidraulica', 'piston'],
  'CYLINDER HEAD': ['culata', 'f', 'motor', 'piston'],
  DEFLECTOR: ['deflector', 'm', 'estructura', 'soporte'],
  DIAPHRAGM: ['diafragma', 'm', 'sellos', 'sello'],
  'DIAPHRAGM SEAL': ['sello de diafragma', 'm', 'sellos', 'sello'],
  DISK: ['disco', 'm', 'transmision', 'freno'],
  DRIVE: ['accionamiento', 'm', 'transmision', 'eje'],
  DRUM: ['tambor', 'm', 'insumos', 'estanque'],
  ELBOW: ['codo', 'm', 'canerias', 'caneria'],
  ELECTRODE: ['electrodo', 'm', 'insumos', 'cable'],
  FAN: ['ventilador', 'm', 'motor', 'bomba'],
  FILTER: ['filtro', 'm', 'motor', 'filtro'],
  'FILTER ELEMENT': ['elemento filtrante', 'm', 'motor', 'filtro'],
  FITTING: ['conexión', 'f', 'canerias', 'caneria'],
  FLANGE: ['brida', 'f', 'canerias', 'caneria'],
  FLUX: ['fundente', 'm', 'insumos', 'estanque'],
  FRAME: ['bastidor', 'm', 'estructura', 'soporte'],
  GASKET: ['empaquetadura', 'f', 'sellos', 'sello'],
  GLUE: ['pegamento', 'm', 'insumos', 'estanque'],
  GREASE: ['grasa', 'f', 'insumos', 'estanque'],
  GUARD: ['protección', 'f', 'estructura', 'soporte'],
  GUIDE: ['guía', 'f', 'estructura', 'soporte'],
  HEAD: ['cabezal', 'm', 'motor', 'piston'],
  'HEAT EXCHANGER': ['intercambiador de calor', 'm', 'motor', 'termico'],
  HEATER: ['calefactor', 'm', 'motor', 'termico'],
  HOIST: ['tecle', 'm', 'insumos', 'cable'],
  HOLDER: ['portador', 'm', 'estructura', 'soporte'],
  HOSE: ['manguera', 'f', 'canerias', 'caneria'],
  HOUSING: ['carcasa', 'f', 'estructura', 'soporte'],
  IMPELLER: ['impulsor', 'm', 'hidraulica', 'bomba'],
  KEY: ['llave', 'f', 'electrico', 'electrico'],
  KIT: ['kit', 'm', 'otros', 'kit'],
  LAMP: ['lámpara', 'f', 'electrico', 'electrico'],
  LINER: ['revestimiento', 'm', 'desgaste', 'desgaste'],
  LINK: ['eslabón', 'm', 'transmision', 'cable'],
  'LOAD CELL': ['celda de carga', 'f', 'electrico', 'sensor'],
  MANIFOLD: ['múltiple', 'm', 'motor', 'caneria'],
  MESH: ['malla', 'f', 'desgaste', 'desgaste'],
  METER: ['medidor', 'm', 'electrico', 'sensor'],
  MODULE: ['módulo', 'm', 'electrico', 'electrico'],
  MOTOR: ['motor', 'm', 'electrico', 'electromotor'],
  MOUNTING: ['montaje', 'm', 'estructura', 'soporte'],
  NOZZLE: ['boquilla', 'f', 'canerias', 'caneria'],
  NUT: ['tuerca', 'f', 'fijaciones', 'perno'],
  'O-RING': ['anillo O-ring', 'm', 'sellos', 'sello'],
  PACKING: ['empaquetadura', 'f', 'sellos', 'sello'],
  PANEL: ['panel', 'm', 'electrico', 'electrico'],
  PIN: ['pasador', 'm', 'fijaciones', 'pasador'],
  PLATE: ['placa', 'f', 'desgaste', 'desgaste'],
  PLC: ['PLC', 'm', 'electrico', 'electrico'],
  PLUG: ['tapón', 'm', 'canerias', 'perno'],
  PROBE: ['sonda', 'f', 'electrico', 'sensor'],
  PULLEY: ['polea', 'f', 'transmision', 'freno'],
  PUMP: ['bomba', 'f', 'hidraulica', 'bomba'],
  REACTOR: ['reactor', 'm', 'electrico', 'electrico'],
  REDUCER: ['reductor', 'm', 'canerias', 'caneria'],
  'REPAIR KIT': ['kit de reparación', 'm', 'otros', 'kit'],
  RESERVOIR: ['depósito', 'm', 'motor', 'estanque'],
  RING: ['anillo', 'm', 'sellos', 'sello'],
  ROD: ['barra', 'f', 'transmision', 'pasador'],
  ROPE: ['cuerda', 'f', 'insumos', 'cable'],
  ROTOR: ['rotor', 'm', 'hidraulica', 'eje'],
  SCRAPER: ['raspador', 'm', 'desgaste', 'desgaste'],
  SCREEN: ['pantalla', 'f', 'electrico', 'electrico'],
  SCREW: ['tornillo', 'm', 'fijaciones', 'perno'],
  SEAL: ['sello', 'm', 'sellos', 'sello'],
  SENSOR: ['sensor', 'm', 'electrico', 'sensor'],
  SHACKLE: ['grillete', 'm', 'insumos', 'cable'],
  SHAFT: ['eje', 'm', 'transmision', 'eje'],
  'SHOCK ABSORBER': ['amortiguador', 'm', 'transmision', 'piston'],
  SLING: ['eslinga', 'f', 'insumos', 'cable'],
  SPACER: ['espaciador', 'm', 'fijaciones', 'sello'],
  'SPOOL PIECE': ['carrete de cañería', 'm', 'canerias', 'caneria'],
  SUSPENSION: ['suspensión', 'f', 'transmision', 'piston'],
  SWITCH: ['interruptor', 'm', 'electrico', 'electrico'],
  SWIVEL: ['unión giratoria', 'f', 'canerias', 'caneria'],
  TANK: ['estanque', 'm', 'motor', 'estanque'],
  TEE: ['tee', 'f', 'canerias', 'caneria'],
  TONGS: ['tenaza', 'f', 'insumos', 'cable'],
  'TRACK CHAIN': ['cadena de oruga', 'f', 'transmision', 'cable'],
  TROMMEL: ['trómel', 'm', 'desgaste', 'desgaste'],
  TUBE: ['tubo', 'm', 'canerias', 'caneria'],
  UNION: ['unión', 'f', 'canerias', 'caneria'],
  VALVE: ['válvula', 'f', 'hidraulica', 'valvula'],
  WASHER: ['golilla', 'f', 'fijaciones', 'perno'],
  WIRE: ['cable', 'm', 'insumos', 'cable'],
};

// Sufijo del sustantivo → cómo se antepone en español. El adjetivo sigue
// concordando con la pieza («unidad de bomba centrífuga»).
const SUFIJOS = [
  [/ (ASSEMBLY|ASSY|ASM)$/, 'conjunto de'],
  [/ (GROUP|GRP)$/, 'grupo de'],
  [/ KIT$/, 'kit de'],
  [/ SET$/, 'juego de'],
  [/ UNIT$/, 'unidad de'],
];

// Calificativos. Par [masculino, femenino] o texto invariable = adjetivo, va
// pegado al sustantivo; los que parten con «de/para» van al final.
const CALIFICA = {
  CENT: ['centrífugo', 'centrífuga'], ELEC: ['eléctrico', 'eléctrica'], HYD: ['hidráulico', 'hidráulica'],
  REAR: ['trasero', 'trasera'], FRONT: ['delantero', 'delantera'],
  RH: ['derecho', 'derecha'], LH: ['izquierdo', 'izquierda'],
  MIDDLE: ['intermedio', 'intermedia'], FLAT: ['plano', 'plana'], BLIND: ['ciego', 'ciega'],
  SPHERICAL: ['esférico', 'esférica'], WIRELESS: ['inalámbrico', 'inalámbrica'],
  DOSING: ['dosificador', 'dosificadora'], SECONDARY: ['secundario', 'secundaria'],
  ENCASED: ['encapsulado', 'encapsulada'], COMPLETE: ['completo', 'completa'],
  MTL: ['metálico', 'metálica'], NONMTL: ['no metálico', 'no metálica'],
  REG: ['regulador', 'reguladora'], HEX: 'hexagonal', SPECIAL: 'especial', MAIN: 'principal',
  FLEX: 'flexible', FLTNG: 'flotante', LWR: 'inferior', UPR: 'superior', OUTR: 'exterior', INR: 'interior',
  SPIRAL: 'espiral', DRV: 'motriz', VERT: 'vertical', TRIAXIAL: 'triaxial', DIGITAL: 'digital',
  ELECTROLUMINESCENT: 'electroluminiscente', DOWEL: 'guía', RTD: 'RTD',
  CTRL: 'de control', 'FLOW CTRL': 'de control de flujo', 'ROT CTRL': 'de control rotatorio',
  BRK: 'de freno', 'ENG OIL': 'de aceite de motor', OIL: 'de aceite', GREASE: 'de grasa', FUEL: 'de combustible',
  TANK: 'de estanque', SHAFT: 'de eje', THR: 'de empuje', THRUS: 'de empuje', 'FIBRE OPTIC': 'de fibra óptica',
  FIBROUS: 'de fibra', INTERLOCK: 'de enclavamiento', LIMIT: 'de límite', RELIEVE: 'de alivio',
  LIFTING: 'de izaje', SPEED: 'de velocidad', PRESSURE: 'de presión', PROX: 'de proximidad', SIG: 'de señal',
  WEAR: 'de desgaste', FEED: 'de alimentación', RBR: 'de goma', GUI: 'de interfaz', BATTERY: 'de batería',
  WELDING: 'para soldadura', MTG: 'de montaje', 'RPC CABINET': 'de gabinete RPC', GLOBE: 'de globo', GATE: 'de compuerta',
  PIPE: 'de cañería', TUBE: 'de tubo', CHAIN: 'de cadena', SUPPORT: 'de soporte', ELECTRODE: 'de electrodo',
  TILT: 'de inclinación', BLADDER: 'de vejiga', RUPTURE: 'de ruptura', FLUID: 'de fluido', RED: 'de reducción',
  'CLAMPING SYSTEM': 'de sistema de fijación',
};
// La misma palabra cambia según a qué acompaña.
const CALIFICA_SEGUN = {
  'VALVE|BALL': 'de bola', 'BEARING|BALL': 'de bolas', 'TUBE|TEST': 'de ensayo', 'PROBE|TEST': 'de prueba', 'ROPE|WIRE': 'de acero',
};

// Nombre abreviado en SAP → marca. Solo las que se reconocen con certeza.
const MARCAS = {
  CAT: 'Caterpillar', CATERPILLAR: 'Caterpillar', KOMATSU: 'Komatsu', 'P&H': 'P&H', EPIROC: 'Epiroc',
  BUCYRUS: 'Bucyrus', HEPARTS: 'H-E Parts', JOYGLOBI: 'Joy Global', FINNING: 'Finning', PESAMAT: 'Pesamatic',
  VIBRSYST: 'VibroSystM', ATLASCOP: 'Atlas Copco', FLSMIDTH: 'FLSmidth', SIEMENS: 'Siemens', METSO: 'Metso',
  KSB: 'KSB', SKF: 'SKF', PHOECONT: 'Phoenix Contact', ENDRHAUS: 'Endress+Hauser', FLOWSERVE: 'Flowserve',
  NUOVOPIGNO: 'Nuovo Pignone', NUOVOPIGNONE: 'Nuovo Pignone', WEIRMINE: 'Weir Minerals', WARMAN: 'Warman',
  VULCO: 'Vulco', KONECRAN: 'Konecranes', LAROX: 'Larox', ELECMETA: 'Elecmetal', PRODINSA: 'Prodinsa',
  PARKER: 'Parker', AUMA: 'Auma', MSA: 'MSA', ERIEZ: 'Eriez', ERIEZMAG: 'Eriez', ERIEZMAGNT: 'Eriez',
};

// Equipos ingresados a mano, en español y sin el formato de SAP.
const EQUIPO = /\b(cargador(es)? frontal|cami[oó]n|camioneta|gr[uú]a|excavadora|retroexcavadora|motoniveladora|bulldozer|tractor|perforadora|minicargador|generador|compresor)\b/i;

const mayuscula = (s) => s.charAt(0).toUpperCase() + s.slice(1);
// Medidas, materiales y normas: no ayudan a nombrar la pieza.
const esMedida = (t) => /^[\d.\-/ ]+(\s?X\s|IN\b|MM\b|CM\b|M\b|HP\b|V\b|V\/|L\b|G\b|T\b|U\b|TON\b|TPI\b|RPM\b|KG\b)/.test(t)
  || /^(SCH STD|CS|STL|SS|BRS|BRZ|HDPE|PVC|COMP)\b/.test(t);
// «ANSI 300» o «GDE 3» tienen forma de marca y número, pero son normas.
const NORMA = /^(ANSI|SCH|GDE|NLGI|DIN|ISO|UNC|UNF|TYP)$/;

function sustantivo(crudo, resto) {
  let base = crudo;
  let antes = null;
  if (!NOMBRES[base]) {
    const s = SUFIJOS.find(([re]) => re.test(base));
    if (s) { antes = s[1]; base = base.replace(s[0], ''); }
  }
  // «HEAD ASSY,CYL» es la culata, igual que «CYLINDER HEAD».
  if (base === 'HEAD' && resto.includes('CYL')) { base = 'CYLINDER HEAD'; resto = resto.filter((t) => t !== 'CYL'); }
  // «SWIVEL,GRP»: el sufijo quedó separado por una coma.
  resto = resto.filter((t) => t !== 'GRP' && t !== 'GROUP' && t !== 'ASSY');
  return NOMBRES[base] ? { base, antes, def: NOMBRES[base], resto } : null;
}

// Descripción de SAP → { titulo, marca, parte, familia, simbolo, original }.
export function leerDescripcion(nombre, especificaciones) {
  const original = String(nombre ?? '').replace(/\s+/g, ' ').trim();
  const partes = original.split(',').map((t) => t.trim()).filter(Boolean);

  // Marca y N° de parte: el último tramo, «CAT 6T5532».
  let marca = null;
  let parte = null;
  const cola = /^([A-Z&]+)\s+([A-Z0-9][A-Z0-9\-/.]*)$/.exec(partes[partes.length - 1] ?? '');
  // Una marca que no está en la tabla se muestra como la escribe SAP, y solo si
  // lo que la sigue tiene aspecto de número de parte.
  const conocida = cola && MARCAS[cola[1]];
  if (cola && partes.length > 1 && (conocida || (!NORMA.test(cola[1]) && /\d/.test(cola[2]) && cola[2].length >= 4))) {
    marca = conocida ?? cola[1];
    parte = cola[2];
    partes.pop();
  }
  if (!marca) {
    const texto = `${original} ${especificaciones ?? ''}`.toUpperCase();
    const hallada = Object.keys(MARCAS).find((m) => m.length > 3 && new RegExp(`(^|[^A-Z])${m}([^A-Z]|$)`).test(texto));
    if (hallada) marca = MARCAS[hallada];
    else if (/(^|[^A-Z])P&H([^A-Z]|$)/.test(texto)) marca = 'P&H';
  }

  const s = partes.length ? sustantivo(partes[0].toUpperCase(), partes.slice(1).map((t) => t.toUpperCase())) : null;
  // Texto escrito a mano, o un sustantivo que no está en la tabla: se respeta.
  if (!s) {
    const equipo = EQUIPO.test(original);
    const aMano = /[a-z]{3}/.test(original);
    const titulo = aMano
      ? (marca ? original.replace(new RegExp(`\\b${marca}\\b`, 'i'), marca) : original)
      : partes.join(', ');
    return { titulo, marca, parte, familia: equipo ? 'equipos' : 'otros', simbolo: equipo ? 'equipo' : 'kit', original, traducido: false };
  }

  const [es, genero, familia, simbolo] = s.def;
  const adjetivos = [];
  const complementos = [];
  let sinTraducir = null;
  for (const t of s.resto) {
    const c = CALIFICA_SEGUN[`${s.base}|${t}`] ?? CALIFICA[t];
    if (!c) { if (!sinTraducir && t.length >= 4 && !esMedida(t) && !NORMA.test(t.split(' ')[0])) sinTraducir = t; continue; }
    const texto = Array.isArray(c) ? c[genero === 'f' ? 1 : 0] : c;
    (/^(de|para) /.test(texto) ? complementos : adjetivos).push(texto);
  }
  const cabeza = s.antes ? `${s.antes} ${es}` : es;
  const calif = [...adjetivos, ...complementos].slice(0, 3);
  // Sin ningún calificativo conocido, el primero desconocido va tal cual: «Caja»
  // a secas dice menos que «Caja 4 LC».
  const cola2 = calif.length ? calif.join(' ') : (sinTraducir && !marca ? sinTraducir : '');
  return {
    titulo: mayuscula(`${cabeza} ${cola2}`.trim()),
    marca, parte, familia, simbolo, original, traducido: true,
  };
}

// Aviso de la API con su descripción ya leída y el texto por el que se busca.
export function prepararAviso(p) {
  const d = leerDescripcion(p.componente, p.especificaciones);
  // Las especificaciones suelen repetir el nombre; repetirlas no aporta.
  const esp = (p.especificaciones ?? '').trim();
  const especificaciones = esp && esp.toLowerCase() !== d.original.toLowerCase() ? esp : null;
  return {
    ...p, ...d, especificaciones,
    // El texto de SAP, solo si dice algo distinto del título.
    catalogo: d.original.toLowerCase() !== d.titulo.toLowerCase() ? d.original : null,
    cierra_el: p.cierra_el ?? cierreDesde(p.dias_restantes),
    indice: palabras([d.titulo, d.original, d.marca, d.parte, p.codigo, esp, p.sitio].filter(Boolean).join(' ')),
    indiceTipo: palabras(FAMILIAS[d.familia]),
  };
}

// La planilla de MEL trae en «especificaciones» el nombre del fabricante o del
// proveedor («KOMATSU CORP», «FERRETERIA PRAT S. A.»): se rotula como lo que es.
export const esProveedor = (t) => !/\d/.test(t)
  && (/(^|[\s.,])(CO|CORP|INC|LTD|LTDA|SPA|GROUP|S\.? ?A|SYSTEMS|INTERNATIONAL|EQUIPMENT)\.?$/i.test(t.trim()) || !!MARCAS[t.trim().toUpperCase()]);

export const normal = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/* ---- búsqueda ---- */
// Los signos dentro de una palabra se quitan: «655-85540» y «65585540» son el
// mismo N° de parte, y «O-RING» se encuentra también como «oring».
const palabras = (s) => normal(s).split(/[\s,;/()]+/).map((t) => t.replace(/[^a-z0-9&]/g, '')).filter(Boolean);
const VACIAS = new Set(['de', 'del', 'la', 'el', 'los', 'las', 'para', 'con', 'en', 'y', 'o', 'un', 'una', 'n', 'no', 'nro', 'parte', 'repuesto', 'repuestos']);
const singular = (t) => (t.length > 5 && /[^aeiou]es$/.test(t) ? t.slice(0, -2) : t.length > 4 && t.endsWith('s') ? t.slice(0, -1) : t);

// ¿Se llega de una palabra a la otra con un solo error de tipeo?
function unError(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i += 1;
  let j = 0;
  while (j < a.length - i && j < b.length - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j += 1;
  return Math.max(a.length, b.length) - i - j <= 1;
}
// Los números no admiten error de tipeo: un dígito distinto es otro repuesto.
const calza = (indice, t) => indice.some((w) => w.includes(t))
  || (t.length >= 5 && !/\d/.test(t) && indice.some((w) => unError(w, t)));
// Lo que dice el propio aviso vale más que el nombre de su grupo: «bomba» no
// debe traer las válvulas solo porque comparten «Válvulas y bombas».
const puntaje = (a, t) => (calza(a.indice, t) ? 2 : calza(a.indiceTipo, t) ? 1 : 0);

// Avisos que responden a la búsqueda. Si ninguno tiene todas las palabras, se
// entregan los que más se acercan y `parecidos` lo dice.
export function buscar(avisos, texto) {
  const escritos = palabras(texto);
  const utiles = escritos.filter((t) => !VACIAS.has(t));
  const terminos = (utiles.length ? utiles : escritos).map(singular);
  if (!terminos.length) return { hallados: new Set(avisos), parecidos: false };
  // Primero cuántas palabras calzan; a igualdad, dónde calzan.
  const puntos = avisos.map((a) => {
    const p = terminos.map((t) => puntaje(a, t));
    return p.filter(Boolean).length * 100 + p.reduce((x, y) => x + y, 0);
  });
  const mejor = Math.max(0, ...puntos);
  return {
    hallados: new Set(mejor ? avisos.filter((_, i) => puntos[i] === mejor) : []),
    parecidos: mejor > 0 && Math.floor(mejor / 100) < terminos.length,
  };
}

/* ---- fechas ---- */
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// Último día en que el aviso recibe ofertas. Con 1 día restante, ese día es hoy.
// El servidor lo entrega como `cierra_el`; esto lo cubre si aún no lo hace.
function cierreDesde(restantes) {
  const d = new Date();
  d.setDate(d.getDate() + Number(restantes) - 1);
  return iso(d);
}

export function fechaLarga(f, { dia = true } = {}) {
  const [a, m, d] = String(f).slice(0, 10).split('-').map(Number);
  const anio = a !== new Date().getFullYear() ? ` de ${a}` : '';
  return `${dia ? `${DIAS[new Date(a, m - 1, d).getDay()]} ` : ''}${d} de ${MESES[m - 1]}${anio}`;
}

const MES = MESES.map((m) => m.slice(0, 3));
export function fechaCorta(f) {
  const [a, m, d] = String(f).slice(0, 10).split('-').map(Number);
  return `${d} ${MES[m - 1]}${a !== new Date().getFullYear() ? ` ${a}` : ''}`;
}

export const plazoTxt = (n) => (n <= 1 ? 'Cierra hoy' : n === 2 ? 'Cierra mañana' : `Quedan ${n} días`);
export const plazoTono = (n) => (n <= 2 ? 'urge' : n <= 5 ? 'pronto' : 'abierto');

/* ---- montos ---- */
export const dinero = (n, moneda = 'USD') => (n == null ? '—'
  : moneda === 'CLP' ? `$ ${Math.round(Number(n)).toLocaleString('es-CL')}`
    : `US$ ${Number(n).toLocaleString('es-CL', { maximumFractionDigits: 0 })}`);

// Monto escrito a mano → número entero, o null si no se entiende. En Chile se
// escribe «28.500», y un campo numérico del navegador lee eso como 28,5: una
// oferta de veintiocho mil quinientos quedaba en 29. Punto y coma valen como
// miles cuando separan grupos de tres; con uno o dos dígitos son decimales.
export function leerMonto(texto) {
  const s = String(texto ?? '').replace(/US\$|\$|USD|CLP|\s/gi, '');
  const m = /^(\d{1,3}(?:([.,])\d{3}(?:\2\d{3})*)?|\d+)(?:[.,](\d{0,2}))?$/.exec(s);
  if (!m) return null;
  const n = Math.round(Number(`${m[1].replace(/[.,]/g, '')}.${m[3] || 0}`));
  return n > 0 && Number.isSafeInteger(n) ? n : null;
}
// La moneda parte en dólares: con montos de este tamaño casi siempre se quiso
// decir pesos (ya pasó: 120 millones de dólares por una oferta en pesos).
export const pareceEnPesos = (n, moneda) => moneda === 'USD' && n >= 1_000_000;
export const escribirMonto = (texto) => { const n = leerMonto(texto); return n == null ? String(texto ?? '') : n.toLocaleString('es-CL'); };
