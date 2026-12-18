const { rpc } = require('./_supabase');
const propuestas = require('../config/propuestas.json');

const MENSAJES = {
  estudiante: 'Elija al estudiante de la lista.',
  sin_dni: 'Este estudiante aún no tiene DNI registrado. Por favor avise al comité.',
  falta_dni: 'Escriba el DNI del estudiante (8 dígitos).',
  ya_voto: 'Este estudiante ya tiene un voto registrado. Si necesita cambiarlo, comuníquese con el comité.',
  cerrada: 'La votación ya cerró. Puede ver el resultado final en la página de resultados.',
  bloqueado: 'Hubo demasiados intentos con un DNI incorrecto para este estudiante. Espere 15 minutos o comuníquese con el comité.',
};

// Registra o cambia el voto de un estudiante, validando su DNI. Guarda quién votó
// (el nombre del apoderado sale en resultados; el celular solo lo ve el comité).
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, mensaje: 'Método no permitido.' });
  }
  if (String(process.env.VOTACION_ABIERTA).toLowerCase() === 'false') {
    return res.status(403).json({ ok: false, cerrada: true, mensaje: MENSAJES.cerrada });
  }

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = {}; } }
  body = body || {};

  const estudiante = String(body.estudiante || '').trim().replace(/\s+/g, ' ').slice(0, 120);
  const dni = String(body.dni || '').replace(/\D/g, '');
  const proveedor = String(body.proveedor || '').trim();
  const localPedido = String(body.local || '').trim();
  const limpiar = (s) => String(s || '').trim().replace(/\s+/g, ' ').slice(0, 60);
  const nombre = limpiar(body.nombre);
  const apellidos = limpiar(body.apellidos);
  let telefono = String(body.telefono || '').replace(/\D/g, '');
  if (telefono.length === 11 && telefono.startsWith('51')) telefono = telefono.slice(2);

  if (estudiante.length < 2) return res.status(400).json({ ok: false, mensaje: MENSAJES.estudiante });
  // DNI vacío = estudiante sin DNI registrado; la base decide si se acepta.
  if (dni && !/^\d{8}$/.test(dni)) return res.status(400).json({ ok: false, mensaje: 'El DNI debe tener 8 dígitos.' });
  if (nombre.length < 2) return res.status(400).json({ ok: false, mensaje: 'Escriba el nombre del apoderado(a).' });
  if (apellidos.length < 2) return res.status(400).json({ ok: false, mensaje: 'Escriba los apellidos del apoderado(a).' });
  if (!/^9\d{8}$/.test(telefono)) return res.status(400).json({ ok: false, mensaje: 'El celular debe tener 9 dígitos y empezar con 9.' });
  const propuesta = propuestas.find((p) => p.nombre === proveedor);
  if (!propuesta) return res.status(400).json({ ok: false, mensaje: 'Elija una propuesta.' });
  // Propuestas con varios locales: el local es obligatorio y debe ser uno de los ofrecidos
  let local = null;
  if (Array.isArray(propuesta.locales) && propuesta.locales.length) {
    const l = propuesta.locales.find((x) => x.nombre === localPedido);
    if (!l) return res.status(400).json({ ok: false, mensaje: 'Elija el local para ' + proveedor + '.' });
    local = l.nombre;
  }
  const eleccion = local ? proveedor + ' · ' + local : proveedor;

  try {
    const r = await rpc('votar', {
      p_estudiante: estudiante,
      p_dni: dni,
      p_proveedor: proveedor,
      p_nombre: nombre,
      p_apellidos: apellidos,
      p_telefono: telefono,
      p_local: local,
    });
    if (!r.ok) {
      if (r.motivo === 'dni') {
        const quedan = Number(r.restantes || 0);
        return res.status(400).json({
          ok: false,
          mensaje: 'El DNI no coincide con el del estudiante. Revise los 8 dígitos.' +
            (quedan > 0 ? ` Le quedan ${quedan} ${quedan === 1 ? 'intento' : 'intentos'}.` : ' Espere 15 minutos para volver a intentar.'),
        });
      }
      if (r.motivo === 'ya_voto') return res.status(409).json({ ok: false, mensaje: MENSAJES.ya_voto });
      if (r.motivo === 'cerrada') return res.status(403).json({ ok: false, cerrada: true, mensaje: MENSAJES.cerrada });
      return res.status(r.motivo === 'bloqueado' ? 429 : 400).json({ ok: false, mensaje: MENSAJES[r.motivo] || MENSAJES.estudiante });
    }

    let mensaje = 'Su voto quedó registrado.';
    if (r.anterior && r.anterior !== eleccion) mensaje = 'Su voto fue cambiado. Antes: ' + r.anterior + '.';
    else if (r.anterior === eleccion) mensaje = 'Ese ya era su voto: se mantiene igual.';
    return res.status(200).json({ ok: true, estudiante, proveedor, local, eleccion, anterior: r.anterior || null, cambiado: Boolean(r.anterior && r.anterior !== eleccion), mensaje });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ ok: false, mensaje: 'No se pudo registrar el voto. Intente de nuevo en unos minutos.' });
  }
};
