const { rpc } = require('./_supabase');

// Lista de estudiantes para el buscador de la boleta: [{ nombre, con_dni }].
// "con_dni" dice si se pide el DNI al votar; el DNI en sí nunca sale de la base.
module.exports = async (req, res) => {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ ok: false, mensaje: 'Método no permitido.' });
  }
  try {
    let lista;
    try {
      lista = await rpc('listar_boleta');
    } catch (e) {
      // Base sin la función nueva todavía: se pide DNI a todos, como antes.
      const nombres = await rpc('listar_estudiantes');
      lista = (Array.isArray(nombres) ? nombres : []).map((nombre) => ({ nombre, con_dni: true }));
    }
    // Vercel la guarda 60 s en su caché: los cambios en Supabase se ven en máximo un minuto.
    res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=300');
    return res.status(200).json(Array.isArray(lista) ? lista : []);
  } catch (e) {
    console.error(e);
    return res.status(500).json({ ok: false, mensaje: 'No se pudo cargar la lista de estudiantes.' });
  }
};
