// Servidor local para probar la web sin Vercel.
//   npm run dev   →   http://localhost:3000
//
// Si existe .env con SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY, usa esa base de datos real.
// Si no, simula Supabase en memoria con 5 estudiantes de prueba (DNI 70000001…70000005);
// los votos se pierden al detener el servidor.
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
// El 5 no tiene DNI registrado: se vota sin DNI y solo una vez.
const estudiantes = Array.from({ length: 5 }, (_, i) => ({ nombre: `Estudiante de prueba ${i + 1}`, dni: i < 4 ? `7000000${i + 1}` : null }));
// Hora de cierre simulada. Para probar el cierre: CIERRE_PRUEBA="2026-12-17T15:05:00-05:00" npm run dev
const cierreSimulado = new Date(process.env.CIERRE_PRUEBA || '2026-12-19T10:00:00-05:00');
const votos = [];
const fallos = [];
const rpcSimulada = {
  listar_estudiantes() {
    return estudiantes.map((e) => e.nombre).sort((a, b) => a.localeCompare(b, 'es'));
  },
  listar_boleta() {
    return estudiantes.map((e) => ({ nombre: e.nombre, con_dni: Boolean(e.dni) })).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  },
  estado_votacion() {
    return { cierre: cierreSimulado.toISOString(), ahora: new Date().toISOString() };
  },
  votar(p) {
    if (Date.now() >= cierreSimulado) return { ok: false, motivo: 'cerrada' };
    const e = estudiantes.find((x) => x.nombre === p.p_estudiante);
    if (!e) return { ok: false, motivo: 'estudiante' };
    if (!e.dni) {
      if (votos.some((x) => x.estudiante === e.nombre && x.vigente)) return { ok: false, motivo: 'ya_voto' };
      votos.push({ estudiante: e.nombre, proveedor: p.p_proveedor, vigente: true, hora: new Date().toISOString(), nombre: p.p_nombre, apellidos: p.p_apellidos, telefono: p.p_telefono, local: p.p_local || null });
      console.log(`  ${e.nombre} (sin DNI) → ${p.p_proveedor}  · votó ${p.p_nombre} ${p.p_apellidos}`);
      return { ok: true, anterior: null, proveedor: p.p_proveedor };
    }
    if (!String(p.p_dni || '').trim()) return { ok: false, motivo: 'falta_dni' };
    const recientes = fallos.filter((f) => f.estudiante === e.nombre && Date.now() - f.t < 15 * 60e3).length;
    if (recientes >= 5) return { ok: false, motivo: 'bloqueado' };
    if (e.dni !== String(p.p_dni).trim()) {
      fallos.push({ estudiante: e.nombre, t: Date.now() });
      console.log(`  DNI incorrecto para ${e.nombre} (${recientes + 1}/5)`);
      return { ok: false, motivo: 'dni', restantes: 5 - recientes - 1 };
    }
    const v = votos.find((x) => x.estudiante === e.nombre && x.vigente);
    const texto = (prov, local) => (local ? prov + ' · ' + local : prov);
    const anterior = v ? texto(v.proveedor, v.local) : null;
    if (anterior !== texto(p.p_proveedor, p.p_local)) {
      if (v) v.vigente = false;
      votos.push({ estudiante: e.nombre, proveedor: p.p_proveedor, vigente: true, hora: new Date().toISOString(), nombre: p.p_nombre, apellidos: p.p_apellidos, telefono: p.p_telefono, local: p.p_local || null });
      console.log(`  ${e.nombre} → ${texto(p.p_proveedor, p.p_local)}${anterior ? `  (cambió, antes: ${anterior})` : ''}  · votó ${p.p_nombre} ${p.p_apellidos} (${p.p_telefono})`);
    }
    return { ok: true, anterior, proveedor: p.p_proveedor };
  },
  resumen_votacion() {
    const vig = votos.filter((v) => v.vigente);
    const por_proveedor = {};
    vig.forEach((v) => { por_proveedor[v.proveedor] = (por_proveedor[v.proveedor] || 0) + 1; });
    return {
      cierre: cierreSimulado.toISOString(),
      total: estudiantes.length, validos: vig.length, cambios: votos.length - vig.length,
      votaron: vig.map((v) => ({ estudiante: v.estudiante, proveedor: v.proveedor, local: v.local, apoderado: `${v.nombre} ${v.apellidos}`, hora: v.hora })), por_proveedor,
    };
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
  '/api/estado': require('./api/estado'),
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
    : 'Base de datos: SIMULADA en memoria (crea .env para usar Supabase real)');
  if (!tieneSupabase) {
    console.log('Estudiantes de prueba:');
    estudiantes.forEach((e) => console.log(`  ${e.nombre}   ${e.dni ? 'DNI ' + e.dni : 'sin DNI'}`));
    console.log(`Cierre simulado: ${cierreSimulado.toLocaleString('es-PE', { timeZone: 'America/Lima' })}`);
  }
  console.log(`Votación abierta: ${process.env.VOTACION_ABIERTA}\n`);
});
