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
    if (url.pathname === base.pathname && url.search === base.search) return {kind: url.hash === base.hash ? 'self' : 'page', blank};
    return {kind: 'same', blank};
  }
  const LIMITS = {
    same: 'Lleva a otra sección de este sitio. NAVEGA-IA sigue con vos y recuerda tu objetivo.',
    page: 'Actúa en esta misma página.',
    self: 'Vuelve a cargar esta misma página.',
    external: d => `Lleva a otro sitio (${d.host}). Allí NAVEGA-IA no sigue sola: tocá el icono de NAVEGA-IA y «Activar en esta página», y volvé a indicar tu objetivo.`,
    whatsapp: 'Abre WhatsApp. NAVEGA-IA no puede acompañarte dentro de WhatsApp; ahí la conversación es con el servicio.',
    phone: 'Inicia una llamada telefónica. NAVEGA-IA no puede acompañar la llamada.',
    mail: 'Abre tu programa de correo. NAVEGA-IA no puede acompañar ahí.',
    download: 'Descarga un archivo. NAVEGA-IA no puede leer ni acompañar dentro del archivo.',
    submit: 'Este botón envía el formulario. NAVEGA-IA no lo pulsa ni sigue lo que pase después: revisá tus datos y decidí vos.',
    unknown: 'No podemos saber a dónde lleva este enlace.'
  };
  function explain(d) {
    const text = typeof LIMITS[d.kind] === 'function' ? LIMITS[d.kind](d) : LIMITS[d.kind];
    return d.blank ? text + ' Se abre en una pestaña nueva.' : text;
  }
  const REACH = {page: 0, same: 0, submit: 1, external: 2, download: 3, phone: 4, mail: 4, whatsapp: 5, unknown: 6};
  const reach = d => REACH[d.kind] ?? 6;
  const api = {INTENTS, normalize, parse, score, destination, explain, reach};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.NavegaIntent = api;
})();
