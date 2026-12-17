const { rpc } = require('./_supabase');

// Lista de estudiantes para el buscador de la página (solo nombres).
module.exports = async (req, res) => {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ ok: false, mensaje: 'Método no permitido.' });
  }
  try {
    const nombres = await rpc('listar_estudiantes');
    // Vercel la guarda 60 s en su caché: los cambios en Supabase se ven en máximo un minuto.
    res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=300');
    return res.status(200).json(Array.isArray(nombres) ? nombres : []);
  } catch (e) {
    console.error(e);
    return res.status(500).json({ ok: false, mensaje: 'No se pudo cargar la lista de estudiantes.' });
  }
};
