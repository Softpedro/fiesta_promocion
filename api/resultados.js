const { rpc } = require('./_supabase');
const propuestas = require('../config/propuestas.json');

// Resultados públicos: votos por propuesta, participación y, por alumno, su elección y quién votó.
// Nunca incluye el DNI ni el celular.
module.exports = async (req, res) => {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ ok: false, mensaje: 'Método no permitido.' });
  }
  try {
    const [r, nombres] = await Promise.all([rpc('resumen_votacion'), rpc('listar_estudiantes')]);
    const por = r.por_proveedor || {};
    const eleccion = new Map((r.votaron || []).map((v) => [v.estudiante, v]));
    const validos = Number(r.validos || 0);
    const total = Number(r.total || 0);

    // Vercel guarda la respuesta 10 s: muchas personas mirando = pocas consultas a Supabase.
    res.setHeader('Cache-Control', 'public, s-maxage=10, stale-while-revalidate=30');
    return res.status(200).json({
      ok: true,
      abierta: String(process.env.VOTACION_ABIERTA).toLowerCase() !== 'false',
      total,
      validos,
      cambios: Number(r.cambios || 0),
      pendientes: Math.max(total - validos, 0),
      proveedores: propuestas.map((p) => ({ nombre: p.nombre, votos: Number(por[p.nombre] || 0) })),
      estudiantes: (Array.isArray(nombres) ? nombres : []).map((n) => {
        const v = eleccion.get(n);
        return {
          nombre: n,
          voto: Boolean(v),
          proveedor: (v && v.proveedor) || null,
          apoderado: (v && v.apoderado) || null,
          hora: (v && v.hora) || null,
        };
      }),
      actualizado: new Date().toISOString(),
    });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ ok: false, mensaje: 'No se pudieron leer los resultados.' });
  }
};
