(() => {
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  const sinTildes = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const CIRC = 2 * Math.PI * 52;
  let estudiantes = [];
  let filtro = 'todos';

  cargar();
  setInterval(cargar, 30000);

  async function cargar() {
    try {
      const r = await fetch('/api/resultados', { cache: 'no-store' });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.ok) throw new Error(d.mensaje || 'No se pudieron leer los resultados.');
      $('loadError').textContent = '';
      $('panel').hidden = false;
      pintar(d);
    } catch (err) {
      // Si ya había datos en pantalla, se quedan; solo se avisa.
      $('loadError').textContent = err.message + ' Se reintentará en 30 segundos.';
    }
  }

  function pintar(d) {
    $('estado').textContent = d.abierta ? 'La votación está abierta.' : 'La votación está cerrada. Estos son los resultados finales.';
    $('irVotar').hidden = !d.abierta;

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

    estudiantes = d.estudiantes || [];
    pintarLista();
  }

  // ---------- ¿Quiénes ya votaron? ----------
  function pintarLista() {
    const q = sinTildes($('buscar').value.trim());
    const ul = $('who');
    ul.textContent = '';
    const pasa = {
      todos: () => true,
      si: (e) => e.voto,
      no: (e) => !e.voto,
      rep: (e) => e.repetidos > 0,
    }[filtro];
    const visibles = estudiantes.filter((e) =>
      pasa(e) && (!q || sinTildes(e.nombre + ' ' + (e.proveedor || '')).includes(q)));
    visibles.forEach((e) => {
      const li = el('li', 'who__item' + (e.voto ? ' is-done' : ''));
      li.appendChild(el('span', 'who__name', e.nombre));
      const info = el('span', 'who__info');
      info.appendChild(el('span', 'who__mark', e.voto ? '✓ ' + (e.proveedor || 'Votó') : 'Falta'));
      if (e.repetidos > 0) {
        info.appendChild(el('span', 'who__rep', '⚠ ' + e.repetidos + (e.repetidos === 1 ? ' repetido' : ' repetidos')));
      }
      li.appendChild(info);
      ul.appendChild(li);
    });
    $('whoEmpty').hidden = visibles.length > 0 || !estudiantes.length;
  }

  $('buscar').addEventListener('input', pintarLista);
  document.querySelectorAll('.chip').forEach((b) => b.addEventListener('click', () => {
    filtro = b.dataset.f;
    document.querySelectorAll('.chip').forEach((c) => { c.classList.toggle('is-on', c === b); c.setAttribute('aria-pressed', String(c === b)); });
    pintarLista();
  }));
})();
