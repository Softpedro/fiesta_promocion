const { rpc } = require('./_supabase');

// Hora de cierre y hora actual del servidor, para el contador de la página.
// El contador usa esta hora (no la del celular, que puede estar mal puesta).
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ ok: false, mensaje: 'Método no permitido.' });
  }
  const manual = String(process.env.VOTACION_ABIERTA).toLowerCase() !== 'false';
  try {
    const r = await rpc('estado_votacion');
    const cierre = r && r.cierre ? new Date(r.cierre) : null;
    const ahora = r && r.ahora ? new Date(r.ahora) : new Date();
    return res.status(200).json({
      ok: true,
      abierta: manual && (!cierre || ahora < cierre),
      cierre: cierre ? cierre.toISOString() : null,
      ahora: ahora.toISOString(),
    });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ ok: false, mensaje: 'No se pudo leer el estado de la votación.' });
  }
};
