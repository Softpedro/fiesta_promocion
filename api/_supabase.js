// Llamadas a funciones de Supabase con la service role key (solo en el servidor).
async function rpc(nombre, params) {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('Faltan SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY');

  const r = await fetch(`${url.replace(/\/$/, '')}/rest/v1/rpc/${nombre}`, {
    method: 'POST',
    headers: {
      apikey: key,
      // La service_role key antigua (JWT) va también como Bearer; la nueva sb_secret_… va solo en apikey.
      ...(key.split('.').length === 3 ? { Authorization: `Bearer ${key}` } : {}),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(params || {}),
  });
  if (!r.ok) throw new Error(`Supabase ${r.status}: ${await r.text()}`);
  return r.json();
}

module.exports = { rpc };
