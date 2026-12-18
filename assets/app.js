(() => {
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  const sinTildes = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const soles = (n) => n.toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  // estudiantes: nombres. conDni: nombres con DNI registrado (a esos se les pide el DNI)
  const state = { propuestas: [], estudiantes: [], conDni: new Set(), elegida: '', local: '', estudiante: '' };
  const propuestaDe = (nombre) => state.propuestas.find((p) => p.nombre === nombre);
  const tieneLocales = (p) => Boolean(p && Array.isArray(p.locales) && p.locales.length);
  const eleccionTexto = () => (state.local ? state.elegida + ' · ' + state.local : state.elegida);

  // ---------- Carga de datos ----------
  Promise.all([
    fetch('/config/propuestas.json').then((r) => r.json()),
    fetch('/api/estudiantes').then((r) => (r.ok ? r.json() : [])).catch(() => []),
  ])
    .then(([propuestas, estudiantes]) => {
      state.propuestas = propuestas;
      const lista = (Array.isArray(estudiantes) ? estudiantes : [])
        .map((e) => (typeof e === 'string' ? { nombre: e, con_dni: true } : e));
      state.estudiantes = lista.map((e) => e.nombre).sort((a, b) => a.localeCompare(b, 'es'));
      state.conDni = new Set(lista.filter((e) => e.con_dni).map((e) => e.nombre));
      pintarPropuestas();
      if (!state.estudiantes.length) $('studentHint').textContent = 'La lista de estudiantes aún no está cargada.';
    })
    .catch(() => {
      $('tickets').textContent = '';
      $('tickets').appendChild(el('li', 'form-error', 'No se pudieron cargar las propuestas. Recargue la página.'));
    });

  // ---------- Contador y cierre ----------
  function cerrarVotacion() {
    document.body.classList.add('is-cerrada');
    $('cerrado').hidden = false;
    $('sticky').hidden = true;
    $('votarIntro').textContent = 'La votación terminó. Estas fueron las propuestas.';
    if (window.Cierre.cierre) $('cerradoTexto').textContent = window.Cierre.conPunto('La votación cerró el ' + window.Cierre.fechaLarga(window.Cierre.cierre)) + ' Ya no se reciben votos.';
    $('heroBtn').textContent = 'Ver el resultado final';
    $('heroBtn').href = '/resultados.html';
    $('heroLink').hidden = true;
  }
  window.Cierre.cargar()
    .then(({ abierta }) => {
      window.Cierre.montar($('cuenta'), cerrarVotacion);
      if (!abierta) cerrarVotacion();
    })
    .catch(() => { /* sin contador: el servidor igual rechaza votos fuera de plazo */ });

  // ---------- Propuestas ----------
  function pintarPropuestas() {
    const ol = $('tickets');
    ol.textContent = '';
    state.propuestas.forEach((p, i) => {
      const li = el('li', 'ticket');
      li.dataset.nombre = p.nombre;
      const card = el('article', 'ticket__card');
      card.setAttribute('aria-labelledby', 't-' + p.id);

      const main = el('div', 'ticket__main');
      main.appendChild(el('span', 'ticket__no', 'Propuesta Nº ' + String(i + 1).padStart(2, '0')));
      const h3 = el('h3', 'ticket__name', p.nombre);
      h3.id = 't-' + p.id;
      main.appendChild(h3);
      main.appendChild(el('p', 'ticket__note', p.nota));

      const cols = el('div', 'ticket__cols');
      cols.appendChild(columna('Destaca', p.destaca, 'plus'));
      if (p.considerar && p.considerar.length) cols.appendChild(columna('A considerar', p.considerar, 'minus'));
      main.appendChild(cols);

      const stub = el('div', 'ticket__stub');
      if (tieneLocales(p)) {
        // Un botón por local, cada uno con su precio: elegir = proveedor + local
        stub.classList.add('ticket__stub--locales');
        if (p.bajona) {
          // Aclaración: la bajona es opcional con este proveedor
          main.appendChild(el('p', 'ticket__bajona',
            'Bajona opcional: el precio grande incluye la bajona (S/ ' + soles(p.bajona) + '). ' +
            'Si la promoción decide no contratarla con este proveedor, el precio es el indicado en pequeño.'));
        }
        stub.appendChild(el('span', 'ticket__per', 'por persona · elija el local'));
        p.locales.forEach((l) => {
          const b = el('button', 'local-opt');
          b.type = 'button';
          b.dataset.local = l.nombre;
          b.setAttribute('aria-pressed', 'false');
          b.appendChild(el('span', 'local-opt__name', l.nombre));
          const pr = el('span', 'local-opt__price');
          pr.appendChild(el('small', null, 'S/'));
          pr.appendChild(document.createTextNode(soles(l.precio)));
          b.appendChild(pr);
          b.appendChild(el('span', 'local-opt__cta', 'Elegir este local'));
          if (p.bajona) b.appendChild(el('span', 'local-opt__sin', 'Sin bajona: S/ ' + soles(l.precio - p.bajona)));
          b.addEventListener('click', () => elegir(p.nombre, l.nombre));
          stub.appendChild(b);
        });
      } else {
        stub.appendChild(el('span', 'ticket__per', 'por persona'));
        const price = el('span', 'ticket__price');
        price.appendChild(el('small', null, 'S/'));
        price.appendChild(document.createTextNode(soles(p.precio)));
        stub.appendChild(price);
        const btn = el('button', 'btn ticket__pick', 'Elegir esta propuesta');
        btn.type = 'button';
        btn.setAttribute('aria-pressed', 'false');
        btn.addEventListener('click', () => elegir(p.nombre));
        stub.appendChild(btn);
      }
      main.appendChild(el('span', 'ticket__stamp', 'Mi elección'));

      card.append(main, stub);
      li.appendChild(card);
      ol.appendChild(li);
    });
  }

  function columna(titulo, items, tipo) {
    const c = el('div', 'ticket__col ticket__col--' + tipo);
    c.appendChild(el('h4', null, titulo));
    const ul = el('ul');
    (items || []).forEach((t) => ul.appendChild(el('li', null, t)));
    c.appendChild(ul);
    return c;
  }

  function elegir(nombre, local) {
    if (document.body.classList.contains('is-cerrada')) return;
    state.elegida = nombre;
    state.local = local || '';
    document.querySelectorAll('.ticket').forEach((t) => {
      const on = t.dataset.nombre === nombre;
      t.classList.toggle('is-picked', on);
      const b = t.querySelector('.ticket__pick');
      if (b) {
        b.setAttribute('aria-pressed', String(on));
        b.textContent = on ? 'Elegida' : 'Elegir esta propuesta';
      }
      t.querySelectorAll('.local-opt').forEach((o) => {
        const sel = on && o.dataset.local === state.local;
        o.setAttribute('aria-pressed', String(sel));
        o.querySelector('.local-opt__cta').textContent = sel ? 'Elegido' : 'Elegir este local';
      });
    });
    const p = propuestaDe(nombre);
    const l = tieneLocales(p) ? p.locales.find((x) => x.nombre === state.local) : null;
    $('choiceName').textContent = eleccionTexto() + ' — S/ ' + soles(l ? l.precio : p.precio) + ' por persona';
    $('choice').classList.add('is-set');
    $('stickyName').textContent = eleccionTexto();
    $('sticky').hidden = false;
    limpiarError();
  }

  // ---------- Buscador de estudiantes ----------
  const input = $('studentInput');
  const list = $('studentList');
  let activo = -1;
  let visibles = [];

  function abrirLista() {
    const q = sinTildes(input.value.trim());
    visibles = state.estudiantes.filter((n) => !q || sinTildes(n).includes(q)).slice(0, 60);
    list.textContent = '';
    activo = -1;
    if (!visibles.length) {
      list.appendChild(el('li', 'combo__empty', state.estudiantes.length ? 'No hay coincidencias' : 'Lista no cargada'));
    }
    visibles.forEach((n, i) => {
      const li = el('li', null, n);
      li.id = 'opt-' + i;
      li.setAttribute('role', 'option');
      li.setAttribute('aria-selected', 'false');
      li.addEventListener('mousedown', (e) => { e.preventDefault(); escoger(n); });
      list.appendChild(li);
    });
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
  }
  function cerrarLista() {
    list.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
  }
  // El campo DNI solo aparece si el estudiante elegido tiene DNI registrado
  function mostrarDni() {
    const pide = Boolean(state.estudiante) && state.conDni.has(state.estudiante);
    $('dniCampo').hidden = !pide;
    const sinDni = Boolean(state.estudiante) && !pide;
    if (state.estudiantes.length) {
      $('studentHint').textContent = sinDni
        ? 'Revise bien su elección: para este estudiante el voto no se podrá cambiar después de enviarlo.'
        : 'Elíjalo de la lista.';
    }
    $('studentHint').classList.toggle('field__hint--aviso', sinDni);
    if (!pide) { $('dni').value = ''; $('dni').removeAttribute('aria-invalid'); }
  }
  function escoger(n) {
    state.estudiante = n;
    mostrarDni();
    input.value = n;
    input.removeAttribute('aria-invalid');
    cerrarLista();
    limpiarError();
  }
  function marcar(i) {
    const items = list.querySelectorAll('[role=option]');
    if (!items.length) return;
    activo = (i + items.length) % items.length;
    items.forEach((li, k) => li.setAttribute('aria-selected', String(k === activo)));
    input.setAttribute('aria-activedescendant', items[activo].id);
    items[activo].scrollIntoView({ block: 'nearest' });
  }

  input.addEventListener('focus', abrirLista);
  input.addEventListener('input', () => { state.estudiante = ''; mostrarDni(); abrirLista(); });
  input.addEventListener('blur', () => setTimeout(cerrarLista, 120));
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); if (list.hidden) abrirLista(); marcar(activo + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); marcar(activo - 1); }
    else if (e.key === 'Enter' && !list.hidden && activo >= 0) { e.preventDefault(); escoger(visibles[activo]); }
    else if (e.key === 'Escape') cerrarLista();
  });

  // ---------- Envío ----------
  function error(msg, campo) {
    $('formError').textContent = msg;
    if (campo) { campo.setAttribute('aria-invalid', 'true'); campo.focus(); }
  }
  function limpiarError() { $('formError').textContent = ''; }
  $('dni').addEventListener('input', () => {
    const limpio = $('dni').value.replace(/\D/g, '').slice(0, 8);
    if ($('dni').value !== limpio) $('dni').value = limpio;
  });
  ['dni', 'nombre', 'apellidos', 'telefono'].forEach((id) =>
    $(id).addEventListener('input', () => { $(id).removeAttribute('aria-invalid'); limpiarError(); }));

  $('ballot').addEventListener('submit', async (e) => {
    e.preventDefault();
    limpiarError();
    const datos = {
      proveedor: state.elegida,
      local: state.local,
      estudiante: state.estudiante,
      dni: $('dni').value.replace(/\D/g, ''),
      nombre: $('nombre').value.trim(),
      apellidos: $('apellidos').value.trim(),
      telefono: $('telefono').value.replace(/\D/g, '').replace(/^51(?=9\d{8}$)/, ''),
    };
    if (!datos.proveedor) { error('Primero elija una propuesta.'); $('propuestas').scrollIntoView(); return; }
    if (tieneLocales(propuestaDe(datos.proveedor)) && !datos.local) {
      error('Elija el local para ' + datos.proveedor + '.'); $('propuestas').scrollIntoView(); return;
    }
    if (!datos.estudiante) return error('Elija el nombre del estudiante de la lista.', input);
    if (state.conDni.has(datos.estudiante) && !/^\d{8}$/.test(datos.dni)) return error('El DNI del estudiante debe tener 8 dígitos.', $('dni'));
    if (datos.nombre.length < 2) return error('Escriba el nombre del apoderado(a).', $('nombre'));
    if (datos.apellidos.length < 2) return error('Escriba los apellidos del apoderado(a).', $('apellidos'));
    if (!/^9\d{8}$/.test(datos.telefono)) return error('El celular debe tener 9 dígitos y empezar con 9.', $('telefono'));

    const btn = $('submit');
    btn.disabled = true;
    btn.textContent = 'Enviando…';
    try {
      const r = await fetch('/api/votar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(datos),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.ok) {
        if (j.cerrada) { cerrarVotacion(); $('votar').scrollIntoView(); return; }
        if (/DNI/.test(j.mensaje || '')) $('dni').setAttribute('aria-invalid', 'true');
        throw new Error(j.mensaje || 'No se pudo registrar el voto.');
      }
      mostrarListo(datos, j);
      $('ballot').reset();
      state.estudiante = '';
      mostrarDni();
      btn.textContent = 'Enviar mi voto';
      btn.disabled = false;
    } catch (err) {
      error(err.message || 'No se pudo registrar el voto. Intente de nuevo.');
      btn.textContent = 'Enviar mi voto';
      btn.disabled = false;
    }
  });

  function mostrarListo(datos, r) {
    $('doneStamp').innerHTML = r.cambiado ? 'Voto<br>cambiado' : 'Voto<br>recibido';
    $('doneMsg').textContent = r.mensaje;
    $('doneStudent').textContent = datos.estudiante;
    $('doneChoice').textContent = r.eleccion || datos.proveedor;
    $('done').hidden = false;
    $('sticky').hidden = true;
    $('doneClose').focus();
  }
  $('doneClose').addEventListener('click', () => { $('done').hidden = true; window.scrollTo({ top: 0 }); });
})();
