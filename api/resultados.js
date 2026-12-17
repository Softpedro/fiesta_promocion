const { rpc } = require('./_supabase');
const propuestas = require('../config/propuestas.json');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const clave = String(req.headers['x-clave'] || '');
  if (!process.env.RESULTS_KEY || clave !== process.env.RESULTS_KEY) {
    return res.status(401).json({ ok: false, mensaje: 'Clave incorrecta.' });
  }

  try {
    const r = await rpc('resumen_votacion');
    const por = r.por_proveedor || {};
    const total = Number(r.total || 0);
    return res.status(200).json({
      ok: true,
      total,
      validos: Number(r.validos || 0),
      repetidos: Number(r.repetidos || 0),
      pendientes: Math.max(total - Number(r.validos || 0), 0),
      proveedores: propuestas.map(p => ({ nombre: p.nombre, votos: Number(por[p.nombre] || 0) })),
      actualizado: new Date().toISOString(),
    });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ ok: false, mensaje: 'No se pudieron leer los resultados.' });
  }
};
