// GEA · Plataforma de enajenación de activos — servidor Fase 1 (chatarra).
import express from 'express';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { env } from './env.js';
import { login, cambiarClave, auth } from './auth.js';
import { solicitar, validar, restablecer } from './recuperar.js';
import { ah } from './supa.js';
import maestros from './routes/maestros.js';
import programa from './routes/programa.js';
import despachos from './routes/despachos.js';
import cuadratura from './routes/cuadratura.js';
import estados from './routes/estados.js';
import panel from './routes/panel.js';
import auditoria from './routes/auditoria.js';
import usuarios from './routes/usuarios.js';
import obsoletos from './routes/obsoletos.js';
import portal from './routes/portal.js';
import documentos from './routes/documentos.js';
import indicadores from './routes/indicadores.js';
import historial from './routes/historial.js';
import movimientos from './routes/movimientos.js';

const app = express();
// Detrás del proxy de la plataforma de hosting: el primer X-Forwarded-For es la IP real.
app.set('trust proxy', 1);
// Cabeceras de seguridad. CSP desactivada: en producción el cliente vive en otro
// dominio y este servidor solo responde JSON; la CSP rompería el modo local un-puerto.
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: '2mb' }));

// Freno a fuerza bruta en el login: cuentan solo los intentos fallidos por IP.
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Demasiados intentos fallidos. Espere 15 minutos y vuelva a intentar.' },
});

// CORS: solo cuando el frontend vive en otro dominio (Vercel). Sin cookies —
// la sesión viaja en el header Authorization — así que basta reflejar el origen.
if (env.CORS_ORIGIN.length) {
  app.use((req, res, next) => {
    const origen = req.headers.origin;
    if (origen && env.CORS_ORIGIN.includes(origen)) {
      res.setHeader('Access-Control-Allow-Origin', origen);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,DELETE,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      res.setHeader('Access-Control-Max-Age', '86400');
    }
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    next();
  });
}

// El portal público no tiene sesión: se frena por IP para que registros y
// ofertas anónimas no puedan usarse como vector de abuso.
const portalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  // Mirar avisos no cuenta aquí: con un tope común, revisar 60 fichas dejaba al
  // comprador —o a toda su oficina, que sale por una misma IP— fuera del portal.
  skip: (req) => req.method === 'GET',
  message: { error: 'Demasiadas solicitudes. Espere unos minutos y vuelva a intentar.' },
});
const portalLecturaLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 600,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: (req) => req.method !== 'GET',
  message: { error: 'Demasiadas consultas seguidas. Espere unos minutos y vuelva a intentar.' },
});

// Recuperación de contraseña: pocas solicitudes por IP, para que el formulario
// no sirva para inundar casillas ajenas ni para probar enlaces a ciegas.
const recuperarLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Demasiadas solicitudes de recuperación. Espere 15 minutos y vuelva a intentar.' },
});
const restablecerLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Demasiados intentos. Espere 15 minutos y vuelva a intentar.' },
});

app.get('/api/health', (_req, res) => res.json({ ok: true, fase: 3 }));
app.post('/api/auth/login', loginLimiter, ah(login));
// Cada quien cambia su propia contraseña; no requiere rol.
app.post('/api/auth/password', auth(), ah(cambiarClave));
app.get('/api/auth/me', auth(), (req, res) => res.json({ user: req.user }));
// Sin sesión: quien olvidó su clave no puede iniciarla.
app.post('/api/auth/recuperar', recuperarLimiter, ah(solicitar));
app.post('/api/auth/restablecer/validar', restablecerLimiter, ah(validar));
app.post('/api/auth/restablecer', restablecerLimiter, ah(restablecer));

app.use('/api/portal', portalLimiter, portalLecturaLimiter);

app.use('/api', maestros);
app.use('/api', programa);
app.use('/api', despachos);
app.use('/api', cuadratura);
app.use('/api', estados);
app.use('/api', panel);
app.use('/api', auditoria);
app.use('/api', usuarios);
app.use('/api', obsoletos);
app.use('/api', portal);
app.use('/api', documentos);
app.use('/api', indicadores);
app.use('/api', historial);
app.use('/api', movimientos);

// Cliente compilado (producción / revisión local).
const dist = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'client', 'dist');
if (existsSync(dist)) {
  app.use(express.static(dist));
  app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(join(dist, 'index.html')));
}

// Los mensajes de Postgres son precisos pero ilegibles para quien opera: nombran
// la restricción, no lo que hay que corregir. Se traducen los que pueden llegarle
// a un usuario; el detalle técnico siempre queda en el log del servidor.
const LEGIBLE = [
  [/despachos_categoria_id_fkey/, 'La categoría seleccionada ya no existe. Recargue la página y elíjala de nuevo.'],
  [/despachos_patio_id_fkey/, 'El patio seleccionado ya no existe. Recargue la página y elíjalo de nuevo.'],
  [/categoria_id_fkey/, 'La categoría seleccionada ya no existe. Recargue la página y elíjala de nuevo.'],
  [/violates foreign key constraint/, 'El dato al que apunta este registro ya no existe. Recargue la página e intente otra vez.'],
  [/duplicate key value/, 'Ya existe un registro con ese identificador.'],
  [/violates check constraint/, 'Uno de los valores no cumple las reglas de la base de datos.'],
];

// Errores: mensaje claro al cliente, detalle al log del servidor.
app.use((err, _req, res, _next) => {
  console.error('[GEA]', err.message);
  const traducido = LEGIBLE.find(([re]) => re.test(err.message || ''))?.[1];
  res.status(500).json({ error: traducido || err.message || 'Error interno' });
});

// Bucket privado de evidencia fotográfica (idempotente). No bloquea el
// arranque: se crea una vez y su fallo queda en el log.
import { supa } from './supa.js';
supa.storage.createBucket('evidencia', { public: false, fileSizeLimit: '5MB' })
  .then(({ error }) => { if (error && !/already exists/i.test(error.message)) console.error('[GEA] bucket evidencia:', error.message); });
// Repositorio documental (Fase 3): contratos, facturas y actas pesan más que
// una foto de evidencia, por eso tiene su propio bucket con un límite mayor.
// El tope por archivo subió a 500 MB para los videos de evidencia, que entran
// directo del navegador al almacenamiento. Se fija en cada arranque porque el
// bucket pudo crearse con el tope anterior.
supa.storage.createBucket('documentos', { public: false, fileSizeLimit: '500MB' })
  .then(({ error }) => { if (error && !/already exists/i.test(error.message)) console.error('[GEA] bucket documentos:', error.message); })
  .then(() => supa.storage.updateBucket('documentos', { public: false, fileSizeLimit: '500MB' }))
  .then(({ error }) => { if (error) console.error('[GEA] bucket documentos (límite):', error.message); });

// Migraciones aplicadas (ver src/esquema.js). Se comprueba ANTES de aceptar
// tráfico, y por eso se espera: lanzarlo en paralelo al listen dejaba un
// segundo en que el servidor respondía como si ninguna migración existiera.
// Justo después de un despliegue, el primero en entrar cargaba la plataforma
// sin sus funciones y no las recuperaba hasta recargar la página.
import { detectarEsquema, vigilarMigraciones } from './esquema.js';
await detectarEsquema().catch((e) => console.error('[GEA] esquema:', e.message));
// Y mientras falte alguna migración, se sigue revisando: aplicarla en Supabase
// basta para que la función aparezca, sin reiniciar el servidor.
vigilarMigraciones();

// Barrido de la regla de 15 días de obsoletos (Fase 2): convierte a chatarra
// las publicaciones cuyo plazo venció sin adjudicar. Corre al arrancar y cada
// pocas horas.
// El mismo ciclo revisa los vencimientos del repositorio documental (Fase 3).
import { iniciarBarridoObsoletos } from './jobs.js';
iniciarBarridoObsoletos();

app.listen(env.PORT, () => {
  console.log(`GEA · plataforma — servidor en http://localhost:${env.PORT}`);
});
