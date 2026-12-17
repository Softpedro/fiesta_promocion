(() => {
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  const CIRC = 2 * Math.PI * 52;
  let clave = '';
  let timer = null;

  try { clave = sessionStorage.getItem('promo2027-clave') || ''; } catch (e) { /* sin almacenamiento */ }
  if (clave) cargar();

  $('lock').addEventListener('submit', (e) => {
    e.preventDefault();
    clave = $('clave').value;
    cargar();
  });

  async function cargar() {
    try {
      const r = await fetch('/api/resultados', { headers: { 'x-clave': clave }, cache: 'no-store' });
      const d = await r.json().catch(() => ({}));
      if (r.status === 401) throw new Error('Clave incorrecta.');
      if (!r.ok || !d.ok) throw new Error(d.mensaje || 'No se pudieron leer los resultados.');
      try { sessionStorage.setItem('promo2027-clave', clave); } catch (e) { /* ignorar */ }
      $('lock').hidden = true;
      $('panel').hidden = false;
      pintar(d);
      if (!timer) timer = setInterval(cargar, 30000);
    } catch (err) {
      $('lock').hidden = false;
      $('panel').hidden = true;
      $('lockError').textContent = err.message;
      if (timer) { clearInterval(timer); timer = null; }
    }
  }

  function pintar(d) {
    const pct = d.total ? Math.round((d.validos * 100) / d.total) : 0;
    $('pct').textContent = pct + '%';
    $('ring').style.strokeDashoffset = String(CIRC * (1 - Math.min(pct, 100) / 100));
    $('ringLabel').setAttribute('aria-label', 'Participación: ' + pct + '% (' + d.validos + ' de ' + d.total + ' estudiantes)');
    $('validos').textContent = d.validos;
    $('pendientes').textContent = d.pendientes;
    $('repetidos').textContent = d.repetidos;

    const max = Math.max(1, ...d.proveedores.map((p) => p.votos));
    const lider = d.validos ? max : -1;
    const ol = $('bars');
    ol.textContent = '';
    d.proveedores.forEach((p) => {
      const share = d.validos ? Math.round((p.votos * 100) / d.validos) : 0;
      const li = el('li', 'bar' + (p.votos === lider ? ' is-lead' : ''));
      const head = el('div', 'bar__head');
      head.appendChild(el('span', 'bar__name', p.nombre));
      const val = el('span', 'bar__val');
      val.appendChild(el('b', null, String(p.votos)));
      val.appendChild(document.createTextNode((p.votos === 1 ? 'voto' : 'votos') + ' · ' + share + '%'));
      head.appendChild(val);
      const track = el('div', 'bar__track');
      track.setAttribute('role', 'img');
      track.setAttribute('aria-label', p.nombre + ': ' + p.votos + ' votos, ' + share + '%');
      const fill = el('div', 'bar__fill');
      track.appendChild(fill);
      li.append(head, track);
      ol.appendChild(li);
      requestAnimationFrame(() => { fill.style.width = (p.votos * 100) / max + '%'; });
    });

    const t = new Date(d.actualizado);
    $('actualizado').textContent = 'Actualizado a las ' + t.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' });
  }
})();
