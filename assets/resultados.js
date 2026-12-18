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
  let detalleAbierto = '';   // propuesta mostrada en el modal, para refrescarlo con cada actualización
  let ultimo = null;         // últimos datos recibidos
  let cerroAqui = false;     // el contador llegó a cero en esta página

  const horaCorta = (iso) => {
    if (!iso) return '';
    const t = new Date(iso);
    return t.toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit' }) + ' ' +
      t.toLocaleTimeString('es-PE', { hour: 'numeric', minute: '2-digit' });
  };
  const eleccion = (e) => (e.local ? e.proveedor + ' · ' + e.local : e.proveedor);
  // "Quinta Díaz: 3 · Centro de Convenciones: 1"
  const repartoLocales = (p) => (p.locales || []).map((l) => l.nombre + ': ' + l.votos).join(' · ');
  const quienVoto = (e) => [e.apoderado ? 'Votó ' + e.apoderado : '', horaCorta(e.hora)].filter(Boolean).join(' · ');

  // Contador: al llegar a cero muestra el resultado final sin esperar la siguiente actualización
  window.Cierre.cargar()
    .then(() => window.Cierre.montar($('cuenta'), () => {
      cerroAqui = true;
      if (ultimo) pintar(ultimo);
      setTimeout(cargar, 3000);
    }))
    .catch(() => {});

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
    ultimo = d;
    const abierta = d.abierta && !cerroAqui;
    $('titulo').innerHTML = abierta ? 'Así va <em>la votación</em>' : 'Resultado <em>final</em>';
    // Cerrada: el recuadro del contador ya dice "La votación cerró" y la fecha
    $('estado').textContent = abierta ? 'La votación está abierta.' : 'Estos son los resultados finales.';
    $('irVotar').hidden = !abierta;
    pintarGanador(d, abierta);

    const pct = d.total ? Math.round((d.validos * 100) / d.total) : 0;
    $('pct').textContent = pct + '%';
    $('ring').style.strokeDashoffset = String(CIRC * (1 - Math.min(pct, 100) / 100));
    $('ringLabel').setAttribute('aria-label', 'Participación: ' + pct + '% (' + d.validos + ' de ' + d.total + ' estudiantes)');
    $('validos').textContent = d.validos;
    $('pendientes').textContent = d.pendientes;

    const max = Math.max(1, ...d.proveedores.map((p) => p.votos));
    const lider = d.validos ? max : -1;
    const ol = $('bars');
    ol.textContent = '';
    d.proveedores.forEach((p) => {
      const share = d.validos ? Math.round((p.votos * 100) / d.validos) : 0;
      const li = el('li', 'bar' + (p.votos === lider ? ' is-lead' : ''));
      const btn = el('button', 'bar__btn');
      btn.type = 'button';
      btn.disabled = p.votos === 0;
      btn.setAttribute('aria-label', p.nombre + ': ' + p.votos + ' votos, ' + share + '%. Ver quiénes votaron');
      btn.addEventListener('click', () => abrirDetalle(p.nombre));
      const head = el('div', 'bar__head');
      head.appendChild(el('span', 'bar__name', p.nombre));
      const val = el('span', 'bar__val');
      val.appendChild(el('b', null, String(p.votos)));
      val.appendChild(document.createTextNode((p.votos === 1 ? 'voto' : 'votos') + ' · ' + share + '%'));
      head.appendChild(val);
      const track = el('div', 'bar__track');
      track.setAttribute('aria-hidden', 'true');
      const fill = el('div', 'bar__fill');
      track.appendChild(fill);
      btn.append(head, track);
      if (p.locales && p.locales.length) btn.appendChild(el('span', 'bar__locales', repartoLocales(p)));
      if (p.votos > 0) btn.appendChild(el('span', 'bar__more', 'Ver quiénes votaron →'));
      li.appendChild(btn);
      ol.appendChild(li);
      requestAnimationFrame(() => { fill.style.width = (p.votos * 100) / max + '%'; });
    });

    const t = new Date(d.actualizado);
    $('actualizado').textContent = 'Actualizado a las ' + t.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' });

    estudiantes = d.estudiantes || [];
    pintarLista();
    if (detalleAbierto) pintarDetalle(detalleAbierto);
  }

  // ---------- Resultado final ----------
  function pintarGanador(d, abierta) {
    $('ganador').hidden = abierta;
    if (abierta) return;
    const max = Math.max(0, ...d.proveedores.map((p) => p.votos));
    const primeros = d.proveedores.filter((p) => max > 0 && p.votos === max);
    const pct = d.validos ? Math.round((max * 100) / d.validos) : 0;
    const votos = (n) => n + (n === 1 ? ' voto' : ' votos');
    $('ganador').classList.toggle('is-empate', primeros.length > 1);
    if (!primeros.length) {
      $('ganadorKicker').textContent = 'Resultado';
      $('ganadorNombre').textContent = 'No se registraron votos';
      $('ganadorDetalle').textContent = '';
    } else if (primeros.length === 1) {
      $('ganadorKicker').textContent = 'Propuesta ganadora';
      $('ganadorNombre').textContent = primeros[0].nombre;
      $('ganadorDetalle').textContent = votos(max) + ' de ' + d.validos + ' (' + pct + '%) · votaron ' + d.validos + ' de ' + d.total + ' estudiantes' +
        (primeros[0].locales && primeros[0].locales.length ? '. Por local: ' + repartoLocales(primeros[0]) : '');
    } else {
      const nombres = primeros.map((p) => p.nombre);
      $('ganadorKicker').textContent = 'Empate';
      $('ganadorNombre').textContent = nombres.slice(0, -1).join(', ') + ' y ' + nombres[nombres.length - 1];
      $('ganadorDetalle').textContent = 'Con ' + votos(max) + ' cada una. La decisión final la toma el comité.';
    }
  }

  // ---------- Detalle por propuesta (modal) ----------
  function abrirDetalle(proveedor) {
    detalleAbierto = proveedor;
    pintarDetalle(proveedor);
    $('detalle').showModal();
  }
  function pintarDetalle(proveedor) {
    const lista = estudiantes.filter((e) => e.voto && e.proveedor === proveedor);
    $('detalleTitulo').textContent = proveedor;
    $('detalleCuenta').textContent = lista.length + (lista.length === 1 ? ' voto' : ' votos');
    const ol = $('detalleLista');
    ol.textContent = '';
    lista.forEach((e) => {
      const li = el('li', 'det__item');
      li.appendChild(el('span', 'det__name', e.nombre));
      if (e.local) li.appendChild(el('span', 'det__local', e.local));
      li.appendChild(el('span', 'det__who', quienVoto(e)));
      ol.appendChild(li);
    });
    if (!lista.length) ol.appendChild(el('li', 'det__empty', 'Aún no hay votos para esta propuesta.'));
  }
  $('detalleCerrar').addEventListener('click', () => $('detalle').close());
  $('detalle').addEventListener('close', () => { detalleAbierto = ''; });
  $('detalle').addEventListener('click', (ev) => { if (ev.target === $('detalle')) $('detalle').close(); });

  // ---------- ¿Quiénes ya votaron? ----------
  function pintarLista() {
    const q = sinTildes($('buscar').value.trim());
    const ul = $('who');
    ul.textContent = '';
    const pasa = {
      todos: () => true,
      si: (e) => e.voto,
      no: (e) => !e.voto,
    }[filtro];
    const visibles = estudiantes.filter((e) =>
      pasa(e) && (!q || sinTildes(e.nombre + ' ' + (e.proveedor || '') + ' ' + (e.local || '') + ' ' + (e.apoderado || '')).includes(q)));
    visibles.forEach((e) => {
      const li = el('li', 'who__item' + (e.voto ? ' is-done' : ''));
      li.appendChild(el('span', 'who__name', e.nombre));
      const info = el('span', 'who__info');
      info.appendChild(el('span', 'who__mark', e.voto ? '✓ ' + (eleccion(e) || 'Votó') : 'Falta'));
      li.appendChild(info);
      if (e.voto && quienVoto(e)) li.appendChild(el('span', 'who__by', quienVoto(e)));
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
