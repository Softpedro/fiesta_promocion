// Contador hasta el cierre de la votación. Lo usan la boleta y la página de resultados.
// La hora viene del servidor (/api/estado): si el celular tiene la hora mal puesta, el
// contador igual es correcto. Quien de verdad bloquea los votos es la base de datos.
window.Cierre = (() => {
  const ZONA = 'America/Lima';
  let desfase = 0;      // hora del servidor − hora del celular, en ms
  let cierre = null;    // ms
  let abierta = true;
  let timer = null;
  let alCerrar = null;

  const ahora = () => Date.now() + desfase;

  async function cargar() {
    const t0 = Date.now();
    const r = await fetch('/api/estado', { cache: 'no-store' });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || !d.ok) throw new Error(d.mensaje || 'Sin estado');
    desfase = Date.parse(d.ahora) - (t0 + Date.now()) / 2;
    cierre = d.cierre ? Date.parse(d.cierre) : null;
    abierta = Boolean(d.abierta);
    return { abierta, cierre };
  }

  // "sábado 19 de diciembre, 8:00 a. m."
  function fechaLarga(ms) {
    const t = new Date(ms);
    const dia = t.toLocaleDateString('es-PE', { timeZone: ZONA, weekday: 'long', day: 'numeric', month: 'long' });
    const hora = t.toLocaleTimeString('es-PE', { timeZone: ZONA, hour: 'numeric', minute: '2-digit' });
    return dia + ', ' + hora;
  }

  function partes(ms) {
    const s = Math.max(0, Math.floor(ms / 1000));
    return { d: Math.floor(s / 86400), h: Math.floor((s % 86400) / 3600), m: Math.floor((s % 3600) / 60), s: s % 60 };
  }

  // Pinta el contador dentro de "caja" y avisa una vez cuando llega a cero.
  function montar(caja, onCerrar) {
    alCerrar = onCerrar;
    caja.textContent = '';
    if (!cierre) { caja.hidden = true; return; }
    caja.hidden = false;
    caja.className = 'cuenta';

    const titulo = document.createElement('p');
    titulo.className = 'cuenta__titulo';
    titulo.textContent = 'La votación cierra en';
    const reloj = document.createElement('div');
    reloj.className = 'cuenta__reloj';
    reloj.setAttribute('role', 'timer');
    const celdas = {};
    [['d', 'días'], ['h', 'horas'], ['m', 'min'], ['s', 'seg']].forEach(([k, etiqueta]) => {
      const c = document.createElement('div');
      c.className = 'cuenta__celda';
      const b = document.createElement('b');
      const span = document.createElement('span');
      span.textContent = etiqueta;
      c.append(b, span);
      reloj.appendChild(c);
      celdas[k] = { b, span, c };
    });
    const fecha = document.createElement('p');
    fecha.className = 'cuenta__fecha';
    fecha.textContent = 'Cierre: ' + fechaLarga(cierre) + ' (hora de Perú)';
    caja.append(titulo, reloj, fecha);

    clearInterval(timer);
    const tic = () => {
      const falta = cierre - ahora();
      if (falta <= 0 || !abierta) {
        clearInterval(timer);
        caja.classList.add('is-cerrada');
        titulo.textContent = 'La votación cerró';
        reloj.hidden = true;
        fecha.textContent = fechaLarga(cierre) + ' (hora de Perú)';
        if (alCerrar) { const f = alCerrar; alCerrar = null; f(); }
        return;
      }
      const p = partes(falta);
      celdas.d.c.hidden = p.d === 0;
      celdas.d.b.textContent = p.d;
      celdas.d.span.textContent = p.d === 1 ? 'día' : 'días';
      celdas.h.b.textContent = String(p.h).padStart(2, '0');
      celdas.m.b.textContent = String(p.m).padStart(2, '0');
      celdas.s.b.textContent = String(p.s).padStart(2, '0');
      caja.classList.toggle('is-urgente', falta < 24 * 3600e3);
      // Para lectores de pantalla, un texto que no cambia cada segundo
      reloj.setAttribute('aria-label', 'Faltan ' + (p.d ? p.d + (p.d === 1 ? ' día ' : ' días ') : '') + p.h + ' horas y ' + p.m + ' minutos');
    };
    tic();
    timer = setInterval(tic, 1000);
  }

  // Agrega punto final sin duplicarlo ("8:00 a. m." ya termina en punto)
  const conPunto = (s) => (/\.$/.test(s) ? s : s + '.');

  return { cargar, montar, fechaLarga, conPunto, ahora, get cierre() { return cierre; } };
})();
