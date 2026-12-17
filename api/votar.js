const { rpc } = require('./_supabase');
const propuestas = require('../config/propuestas.json');

const limpiar = (s, max = 60) => String(s || '').trim().replace(/\s+/g, ' ').slice(0, max);

module.exports = async (req, res) => {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, mensaje: 'Método no permitido.' });
  }
  if (String(process.env.VOTACION_ABIERTA).toLowerCase() === 'false') {
    return res.status(403).json({ ok: false, mensaje: 'La votación está cerrada.' });
  }

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = {}; } }
  body = body || {};

  const estudiante = limpiar(body.estudiante, 120);
  const nombre = limpiar(body.nombre);
  const apellidos = limpiar(body.apellidos);
  let telefono = String(body.telefono || '').replace(/\D/g, '');
  if (telefono.length === 11 && telefono.startsWith('51')) telefono = telefono.slice(2);
  const proveedor = limpiar(body.proveedor, 120);

  if (estudiante.length < 2) return res.status(400).json({ ok: false, mensaje: 'Elija al estudiante de la lista.' });
  if (nombre.length < 2) return res.status(400).json({ ok: false, mensaje: 'Escriba su nombre.' });
  if (apellidos.length < 2) return res.status(400).json({ ok: false, mensaje: 'Escriba sus apellidos.' });
  if (!/^9\d{8}$/.test(telefono)) return res.status(400).json({ ok: false, mensaje: 'El celular debe tener 9 dígitos y empezar con 9.' });
  if (!propuestas.some(p => p.nombre === proveedor)) return res.status(400).json({ ok: false, mensaje: 'Elija una propuesta.' });

  try {
    const r = await rpc('registrar_voto', {
      p_estudiante: estudiante,
      p_nombre: nombre,
      p_apellidos: apellidos,
      p_telefono: telefono,
      p_proveedor: proveedor,
    });
    if (r.ok === false) return res.status(400).json({ ok: false, mensaje: 'Elija al estudiante de la lista.' });
    return res.status(200).json({
      ok: true,
      repetido: !r.valido,
      mensaje: r.valido
        ? 'Su voto quedó registrado.'
        : 'Su voto quedó registrado, pero este estudiante ya tenía un voto. Solo se cuenta el primero.',
    });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ ok: false, mensaje: 'No se pudo registrar el voto. Intente de nuevo en unos minutos.' });
  }
};
