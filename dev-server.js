// Servidor local para probar la web sin Vercel.
//   npm run dev   →   http://localhost:3000
//
// Si existe .env con SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY, usa esa base de datos real.
// Si no, simula Supabase en memoria con 5 estudiantes de prueba
// (los votos se pierden al detener el servidor).
// Nada de esto se usa en producción: Vercel solo ejecuta los archivos de api/.

const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const PORT = Number(process.env.PORT) || 3000;

if (fs.existsSync(path.join(ROOT, '.env'))) process.loadEnvFile(path.join(ROOT, '.env'));

const tieneSupabase =
  process.env.SUPABASE_URL && !process.env.SUPABASE_URL.includes('xxxxxxxx') &&
  process.env.SUPABASE_SERVICE_ROLE_KEY && !process.env.SUPABASE_SERVICE_ROLE_KEY.startsWith('pega-aqui');

if (tieneSupabase && process.env.SUPABASE_SERVICE_ROLE_KEY.startsWith('sb_publishable_')) {
  console.error('\n⚠ SUPABASE_SERVICE_ROLE_KEY tiene la clave PÚBLICA (sb_publishable_…).');
  console.error('  Usa la secreta: Supabase → Project Settings → API Keys → Secret keys (sb_secret_…).\n');
}
if (!process.env.VOTACION_ABIERTA) process.env.VOTACION_ABIERTA = 'true';

// ---------- Supabase simulado (misma lógica que supabase/schema.sql) ----------
const estudiantes = Array.from({ length: 5 }, (_, i) => `Estudiante de prueba ${i + 1}`);
const votos = [];
const rpcSimulada = {
  listar_estudiantes() {
    return estudiantes.slice().sort((a, b) => a.localeCompare(b, 'es'));
  },
  registrar_voto(p) {
    if (!estudiantes.includes(p.p_estudiante)) return { ok: false, motivo: 'estudiante' };
    const previos = votos.filter((v) => v.estudiante === p.p_estudiante);
    const intento = previos.length + 1;
    const valido = !previos.some((v) => v.valido);
    const voto = {
      id: votos.length + 1, creado_en: new Date().toISOString(), estudiante: p.p_estudiante,
      nombre: p.p_nombre, apellidos: p.p_apellidos, telefono: p.p_telefono,
      proveedor: p.p_proveedor, intento, valido,
    };
    votos.push(voto);
    console.log(`  voto #${voto.id}: ${voto.estudiante} → ${voto.proveedor}${voto.valido ? '' : '  (repetido, no cuenta)'}`);
    return { ok: true, intento, valido: voto.valido };
  },
  resumen_votacion() {
    const validos = votos.filter((v) => v.valido);
    const por_proveedor = {};
    validos.forEach((v) => { por_proveedor[v.proveedor] = (por_proveedor[v.proveedor] || 0) + 1; });
    const por = {};
    votos.forEach((v) => {
      const e = (por[v.estudiante] ||= { estudiante: v.estudiante, proveedor: null, repetidos: 0 });
      if (v.valido) e.proveedor = v.proveedor; else e.repetidos += 1;
    });
    const votaron = Object.values(por).sort((a, b) => a.estudiante.localeCompare(b.estudiante, 'es'));
    return { total: estudiantes.length, validos: validos.length, votaron, repetidos: votos.length - validos.length, por_proveedor };
  },
};
if (!tieneSupabase) {
  // api/_supabase.js llamará a este mismo servidor.
  process.env.SUPABASE_URL = `http://localhost:${PORT}/__supabase`;
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'local';
}

// ---------- Funciones de api/ con el estilo de Vercel ----------
const handlers = {
  '/api/votar': require('./api/votar'),
  '/api/resultados': require('./api/resultados'),
  '/api/estudiantes': require('./api/estudiantes'),
};

function adaptarRespuesta(res) {
  res.status = (code) => { res.statusCode = code; return res; };
  res.json = (obj) => {
    if (!res.getHeader('Content-Type')) res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify(obj));
    return res;
  };
  return res;
}

function leerCuerpo(req) {
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (c) => { data += c; if (data.length > 1e5) req.destroy(); });
    req.on('end', () => {
      const tipo = req.headers['content-type'] || '';
      if (tipo.includes('application/json')) { try { return resolve(JSON.parse(data || '{}')); } catch { return resolve(data); } }
      resolve(data);
    });
  });
}

// ---------- Archivos estáticos ----------
const TIPOS = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
};
const PUBLICOS = ['/index.html', '/resultados.html', '/assets/', '/config/'];

function servirArchivo(ruta, res) {
  if (ruta === '/') ruta = '/index.html';
  if (!PUBLICOS.some((p) => (p.endsWith('/') ? ruta.startsWith(p) : ruta === p))) return false;
  const archivo = path.join(ROOT, path.normalize(ruta));
  if (!archivo.startsWith(ROOT + path.sep) || !fs.existsSync(archivo) || !fs.statSync(archivo).isFile()) return false;
  res.writeHead(200, { 'Content-Type': TIPOS[path.extname(archivo)] || 'application/octet-stream' });
  fs.createReadStream(archivo).pipe(res);
  return true;
}

// ---------- Servidor ----------
http.createServer(async (req, res) => {
  const ruta = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  adaptarRespuesta(res);
  try {
    if (!tieneSupabase && ruta.startsWith('/__supabase/rest/v1/rpc/')) {
      const fn = rpcSimulada[ruta.split('/').pop()];
      if (!fn) return res.status(404).json({ message: 'función no existe' });
      return res.status(200).json(fn((await leerCuerpo(req)) || {}));
    }
    if (handlers[ruta]) {
      req.body = await leerCuerpo(req);
      return await handlers[ruta](req, res);
    }
    if (req.method === 'GET' && servirArchivo(ruta, res)) return;
    res.status(404).json({ ok: false, mensaje: 'No encontrado' });
  } catch (e) {
    console.error(e);
    if (!res.headersSent) res.status(500).json({ ok: false, mensaje: 'Error interno' });
  }
}).listen(PORT, () => {
  console.log(`\nVotación Promo 2027 en http://localhost:${PORT}`);
  console.log(`Resultados:  http://localhost:${PORT}/resultados.html`);
  console.log(tieneSupabase
    ? `Base de datos: Supabase real (${process.env.SUPABASE_URL})`
    : 'Base de datos: SIMULADA en memoria con 5 "Estudiante de prueba" (crea .env para usar Supabase real)');
  console.log(`Votación abierta: ${process.env.VOTACION_ABIERTA}\n`);
});
