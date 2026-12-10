// What the person wants to do, and where a link leads. Pure functions: the page is read only to explain it.
// The intent text stays in the panel; only the recognized intent code is kept (per tab, same site).
(() => {
  'use strict';
  const normalize = text => (text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  const INTENTS = {
    turno: {
      label: 'sacar un turno',
      phrases: ['sacar turno', 'pedir turno', 'solicitar turno', 'reservar turno', 'nuevo turno', 'turno online', 'turnos online', 'turno web', 'sacar un turno', 'pedir un turno', 'solicitar un turno', 'reservar un turno', 'confirmar turno'],
      words: ['turno', 'turnos', 'cita', 'citas', 'reservar', 'agendar', 'reserva'],
      // Related to appointments but not to getting a new one.
      avoid: ['cancelar', 'anular', 'consultar', 'buscar turno', 'mis turnos', 'turno asignado', 'reprogramar', 'modificar', 'imprimir', 'otros organismos']
    }
  };
  function parse(text) {
    const t = normalize(text);
    if (!t) return null;
    for (const [code, intent] of Object.entries(INTENTS)) {
      // «Cancelar/consultar un turno» is related but is not this objective: not recognized, so nothing is guessed.
      if (intent.avoid.some(a => t.includes(a))) continue;
      if (intent.words.some(w => t.split(/[^a-z0-9]+/).includes(w)) || intent.phrases.some(p => t.includes(p))) return code;
    }
    return null;
  }
  // 0 = unrelated. Phrases weigh more than single words; "avoid" terms push a control down, never up.
  function score(code, name) {
    const intent = INTENTS[code], n = normalize(name);
    if (!intent || !n) return 0;
    const tokens = n.split(/[^a-z0-9]+/);
    let s = intent.phrases.some(p => n.includes(p)) ? 3 : intent.words.some(w => tokens.includes(w)) ? 2 : 0;
    if (s && intent.avoid.some(a => n.includes(a))) s -= 2;
    return Math.max(0, s);
  }
  const WHATSAPP = /(^|\.)(wa\.me|whatsapp\.com|whatsapp\.net)$/;
  // Where activating a control leads, from the page's own attributes. Never followed or fetched.
  function destination(el, here) {
    const a = el.closest?.('a[href]');
    if (!a) {
      if (el.matches?.('button:not([type="button"]):not([type="reset"]),input[type="submit"]') && el.closest?.('form')) return {kind: 'submit'};
      return {kind: 'page'};
    }
    let url;
    try { url = new URL(a.getAttribute('href'), here); } catch { return {kind: 'unknown'}; }
    const blank = (a.getAttribute('target') || '').toLowerCase() === '_blank';
    if (url.protocol === 'whatsapp:' || WHATSAPP.test(url.hostname)) return {kind: 'whatsapp'};
    if (url.protocol === 'tel:') return {kind: 'phone'};
    if (url.protocol === 'mailto:') return {kind: 'mail'};
    if (!/^https?:$/.test(url.protocol)) return {kind: 'unknown'};
    if (a.hasAttribute('download')) return {kind: 'download'};
    const base = new URL(here);
    if (url.origin !== base.origin) return {kind: 'external', host: url.hostname, blank};
    // A link to this same page without its own fragment only reloads it, whatever fragment the page shows now.
    if (url.pathname === base.pathname && url.search === base.search) return {kind: url.hash && url.hash !== base.hash ? 'page' : 'self', blank};
    return {kind: 'same', blank};
  }
  const LIMITS = {
    same: 'Lleva a otra sección de este sitio. NAVEGA-IA sigue con vos y recuerda tu objetivo.',
    page: 'Actúa en esta misma página.',
    self: 'Vuelve a cargar esta misma página.',
    external: d => d.blank
      ? `Lleva a otro sitio (${d.host}) y se abre en una pestaña nueva. Tocá el icono de NAVEGA-IA allí para retomar tu objetivo en un clic.`
      : `Lleva a otro sitio (${d.host}). Si es un inicio de sesión y volvés, la guía puede retomarse; en el otro sitio tocá el icono de NAVEGA-IA para retomar tu objetivo.`,
    whatsapp: 'Abre WhatsApp. NAVEGA-IA no puede acompañarte dentro de WhatsApp; ahí la conversación es con el servicio.',
    phone: 'Inicia una llamada telefónica. NAVEGA-IA no puede acompañar la llamada.',
    mail: 'Abre tu programa de correo. NAVEGA-IA no puede acompañar ahí.',
    download: 'Descarga un archivo. NAVEGA-IA no puede leer ni acompañar dentro del archivo.',
    submit: 'Este botón envía el formulario. NAVEGA-IA no lo pulsa ni sigue lo que pase después: revisá tus datos y decidí vos.',
    unknown: 'No podemos saber a dónde lleva este enlace.'
  };
  function explain(d) {
    const text = typeof LIMITS[d.kind] === 'function' ? LIMITS[d.kind](d) : LIMITS[d.kind];
    return d.blank && d.kind !== 'external' ? text + ' Se abre en una pestaña nueva.' : text;
  }
  // What a site shows while it is not ready. Matched on short visible texts only, to tell the person what is happening.
  const LOADING = /\bcargando\b/i;
  const ERROR = /(no se pudo|no pudimos|ocurri[oó] un error|error al cargar|servicio no disponible|intent[aá] (de )?nuevo m[aá]s tarde|error inesperado|temporalmente fuera de servicio)/i;
  const EMPTY = /(no se encontraron|sin resultados|no hay (resultados|turnos|horarios|tr[aá]mites|opciones|cupos|disponibilidad)|sin turnos|sin disponibilidad|sin cupos|agenda completa|ning[uú]n (dato|resultado|turno|horario))/i;
  // Site-specific knowledge, observed on the given date. It explains what comes next on that site; it is not general compatibility.
  const SITE_RULES = [
    {host: 'www.argentina.gob.ar', path: /^\/turnos\/?$/, observed: '2026-11-18',
      note: 'En este sitio (observado el 18-11-2026), «Sacar turno» abre turnos.argentina.gob.ar, que lleva al ingreso de Mi Argentina (id.argentina.gob.ar). Iniciar sesión lo hacés vos.'},
    {host: 'id.argentina.gob.ar', path: /^\/ingresar/, observed: '2026-11-18', login: 'Mi Argentina'},
    {host: 'www.doctoraliar.com', path: /^\/booking\/authentication\//, observed: '2026-12-10', login: 'Doctoralia'}
  ];
  function siteRule(href) {
    let u; try { u = new URL(href); } catch { return null; }
    return SITE_RULES.find(r => r.host === u.hostname && r.path.test(u.pathname)) || null;
  }
  const REACH = {page: 0, same: 0, submit: 1, external: 2, download: 3, phone: 4, mail: 4, whatsapp: 5, unknown: 6};
  const reach = d => REACH[d.kind] ?? 6;
  const api = {INTENTS, normalize, parse, score, destination, explain, reach, LOADING, ERROR, EMPTY, SITE_RULES, siteRule};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.NavegaIntent = api;
})();
