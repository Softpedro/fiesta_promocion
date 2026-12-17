const { rpc } = require('./_supabase');
const propuestas = require('../config/propuestas.json');

// Resultados públicos: votos por propuesta, participación y qué alumnos ya votaron.
// Nunca incluye datos de los padres ni por quién votó cada familia.
module.exports = async (req, res) => {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ ok: false, mensaje: 'Método no permitido.' });
  }
  try {
    const [r, nombres] = await Promise.all([rpc('resumen_votacion'), rpc('listar_estudiantes')]);
    const por = r.por_proveedor || {};
    const votaron = new Set(r.votaron || []);
    const validos = Number(r.validos || 0);
    const total = Number(r.total || 0);

    // Vercel guarda la respuesta 10 s: muchas personas mirando = pocas consultas a Supabase.
    res.setHeader('Cache-Control', 'public, s-maxage=10, stale-while-revalidate=30');
    return res.status(200).json({
      ok: true,
      abierta: String(process.env.VOTACION_ABIERTA).toLowerCase() !== 'false',
      total,
      validos,
      repetidos: Number(r.repetidos || 0),
      pendientes: Math.max(total - validos, 0),
      proveedores: propuestas.map((p) => ({ nombre: p.nombre, votos: Number(por[p.nombre] || 0) })),
      estudiantes: (Array.isArray(nombres) ? nombres : []).map((n) => ({ nombre: n, voto: votaron.has(n) })),
      actualizado: new Date().toISOString(),
    });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ ok: false, mensaje: 'No se pudieron leer los resultados.' });
  }
};
