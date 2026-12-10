/* Contextual helps on the current page. Everything is local, visible and reversible.
   It reads page structure (headings, control names) only to show it to the person; it never reads field values,
   never stores or sends page content, and never fills, clicks or submits anything. */
(() => {
  'use strict';
  const CONTROL = 'button,a[href],input:not([type="hidden"]),select,textarea,summary,[role="button"],[role="link"],[role="combobox"],[role="tab"],[role="menuitem"],[role="checkbox"],[role="radio"]';
  const FIELD = 'input:not([type="hidden"]):not([type="button"]):not([type="submit"]):not([type="reset"]):not([type="image"]),select,textarea';
  const HELP_LABELS = {summary: 'Qué hay en esta pantalla', search: 'Buscar en esta página', form_steps: 'Guía paso a paso del formulario',
    read: 'Leer en voz alta', text_size: 'Texto más grande', contrast: 'Más contraste', large_controls: 'Controles más grandes'};
  const INDICATOR_TEXT = {repeat_clicks: 'varios clics seguidos sobre el mismo control', dead_clicks: 'clics que no produjeron un cambio visible',
    backtracks: 'movimientos de atrás/adelante en el historial', revisits: 'vueltas a una sección ya vista',
    invalid_events: 'avisos de validación del sitio', scroll_reversals: 'subidas y bajadas repetidas', long_pause: 'una pausa larga'};
  const normalize = text => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  const clip = (text, n = 90) => { text = (text || '').replace(/\s+/g, ' ').trim(); return text.length > n ? text.slice(0, n - 1) + '…' : text; };

  function own(el) { return !!el.closest?.('[data-navega-own]'); }
  function visible(el) {
    if (own(el) || !el.getClientRects?.().length) return false;
    const style = getComputedStyle(el);
    return style.visibility !== 'hidden' && style.display !== 'none';
  }
  function textOf(el) { return clip(el.innerText || el.textContent || ''); }
  function labelOf(field) {
    const byIds = (field.getAttribute('aria-labelledby') || '').split(/\s+/).map(id => id && document.getElementById(id)).filter(Boolean);
    if (byIds.length) return clip(byIds.map(textOf).join(' '));
    if (field.getAttribute('aria-label')) return clip(field.getAttribute('aria-label'));
    if (field.labels?.length) return clip([...field.labels].map(textOf).join(' '));
    const wrapper = field.closest('label');
    if (wrapper) return textOf(wrapper);
    return clip(field.getAttribute('placeholder') || field.getAttribute('title') || '');
  }
  // Accessible-name approximation. Field values are never read; button captions are attributes of the page.
  function nameOf(el) {
    if (el.matches(FIELD)) return labelOf(el);
    if (el.matches('input')) return clip(el.getAttribute('value') || el.getAttribute('aria-label') || el.getAttribute('alt') || '');
    return clip(el.getAttribute('aria-label') || textOf(el) || el.querySelector?.('img[alt]')?.getAttribute('alt') || el.getAttribute('title') || '');
  }
  function kindOf(el) {
    if (el.matches('a[href],[role="link"]')) return 'enlace';
    if (el.matches('select,[role="combobox"]')) return 'lista';
    if (el.matches('input[type="checkbox"],[role="checkbox"]')) return 'casilla';
    if (el.matches('input[type="radio"],[role="radio"]')) return 'opción';
    if (el.matches(FIELD)) return 'campo';
    if (el.matches('[role="tab"]')) return 'pestaña';
    return 'botón';
  }
  function pageMap() {
    const all = sel => [...document.querySelectorAll(sel)].filter(visible);
    const headings = all('h1,h2,h3,[role="heading"]').map(el => ({el, name: textOf(el)})).filter(h => h.name);
    const controls = all(CONTROL);
    const fields = controls.filter(el => el.matches(FIELD));
    // A form box may have no layout of its own (display: contents); what counts is that its fields are visible.
    const forms = [...document.querySelectorAll('form')].filter(f => !own(f) && [...f.querySelectorAll(FIELD)].some(visible));
    return {
      title: clip(document.title || '', 120), headings, controls,
      buttons: controls.filter(el => kindOf(el) === 'botón'), links: controls.filter(el => kindOf(el) === 'enlace'),
      fields, forms: forms.length || (fields.length ? 1 : 0),
      landmarks: ['nav,[role="navigation"]', 'main,[role="main"]', 'footer,[role="contentinfo"]', '[role="search"],form[role="search"]'].map(s => all(s).length > 0),
      alerts: all('[role="alert"],[aria-invalid="true"]').length,
      frames: all('iframe').length
    };
  }
  function search(map, query) {
    const q = normalize(query);
    if (!q) return [];
    const pool = [...map.headings.map(h => ({el: h.el, name: h.name, kind: 'título'})),
      ...map.controls.map(el => ({el, name: nameOf(el), kind: kindOf(el)})),
      ...[...document.querySelectorAll('fieldset > legend')].filter(l => visible(l) && !own(l)).map(l => ({el: l.parentElement, name: textOf(l), kind: 'grupo de opciones'}))];
    const words = q.split(' ');
    return pool.map(item => {
      const n = normalize(item.name);
      const score = n === q ? 3 : n.startsWith(q) ? 2 : words.every(w => n.includes(w)) ? 1 : 0;
      return {...item, score};
    }).filter(i => i.score && i.name).sort((a, b) => b.score - a.score).slice(0, 8);
  }
  const PROCEED_BTN = /^(continuar|siguiente|confirmar|reservar|agendar|solicitar|enviar)\b/i;
  const fieldsOf = form => [...form.querySelectorAll(FIELD)].filter(visible);
  const submitButtonOf = form => {
    if (!form) return null;
    const native = [...form.querySelectorAll('button:not([type="button"]):not([type="reset"]),input[type="submit"]')].find(visible);
    if (native) return native;
    return [...form.querySelectorAll('button,input[type="button"]')].find(b => visible(b) && PROCEED_BTN.test(nameOf(b))) || null;
  };
  const submitOf = form => { const b = submitButtonOf(form); return b ? nameOf(b) || 'Enviar' : null; };
  function looseSubmit(loose) {
    const scope = loose[0]?.closest('main,section,article') || document.body;
    return [...scope.querySelectorAll('button,input[type="submit"],input[type="button"]')].find(b => visible(b) && !b.closest('[role="search"]') && PROCEED_BTN.test(nameOf(b))) || null;
  }
  function headingFor(node) {
    const inside = node.querySelectorAll ? [...node.querySelectorAll('h1,h2,h3,h4,[role="heading"]')].find(visible) : null;
    if (inside) return textOf(inside);
    const legend = node.querySelectorAll ? [...node.querySelectorAll('legend')].find(visible) : null;
    let before = legend ? textOf(legend) : '';
    for (const h of document.querySelectorAll('h1,h2,h3,h4,[role="heading"]')) {
      if (!(h.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING)) break;
      if (visible(h)) before = textOf(h);
    }
    return before;
  }
  // Each visible form is a candidate; fields outside any form are one more. Names come from the page structure.
  function formCandidates() {
    const list = [...document.querySelectorAll('form')].filter(f => !own(f) && fieldsOf(f).length).map(form => {
      const fields = fieldsOf(form);
      const isSearch = form.matches('[role="search"]') || !!form.closest('[role="search"]') || (fields.length === 1 && fields[0].matches('input[type="search"]'));
      const ownName = clip(form.getAttribute('aria-label') || (form.getAttribute('aria-labelledby') || '').split(/\s+/).map(id => id && document.getElementById(id)).filter(Boolean).map(textOf).join(' ') || form.getAttribute('title') || '');
      return {form, search: isSearch, name: ownName || (isSearch ? labelOf(fields[0]) : headingFor(form)), fields: fields.length, submit: submitOf(form)};
    });
    const loose = [...document.querySelectorAll(FIELD)].filter(el => visible(el) && !el.closest('form'));
    if (loose.length) {
      const btn = looseSubmit(loose);
      const isSearch = loose.every(f => f.matches('input[type="search"],input[name="q"],input[name="loc"]')) && !btn;
      const h1 = [...document.querySelectorAll('h1,h2')].find(visible);
      list.push({form: null, loose, search: isSearch, name: (h1 && textOf(h1)) || headingFor(loose[0]) || 'campos fuera de un formulario', fields: loose.length, submit: btn ? nameOf(btn) : null});
    }
    return list;
  }
  const formTitle = c => c.name ? `«${c.name.replace(/\s*\*\s*$/, '')}»` : 'este formulario';
  const describeForm = c => `${c.search ? 'Buscador' : 'Formulario'}${c.name ? ` «${c.name}»` : ''} · ${c.fields} campo(s)${c.submit ? ` · botón «${c.submit}»` : ''}`;
  function radioKey(el) {
    if (!el.matches('input[type="radio"]')) return null;
    if (el.name) return 'name:' + el.name;
    const box = el.closest('fieldset,[role="radiogroup"]');
    if (box) return box;
    // Nameless radio buttons: the nearest ancestor holding more than one of them is their choice group.
    let n = el.parentElement;
    while (n && n !== document.body && n.querySelectorAll('input[type="radio"]').length < 2) n = n.parentElement;
    return n && n !== document.body ? n : el.parentElement;
  }
  function requiredMark(el, heading) {
    if (el.required || el.getAttribute('aria-required') === 'true') return true;
    const lbl = labelOf(el);
    return /\*\s*$|\(obligatorio\)/i.test(lbl) || /\*\s*$|\(obligatorio\)/i.test(heading || '');
  }
  function formSteps(candidate, sensitive) {
    const form = candidate.form;
    const fields = form ? fieldsOf(form) : candidate.loose.filter(visible);
    const seen = new Set();
    const steps = [];
    for (const el of fields) {
      const rKey = radioKey(el);
      // A group of radio buttons is one decision, represented by its first available option.
      if (rKey) {
        if (seen.has(rKey)) continue;
        const group = fields.filter(r => radioKey(r) === rKey);
        if (el.disabled && group.some(r => r !== el && !r.disabled)) continue;
        seen.add(rKey);
        const h = clip(el.closest('fieldset')?.querySelector('legend')?.innerText || headingFor(el) || '');
        const req = group.some(r => r.required || r.getAttribute('aria-required') === 'true') ||
          el.closest('[role="radiogroup"]')?.getAttribute('aria-required') === 'true' ||
          /\*\s*$|\(obligatorio\)/i.test(h);
        steps.push({el, name: h.replace(/\s*\*\s*$/, '') || labelOf(el), kind: kindOf(el), required: req,
          invalid: group.some(r => r.getAttribute('aria-invalid') === 'true') || (el.willValidate && el.validity && !el.validity.valid && el.matches(':user-invalid')),
          sensitive: sensitive(el)});
        continue;
      }
      const nearH = !form ? headingFor(el) : '';
      const rawName = labelOf(el) || nearH;
      const ownReq = el.required || el.getAttribute('aria-required') === 'true' || /\*\s*$|\(obligatorio\)/i.test(labelOf(el));
      const req = requiredMark(el, nearH);
      steps.push({el, name: rawName.replace(/\s*\*\s*$/, ''),
        // A checkbox under a required section heading is one way to answer that section, not required by itself.
        section: req && !ownReq && el.matches('input[type="checkbox"]') ? clip(nearH.replace(/\s*\*\s*$/, ''), 60) : '',
        kind: kindOf(el), required: req,
        invalid: el.getAttribute('aria-invalid') === 'true' || (el.willValidate && el.validity && !el.validity.valid && el.matches(':user-invalid')),
        sensitive: sensitive(el)});
    }
    return {steps, submit: form ? submitOf(form) : candidate.submit || null};
  }

  globalThis.NavegaAssist = {pageMap, search, formCandidates, formSteps, nameOf, HELP_LABELS, INDICATOR_TEXT};

  globalThis.NavegaAssist.attach = function (root, host, {signal, observation, status, onChange}) {
    const Profile = globalThis.NavegaProfile, Predictor = globalThis.NavegaPredictor, model = globalThis.NavegaModelData, Intent = globalThis.NavegaIntent;
    const sensitive = globalThis.NavegaObservation.sensitive;
    const mark = 'data-navega-focus';
    const style = document.createElement('style');
    style.setAttribute('data-navega-own', '');
    document.head.append(style);
    let profile = Profile.empty(), stored = false, lastRaw = null, highlighted = null, steps = null, stepIndex = 0;
    let lastForm = null, guided = null, offerVisible = false, lastHelp = null, speaking = false, suspended = false, intent = null;
    const connected = typeof chrome !== 'undefined' && !!chrome.runtime?.sendMessage;
    const box = document.createElement('div');
    box.id = 'assist-box';
    box.innerHTML = `<div id="guide-bar" class="row" hidden><button id="guide-pause" class="secondary">Pausar guía</button><button id="guide-exit" class="secondary">Salir de la guía</button><button id="guide-more" class="secondary">Más ayudas</button></div>
      <div id="offer" class="offer" role="region" aria-label="Sugerencia de ayuda" hidden>
        <p id="offer-text"><strong>¿Querés una ayuda?</strong> Notamos algunas señales de que esta parte puede estar costando. Puede ser normal; vos decidís.</p>
        <button id="offer-yes">Sí, ayudame</button>
        <button id="offer-no" class="secondary">Ahora no</button>
        <button id="offer-never" class="secondary">No ofrecer más en esta pestaña</button>
        <details><summary>¿Por qué veo esto?</summary><p id="offer-why"></p></details>
      </div>
      <button id="need-help">Necesito ayuda</button>
      <div id="intent" class="intent" role="region" aria-label="Tu objetivo">
        <div id="intent-ask">
          <label for="intent-q" class="field-label">¿Qué querés hacer en esta página?</label>
          <div class="row"><input id="intent-q" type="search" autocomplete="off" placeholder="Ej.: quiero sacar un turno"><button id="intent-set">Listo</button></div>
          <button id="intent-turno" class="secondary">Quiero sacar un turno</button>
        </div>
        <div id="intent-out" hidden>
          <p id="intent-now"></p>
          <p id="intent-step" role="status"></p>
          <button id="intent-next">Siguiente paso</button>
          <div id="intent-filter-wrap" hidden><label for="intent-filter" class="field-label">Filtrar estas opciones (escribí parte del trámite u organismo)</label><input id="intent-filter" type="search" autocomplete="off"><p id="intent-count"></p></div>
          <p id="intent-limit"></p>
          <div id="intent-options" role="list"></div>
          <p class="note">NAVEGA-IA resalta y explica. No pulsa por vos, no completa datos personales y no confirma solicitudes.</p>
          <button id="intent-change" class="secondary">Cambiar objetivo</button>
        </div>
      </div>
      <div id="choices" hidden><p id="choices-text">Ayudas sugeridas:</p><div id="choice-list"></div><button id="all-helps" class="secondary">Ver todas las ayudas</button></div>
      <div id="feedback" class="feedback" hidden><p id="feedback-text">¿Te sirvió esta ayuda?</p><div class="row"><button id="useful-yes" class="secondary">Sí</button><button id="useful-no" class="secondary">No</button></div></div>
      <details id="tools"><summary>Ayudas para esta pantalla</summary>
        <button id="h-summary">${HELP_LABELS.summary}</button>
        <div id="summary-out" hidden></div>
        <label for="search-q" class="field-label">Buscar un botón, enlace, campo o título</label>
        <div class="row"><input id="search-q" type="search" autocomplete="off"><button id="h-search">Buscar</button></div>
        <div id="search-out" role="list"></div>
        <button id="h-form">${HELP_LABELS.form_steps}</button>
        <div id="form-choose" hidden><p>Hay varios formularios en esta pantalla. ¿Con cuál querés ayuda?</p><div id="form-options" role="list"></div></div>
        <div id="form-out" hidden><p id="form-which"></p><p id="form-step" role="status"></p><div class="row"><button id="form-prev" class="secondary">Anterior</button><button id="form-go">Ir al campo</button><button id="form-next" class="secondary">Siguiente</button></div><button id="form-change" class="secondary">Elegir otro formulario</button></div>
        <button id="h-read">${HELP_LABELS.read}</button>
        <fieldset><legend>Adaptaciones reversibles</legend>
          <label class="check"><input type="checkbox" id="a-text"> Texto más grande</label>
          <label class="check"><input type="checkbox" id="a-contrast"> Más contraste</label>
          <label class="check"><input type="checkbox" id="a-controls"> Controles más grandes</label>
          <label class="check"><input type="checkbox" id="a-spacing"> Más espacio entre líneas</label>
          <label class="check"><input type="checkbox" id="a-motion"> Reducir animaciones</label>
        </fieldset>
      </details>
      <details id="profile"><summary>Mi perfil de ayudas</summary>
        <p>Guarda solo tus preferencias y qué ayudas te sirvieron. No guarda sitios visitados, contenido de páginas ni datos de salud, y no diagnostica.</p>
        <label class="check"><input type="checkbox" id="p-consent"> Guardar mi perfil en este navegador</label>
        <label for="p-offers" class="field-label">Sugerencias automáticas</label>
        <select id="p-offers"><option value="auto">Ofrecer ayuda cuando haya señales (con medición activa)</option><option value="manual">Solo cuando yo la pida</option></select>
        <p id="p-summary" role="status"></p>
        <button id="p-export" class="secondary">Descargar mi perfil</button>
        <button id="p-erase" class="secondary">Borrar mi perfil</button>
      </details>`;
    const body = root.getElementById('body');
    body.prepend(box);
    const get = id => box.querySelector('#' + id);
    function profileRequest(action, extra = {}) { return chrome.runtime.sendMessage({channel: 'navega-profile', action, ...extra}); }
    function assistRequest(action, extra = {}) { return chrome.runtime.sendMessage({channel: 'navega-assist', action, ...extra}).catch(() => null); }
    function adopt(r) { if (r?.ok && Profile.valid(r.profile)) { profile = r.profile; return true; } return false; }
    function update(event) {
      profile = Profile.apply(profile, event); renderProfile();
      if (stored && connected) profileRequest('apply', {event}).then(r => {
        if (adopt(r)) renderProfile(); else get('p-summary').textContent = 'No se pudo guardar el perfil.';
      }, () => {});
    }
    function renderProfile() {
      get('p-consent').checked = stored;
      get('p-offers').value = profile.preferences.offers;
      const used = Profile.HELPS.filter(h => profile.helps[h].accepted).map(h => `${HELP_LABELS[h]}: usada ${profile.helps[h].accepted}, útil ${profile.helps[h].useful}, no útil ${profile.helps[h].not_useful}`);
      get('p-summary').textContent = `${stored ? 'Perfil guardado en este navegador.' : 'Perfil solo para esta página (no se guarda).'} Sugerencias: ${profile.offers.shown} mostradas, ${profile.offers.accepted} aceptadas, ${profile.offers.rejected} rechazadas. Ajuste de sensibilidad: ${profile.threshold_adjustment >= 0 ? '+' : ''}${profile.threshold_adjustment.toFixed(2)}. ${used.join('; ')}`;
    }
    // --- visual adaptations, all in one removable stylesheet ---
    function paintAdaptations() {
      // After «Restaurar cambios» the saved preferences stay in the profile but are not applied on this page.
      const p = suspended ? Profile.empty().preferences : profile.preferences, css = [];
      const not = ':not([data-navega-own])';
      if (p.text_scale > 1) css.push(`html{zoom:${p.text_scale}!important}`);
      if (p.contrast) css.push(`body *${not}{background-color:#fff!important;color:#000!important;border-color:#000!important;text-shadow:none!important}body a${not},body a${not} *{color:#0030b0!important;text-decoration:underline!important}body{background:#fff!important}`);
      if (p.large_controls) css.push(`body :is(button,input,select,textarea,[role="button"],summary)${not}{min-height:44px!important;min-width:44px!important;font-size:max(1em,18px)!important;padding:8px 12px!important}body a[href]${not}{display:inline-block;min-height:44px!important;padding:8px 4px!important;font-size:max(1em,18px)!important}`);
      if (p.spacing) css.push(`body :is(p,li,td,th,label,span,a,dd,dt)${not}{line-height:1.8!important;letter-spacing:.03em!important;word-spacing:.12em!important}`);
      if (p.reduce_motion) css.push(`*,*::before,*::after{animation:none!important;transition:none!important;scroll-behavior:auto!important}`);
      css.push(`[${mark}]{outline:4px solid #ad5100!important;outline-offset:3px!important;box-shadow:0 0 0 8px #ffd68a!important;}`);
      style.textContent = css.join('\n');
      get('a-text').checked = p.text_scale > 1; get('a-contrast').checked = p.contrast; get('a-controls').checked = p.large_controls;
      get('a-spacing').checked = p.spacing; get('a-motion').checked = p.reduce_motion;
      onChange?.();
    }
    function adapt(key, value, help) {
      if (suspended) {
        suspended = false;
        for (const k of ['text_scale', 'contrast', 'large_controls', 'spacing', 'reduce_motion']) update({type: 'preference', key: k, value: Profile.empty().preferences[k]});
      }
      update({type: 'preference', key, value});
      if (help && value && value !== 1) used(help);
      paintAdaptations();
      status(value && value !== 1 ? 'Adaptación aplicada en esta página. «Restaurar cambios» la quita.' : 'Adaptación quitada.');
    }
    function rectOverlaps(a, b) {
      return a.right > b.left && a.left < b.right && a.bottom > b.top && a.top < b.bottom;
    }
    function clippedByScrollAncestor(el, box) {
      for (let p = el.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
        const s = getComputedStyle(p);
        if (/(auto|scroll|overlay)/.test(s.overflowY) && p.scrollHeight > p.clientHeight + 2) {
          const r = p.getBoundingClientRect();
          if (box.top < r.top || box.bottom > r.bottom) return true;
        }
      }
      return false;
    }
    function scrollIntoClearView(el, quiet) {
      let box = el.getBoundingClientRect();
      const clipped = clippedByScrollAncestor(el, box);
      if (clipped) {
        el.scrollIntoView({block: 'nearest', inline: 'nearest', behavior: 'auto'});
        box = el.getBoundingClientRect();
      }
      const panel = host.getBoundingClientRect();
      const covered = panel.width > 0 && panel.height > 0 && rectOverlaps(panel, box);
      const edge = box.top < 24 || box.bottom > innerHeight - 24;
      if (quiet && !clipped && !edge && !covered) return;
      const behavior = profile.preferences.reduce_motion ? 'auto' : 'smooth';
      // When the panel is docked at the bottom and leaves a clear vertical band above it, scroll the field there.
      const freeBottom = panel.height > 0 && panel.top > box.height + 36 ? panel.top - 16 : innerHeight - 24;
      if (box.height <= freeBottom - 16) {
        const targetTop = Math.max(16, Math.min(freeBottom - box.height, Math.round((freeBottom - box.height) / 2)));
        const delta = box.top - targetTop;
        if (Math.abs(delta) > 8) window.scrollBy({top: delta, behavior});
        return;
      }
      el.scrollIntoView({block: 'start', behavior});
    }
    function highlight(el, focus, quiet = false) {
      clearHighlight();
      if (!el?.isConnected) { status('Ese elemento ya no está en la página.'); return; }
      observation?.ignoreFor(1500);
      highlighted = el; el.setAttribute(mark, '');
      scrollIntoClearView(el, quiet);
      // Focus only form fields or controls, never activate them.
      if (focus && el.matches(CONTROL)) el.focus({preventScroll: true});
    }
    function clearHighlight() { highlighted?.removeAttribute(mark); highlighted = null; placeTip(); }
    function used(help) {
      if (!HELP_LABELS[help]) return;
      update({type: 'help_used', help});
      lastHelp = help;
      get('feedback-text').textContent = `¿Te sirvió «${HELP_LABELS[help]}»?`;
      get('feedback').hidden = false;
    }
    function list(container, items, render) {
      container.replaceChildren(...items.map(item => {
        const b = document.createElement('button'); b.className = 'secondary item'; b.setAttribute('role', 'listitem');
        b.textContent = render(item); b.addEventListener('click', () => item.go(), {signal}); return b;
      }));
    }
    function showSummary() {
      const map = pageMap();
      const out = get('summary-out'); out.hidden = false; get('tools').open = true;
      const landmark = ['menú de navegación', 'contenido principal', 'pie de página', 'buscador'].filter((_, i) => map.landmarks[i]);
      const parts = [`Página: ${map.title || 'sin título'}.`,
        map.headings.length ? `Tiene ${map.headings.length} títulos.` : 'No encontramos títulos marcados.',
        `${map.buttons.length} botones, ${map.links.length} enlaces y ${map.fields.length} campos visibles${map.forms ? ` en ${map.forms} formulario(s)` : ''}.`,
        landmark.length ? `Partes: ${landmark.join(', ')}.` : '',
        map.alerts ? `Hay ${map.alerts} aviso(s) o campo(s) marcados con error.` : '',
        map.frames ? `Hay ${map.frames} marco(s) incrustado(s); su contenido puede no ser accesible para NAVEGA-IA.` : ''].filter(Boolean);
      const p = document.createElement('p'); p.textContent = parts.join(' ');
      const heads = document.createElement('div'); heads.setAttribute('role', 'list');
      list(heads, map.headings.slice(0, 8).map(h => ({...h, go: () => { highlight(h.el, false); status('Título resaltado: ' + h.name); }})), h => 'Ir a: ' + h.name);
      const actions = document.createElement('div'); actions.setAttribute('role', 'list');
      list(actions, map.buttons.slice(0, 6).map(el => ({el, name: nameOf(el)})).filter(b => b.name).map(b => ({...b, go: () => { highlight(b.el, false); status('Botón resaltado: ' + b.name + '. NAVEGA-IA no lo pulsa por vos.'); }})), b => 'Ver botón: ' + b.name);
      out.replaceChildren(p, heads, actions);
      used('summary');
      status('Resumen de la pantalla listo. Podés ir a un título.');
      return parts.join(' ');
    }
    function runSearch() {
      const query = get('search-q').value;  // the person's own query in NAVEGA-IA's panel; never stored
      const results = search(pageMap(), query);
      list(get('search-out'), results.map(r => ({...r, go: () => { highlight(r.el, true); status(`Resaltado: ${r.kind} «${r.name}». NAVEGA-IA no lo activa; usalo vos si es lo que buscás.`); }})), r => `${r.kind}: ${r.name}`);
      used('search');
      status(results.length ? `${results.length} resultado(s). Elegí uno para resaltarlo.` : 'Sin resultados con ese texto. Probá otra palabra o usá «Qué hay en esta pantalla».');
    }
    // A choice group is highlighted as a whole, so no option looks chosen or recommended.
    const groupOf = el => {
      if (!el.matches('input[type="radio"]')) return null;
      const box = el.closest('fieldset,[role="radiogroup"]');
      if (box || el.name) return box;
      const k = radioKey(el);
      return typeof k === 'object' ? k : null;
    };
    function showStep() {
      const step = steps.steps[stepIndex];
      const last = stepIndex === steps.steps.length - 1;
      let text = `Paso ${stepIndex + 1} de ${steps.steps.length}: ${step.kind} «${step.name || 'sin etiqueta'}»${step.required ? ' (obligatorio)' : ''}.`;
      if (groupOf(step.el)) text += ' Podés elegir cualquiera de las opciones disponibles; NAVEGA-IA no elige ni recomienda una.';
      if (step.invalid) text += ' El sitio marca este campo con un error; revisá el mensaje junto al campo.';
      if (step.sensitive) text += ' Es un dato sensible: completalo vos. NAVEGA-IA no lo mide ni lo lee.';
      if (last) text += steps.submit ? ` Cuando revises todo, vos decidís si usar «${steps.submit}». NAVEGA-IA no envía formularios.` : ' Revisá todo antes de continuar; NAVEGA-IA no envía formularios.';
      get('form-step').textContent = text;
      get('form-prev').disabled = stepIndex === 0; get('form-next').disabled = last;
      highlight(groupOf(step.el) || step.el, false);
    }
    // The guide follows the form the person last used on the page; with several and none in use, the person chooses.
    const sameForm = (a, b) => !!a && !!b && (a.form ? a.form === b.form : !b.form);
    const inUse = c => c.form ? c.form === lastForm : c.loose.includes(lastForm);
    function startForm() {
      get('tools').open = true;
      const candidates = formCandidates();
      const using = candidates.find(inUse), current = candidates.find(c => sameForm(c, guided));
      if (using) guideForm(using, sameForm(using, guided));
      else if (current) guideForm(current, true);
      else if (candidates.length === 1) guideForm(candidates[0], false);
      else if (candidates.length) chooseForm(candidates);
      else { get('form-out').hidden = get('form-choose').hidden = true; status('No encontramos campos visibles en esta pantalla.'); }
    }
    function chooseForm(candidates) {
      get('form-out').hidden = true; get('form-choose').hidden = false;
      list(get('form-options'), candidates.map(c => ({...c, go: () => { lastForm = c.form || c.loose[0]; guideForm(c, false); }})), describeForm);
      get('form-options').querySelector('button')?.focus();
      status('Elegí el formulario con el que querés ayuda.');
    }
    function guideForm(candidate, keep) {
      const next = formSteps(candidate, sensitive);
      get('form-choose').hidden = true;
      if (!next.steps.length) { get('form-out').hidden = true; status('No encontramos campos visibles en ese formulario.'); return; }
      stepIndex = keep && steps ? Math.min(stepIndex, next.steps.length - 1) : Math.max(0, next.steps.findIndex(s => s.invalid));
      guided = candidate; steps = next;
      get('form-which').textContent = describeForm(candidate);
      get('form-out').hidden = false; showStep(); used('form_steps');
      status(`Guía de: ${describeForm(candidate)}. NAVEGA-IA no completa ni envía nada.`);
    }
    // --- the person's objective: find a pertinent control on this page, highlight it, explain where it leads ---
    function setIntent(code, text) {
      if (!code) {
        // Not a known objective: offer what the page has with those words; nothing is invented.
        const results = search(pageMap(), text || '');
        get('intent-out').hidden = false; get('intent-ask').hidden = true;
        get('intent-now').textContent = 'Todavía no reconocemos ese objetivo.';
        showIntentStep(results.length ? 'Estos elementos de la página contienen esas palabras. Elegí uno para resaltarlo:' : 'No encontramos elementos de la página con esas palabras.', '',
          results.map(r => ({label: `${r.kind}: ${r.name}`, go: () => pointTo(r)})), true);
        return;
      }
      intent = code;
      if (connected) assistRequest('save', {intent});
      intentStep();
    }
    function askIntent() {
      get('intent-ask').hidden = false; get('intent-out').hidden = true;
      get('intent-q').focus();
    }
    let nextTip = '';
    function showIntentStep(text, limit, options, chooser) {
      tipText = highlighted ? nextTip : ''; nextTip = '';
      setGuiding(true);
      // An option that opens a secondary tool also shows it (leaves the reduced panel).
      options = options.map(o => ({...o, go: (...args) => { const result = o.go(...args); if (get('tools').open && !expanded) { expanded = true; setGuiding(guiding); } return result; }}));
      get('intent-step').textContent = text;
      get('intent-limit').textContent = limit;
      get('intent-limit').hidden = !limit;
      list(get('intent-options'), options, o => o.label);
      get('intent-next').hidden = !intent || chooser;
      // Keep the step and its main action in view inside the panel.
      get('intent-step').scrollIntoView?.({block: 'nearest'});
      get(chooser || !intent ? 'intent-step' : 'intent-next').scrollIntoView?.({block: 'nearest'});
      status(text);
    }
    function describeTarget(c) {
      return `${c.kind} «${c.name}»`;
    }
    function pointTo(c, focus = true, quiet = false) {
      highlight(c.el, focus, quiet);
      nextTip = `Usá «${clip(c.name, 60)}»`;
      const d = Intent.destination(c.el, location.href), note = Intent.siteRule(location.href)?.note;
      showIntentStep(`Siguiente paso: usá el ${describeTarget(c)}${c.context ? ` de «${c.context}»` : ''}, que está resaltado. NAVEGA-IA no lo activa por vos.`,
        Intent.explain(d) + (note && d.kind === 'external' ? ' ' + note : ''), [], false);
    }
    // --- what the site shows while it is not ready, so a site's wait is never taken as the person's difficulty ---
    let lastMutation = performance.now(), waitTimer = null, busyCache = {t: -Infinity, value: false};
    const mutations = new MutationObserver(records => {
      if (records.some(r => { const el = r.target.nodeType === 1 ? r.target : r.target.parentElement; return el && !own(el); })) lastMutation = performance.now();
    });
    mutations.observe(document.body, {childList: true, subtree: true});
    signal.addEventListener('abort', () => { mutations.disconnect(); clearTimeout(waitTimer); }, {once: true});
    const WAIT_MS = 15000;
    function siteState() {
      const shown = sel => [...document.querySelectorAll(sel)].filter(visible);
      // A progress bar means loading only while it is indeterminate or not yet full (step indicators can stay at 100 %).
      const pending = bar => !bar.hasAttribute('aria-valuenow') || Number(bar.getAttribute('aria-valuenow')) < Number(bar.getAttribute('aria-valuemax') || 100);
      if (shown('[aria-busy="true"]').length || shown('[role="progressbar"],progress').some(pending)) return 'loading';
      // Full-page loading screens («Cargando información…») show little visible text (scripts are not counted).
      const text = document.body.innerText || '';
      if (text.length < 600 && Intent.LOADING.test(text)) return 'loading';
      const leaves = shown('[role="alert"],[role="status"],td,li,p,h1,h2,h3,div:not(:has(*))').filter(e => e.textContent.length < 300);
      if (leaves.some(e => Intent.ERROR.test(e.textContent))) return 'error';
      if (leaves.some(e => Intent.EMPTY.test(e.textContent))) return 'empty';
      return null;
    }
    function busy() {
      const t = performance.now();
      if (t - busyCache.t > 1000) {
        busyCache = {t, value: intent && loginPage() ? 'login' : document.readyState === 'loading' || siteState() === 'loading' ? 'loading' : false};
      }
      return busyCache.value;
    }
    const LOGIN_HEADING = /(iniciar sesi[oó]n|ingres[aá] con tu|continuar con tu correo|acceso a tu cuenta|identificaci[oó]n de usuario|autenticaci[oó]n)/i;
    const SSO_CONTROL = /(continuar con (google|apple|facebook)|ingresar con (mi argentina|clave fiscal|afip|cidi|dem))/i;
    function loginPage() {
      if ([...document.querySelectorAll('input[type="password"]')].some(visible)) return true;
      if (Intent.siteRule(location.href)?.login) return true;
      const headings = [...document.querySelectorAll('h1,h2,[role="heading"]')].filter(visible).map(textOf);
      if (headings.some(h => LOGIN_HEADING.test(h))) {
        const hasEmail = [...document.querySelectorAll('input[type="email"]')].some(visible);
        const hasSso = [...document.querySelectorAll('a[href],button')].some(e => visible(e) && SSO_CONTROL.test(nameOf(e)));
        if (hasEmail || hasSso) return true;
      }
      return false;
    }
    // Several controls with the same name (one «Sacar turno» per row): the person chooses which one, by the row they belong to.
    const rowOf = el => el.closest('tr,li,article,[role="row"],[role="listitem"]') || el.parentElement;
    const rowText = c => (rowOf(c.el)?.innerText || '').replace(c.name, ' ').replace(/\s+/g, ' ').trim();
    let choiceItems = [];
    function siteFilters(el) {
      let scope = rowOf(el);
      for (let i = 0; i < 4 && scope?.parentElement; i++) scope = scope.parentElement;
      return [...(scope?.querySelectorAll('input[type="search"],select') || [])].filter(f => visible(f) && !f.closest('[role="search"]'))
        .map(f => ({el: f, name: labelOf(f) || nameOf(f), kind: kindOf(f)})).filter(f => f.name);
    }
    function renderChoices() {
      const q = Intent.normalize(get('intent-filter').value);  // typed in the panel; never stored
      // Filter on the whole row text; only the label shown is shortened.
      const matching = choiceItems.filter(c => !q || Intent.normalize(c.full).includes(q));
      get('intent-count').textContent = `${matching.length} de ${choiceItems.length} opciones visibles en esta pantalla.`;
      const filters = siteFilters(choiceItems[0].el).map(f => ({label: `Usar el filtro del sitio: ${f.kind} «${f.name}»`, go: () => {
        highlight(f.el, true); get('intent-filter-wrap').hidden = true;
        showIntentStep(`Usá el ${f.kind} «${f.name}» del sitio, que está resaltado, para buscar tu trámite. Después tocá «Siguiente paso».`, 'NAVEGA-IA no escribe ni elige por vos.', [], false);
      }}));
      list(get('intent-options'), [...matching.slice(0, 8).map(c => ({label: c.context || c.name, go: () => { get('intent-filter-wrap').hidden = true; pointTo(c); }})), ...filters], o => o.label);
    }
    function chooseAmong(top) {
      clearHighlight();
      choiceItems = top.map(c => { const full = rowText(c); return {...c, full, context: clip(full, 140)}; });
      showIntentStep(`Hay ${choiceItems.length} opciones «${top[0].name}» en esta pantalla, una por trámite. ¿Cuál necesitás? Elegila vos: NAVEGA-IA no decide el trámite.`,
        'Si tu trámite no aparece, usá el filtro o el buscador del sitio.', [], true);
      get('intent-filter-wrap').hidden = false; get('intent-filter').value = '';
      renderChoices();
    }
    function relatedForm() {
      const forms = formCandidates().filter(c => !c.search);
      const mentions = c => Intent.score(intent, c.name) > 0 || formSteps(c, sensitive).steps.some(s => Intent.score(intent, s.name) > 0) || (c.submit && Intent.score(intent, c.submit) > 0);
      const withSubmit = c => !c.form && !!c.submit && formSteps(c, sensitive).steps.some(s => s.required);
      return forms.find(c => mentions(c)) || forms.find(inUse) || forms.find(withSubmit) || null;
    }
    // Whether a required field has an answer, without storing or sending what it holds: the browser's validity flag
    // for native required fields, the checked state for choices, and for fields marked only with aria-required,
    // whether the person edited them in this page AND the field is currently non-empty.
    const edited = new WeakSet();
    function hasContent(el) {
      if (el.matches('select')) return el.value !== '';
      if (el.matches('input[type="password"]')) return el.value.length > 0;
      if (typeof el.value === 'string') return el.value.trim().length > 0;
      return Boolean(el.textContent && el.textContent.trim().length > 0);
    }
    const radios = (el, form) => {
      const k = radioKey(el);
      return (form.form ? fieldsOf(form.form) : form.loose).filter(r => radioKey(r) === k);
    };
    function answered(step, form) {
      const el = step.el;
      if (el.matches('input[type="radio"]')) {
        const group = radios(el, form);
        return group.some(r => r.required) ? !el.validity.valueMissing : group.some(r => r.checked);
      }
      if (el.matches('input[type="checkbox"]')) return el.required ? !el.validity.valueMissing : el.checked;
      // Text alone is not an answer: the browser's own checks (format, length, pattern) and the site's error mark count too.
      if (el.getAttribute('aria-invalid') === 'true') return false;
      if (el.required) return el.validity.valid;
      return edited.has(el) && hasContent(el) && (!el.willValidate || el.validity.valid);
    }
    const markEdited = event => {
      if (!event.isTrusted || event.composedPath().includes(host) || !event.target?.matches?.(FIELD)) return;
      if (hasContent(event.target)) edited.add(event.target);
      else edited.delete(event.target);
    };
    document.addEventListener('input', markEdited, {capture: true, signal});
    document.addEventListener('change', markEdited, {capture: true, signal});
    // --- one step at a time: a short instruction next to the highlighted element, updated from the page's real state ---
    let guiding = false, paused = false, expanded = false, tipText = '', recompute = null, autoMoves = 0;
    const tipHost = document.createElement('div');
    tipHost.setAttribute('data-navega-own', '');
    tipHost.setAttribute('data-navega-tip', '');
    tipHost.style.cssText = 'all:initial!important;position:fixed!important;left:0!important;top:0!important;z-index:2147483646!important;pointer-events:none!important;';
    const tipRoot = tipHost.attachShadow({mode: 'open'});
    tipRoot.innerHTML = '<style>.tip{position:fixed;max-width:260px;box-sizing:border-box;background:#12574c;color:#fff;font:600 16px/1.35 system-ui;padding:8px 12px;border-radius:10px;box-shadow:0 3px 12px #0004;pointer-events:none}.tip[hidden]{display:none}</style><div class="tip" id="tip" role="status" aria-live="polite" hidden></div>';
    document.body.append(tipHost);
    const tip = tipRoot.getElementById('tip');
    function errorRectsOf(el) {
      const ids = [el.getAttribute('aria-errormessage'), el.getAttribute('aria-describedby')].filter(Boolean).join(' ').split(/\s+/);
      const linked = ids.map(id => id && document.getElementById(id)).filter(e => e && visible(e));
      const wrap = el.closest?.('fieldset,p,div,section') || el.parentElement;
      const nearby = wrap && wrap !== document.body
        ? [...wrap.querySelectorAll('[role="alert"],.error,.invalid-feedback,.field-error,.form-error,[aria-live="assertive"]')].filter(e => visible(e) && !e.contains(el))
        : [];
      return [...new Set([...linked, ...nearby])].map(e => e.getBoundingClientRect());
    }
    // The instruction never covers the element, its error message, or the panel, and never takes clicks (pointer-events: none).
    function pageCssZoom() {
      const z1 = parseFloat(getComputedStyle(document.documentElement).zoom) || 1;
      const z2 = parseFloat(getComputedStyle(document.body).zoom) || 1;
      return z1 * z2;
    }
    function placeTip() {
      const el = highlighted;
      if (!guiding || paused || !el?.isConnected || !tipText || !visible(el)) { tip.hidden = true; return; }
      const z = pageCssZoom();
      tipHost.style.setProperty('zoom', z !== 1 ? String(1 / z) : '1', 'important');
      host.style.setProperty('zoom', z !== 1 ? String(1 / z) : '1', 'important');
      tip.textContent = tipText; tip.hidden = false;
      const r = el.getBoundingClientRect(), gap = 10;
      const panel = host.getBoundingClientRect();
      const activeParts = partsOf(el);
      const errRects = errorRectsOf(el);
      // Never cover the panel, the active field/group parts, or its validation/error message.
      const mustAvoid = [panel, r, ...activeParts, ...errRects];
      const scope = el.closest('form') || document.body;
      const others = [...scope.querySelectorAll('input:not([type="hidden"]),select,textarea,button,label,legend')].filter(e => visible(e) && e !== el && !el.contains(e)).map(textRect);
      const preferAvoid = [...mustAvoid, ...others];
      const inside = Math.max(...activeParts.map(p => p.right), r.left);
      const fits = ([x, y], w, h) => x >= 4 && y >= 4 && x + w <= innerWidth - 4 && y + h <= innerHeight - 4;
      const clearOf = ([x, y], w, h, list) => list.every(b => x + w <= b.left || x >= b.right || y + h <= b.top || y >= b.bottom);
      let best = null, fallback = null;
      // Try a wide instruction first, then narrower ones; a wide element (a group) can hold it in its own empty space.
      for (const width of [260, 200, 160]) {
        const w = Math.min(width, innerWidth - 16);
        tip.style.width = w + 'px';
        const h = tip.offsetHeight;
        const nearSpots = [
          [r.right + gap, r.top],
          [r.left - gap - w, r.top],
          [inside + gap * 2, r.top + gap],
          [r.left, r.bottom + gap],
          [r.left, r.top - gap - h]
        ];
        const altSpots = [
          [Math.max(4, Math.min(innerWidth - w - 4, r.left)), 8],
          [8, 8],
          [innerWidth - w - 8, 8],
          [8, innerHeight - h - 8],
          [innerWidth - w - 8, innerHeight - h - 8]
        ];
        const s1 = nearSpots.find(s => fits(s, w, h) && clearOf(s, w, h, preferAvoid));
        if (s1) { best = {spot: s1, w}; break; }
        if (!fallback) {
          const s2 = [...nearSpots, ...altSpots].find(s => fits(s, w, h) && clearOf(s, w, h, mustAvoid));
          if (s2) fallback = {spot: s2, w};
        }
      }
      const chosen = best || fallback;
      if (!chosen) {
        // No location fits without covering the panel, the active field, or its error message: keep the instruction in the panel only.
        tip.hidden = true;
        return;
      }
      const [x, y] = chosen.spot, w = chosen.w;
      tip.style.width = w + 'px'; tip.style.left = Math.round(x) + 'px'; tip.style.top = Math.round(y) + 'px';
    }
    // If the docked panel covers a control of the highlighted element, move it, scroll the element clear, or fold the panel.
    let movedFor = null, clearedFor = null;
    // What the person uses in the element: its controls, and the text of its labels (not their empty width).
    function textRect(p) {
      if (!p.matches('label,legend')) return p.getBoundingClientRect();
      const range = document.createRange(); range.selectNodeContents(p); return range.getBoundingClientRect();
    }
    function partsOf(el) {
      if (el.matches(CONTROL)) return [el.getBoundingClientRect()];
      return [...el.querySelectorAll('input,select,textarea,button,a[href],label,legend')].filter(visible).map(textRect);
    }
    function keepClear() {
      const el = highlighted;
      if (!guiding || !el?.isConnected) return;
      const panel = host.getBoundingClientRect(), width = panel.width;
      const mirror = panel.left > innerWidth / 2 ? {left: 12, right: 12 + width} : {left: innerWidth - 12 - width, right: innerWidth - 12};
      const covers = (p, r) => r.right > p.left && r.left < p.right && r.bottom > panel.top && r.top < panel.bottom;
      const rects = partsOf(el);
      if (!rects.some(r => covers(panel, r))) return;
      // 1) Move horizontally if the opposite side leaves every part of the element free.
      if (movedFor !== el && !rects.some(r => covers(mirror, r))) {
        movedFor = el; root.getElementById('move')?.click();
        return;
      }
      // 2) In narrow or zoomed windows where both sides overlap, try scrolling the element into the band above the panel.
      if (clearedFor !== el) {
        clearedFor = el;
        const box = el.getBoundingClientRect();
        if (panel.top > box.height + 36) {
          const targetTop = Math.max(16, Math.round((panel.top - 16 - box.height) / 2));
          window.scrollBy({top: box.top - targetTop, behavior: 'auto'});
          const after = partsOf(el);
          if (!after.some(r => covers(host.getBoundingClientRect(), r))) return;
        }
        // 3) Still covered after scrolling: auto-minimize the panel so the field stays usable.
        const fold = root.getElementById('fold');
        if (fold?.getAttribute('aria-expanded') === 'true') {
          fold.click();
          fold.textContent = 'Mostrar guía';
        }
      }
    }
    const tipTimer = setInterval(() => { keepClear(); placeTip(); }, 300);
    window.addEventListener('scroll', placeTip, {capture: true, passive: true, signal});
    window.addEventListener('resize', placeTip, {signal});
    function setGuiding(on) {
      guiding = on;
      if (!on) { paused = false; tipText = ''; }
      if (!on) expanded = false;
      const b = root.getElementById('body');
      b?.toggleAttribute('data-guiding', on && !expanded);
      b?.toggleAttribute('data-paused', paused);
      get('guide-more').textContent = expanded ? 'Menos ayudas' : 'Más ayudas';
      get('guide-bar').hidden = !on;
      get('guide-pause').textContent = paused ? 'Reanudar guía' : 'Pausar guía';
      placeTip();
    }
    const shortOf = text => clip(text.split(/(?<=\.)\s/)[0], 120);
    // Recompute after the person changes something, or the page changes: no «Siguiente paso» needed after each field.
    function schedule() {
      if (!guiding || paused || !intent) return;
      clearTimeout(recompute);
      recompute = setTimeout(() => { if (guiding && !paused && !signal.aborted) { autoMoves++; intentStep({focus: false, auto: true}); } }, 350);
    }
    // Only reads the page again, so changes dispatched by the site's own scripts count too.
    const pageChange = event => { if (!event.composedPath().includes(host) && !event.composedPath().includes(tipHost)) schedule(); };
    document.addEventListener('change', pageChange, {capture: true, signal});
    document.addEventListener('focusout', pageChange, {capture: true, signal});
    document.addEventListener('input', event => {
      if (event.composedPath().includes(host) || event.composedPath().includes(tipHost)) return;
      const t = event.target;
      if (!t) return;
      if ((t === highlighted || highlighted?.contains?.(t)) && (t.getAttribute?.('aria-invalid') === 'true' || (t.willValidate && !t.validity?.valid))) schedule();
      else if (t.matches?.(FIELD) && !hasContent(t)) schedule();
    }, {capture: true, signal});
    window.addEventListener('popstate', schedule, {signal});
    window.addEventListener('pageshow', schedule, {signal});
    document.addEventListener('invalid', pageChange, {capture: true, signal});
    window.addEventListener('hashchange', schedule, {signal});
    let invalidCount = 0, disabledCount = 0, fieldCount = 0, alertCount = 0, lastHref = location.href;
    const DISABLED = 'button:disabled,input[type="submit"]:disabled,[aria-disabled="true"]';
    const watch = new MutationObserver(() => {
      const now = document.querySelectorAll('[aria-invalid="true"]').length;
      const off = document.querySelectorAll(DISABLED).length;
      const fCount = [...document.querySelectorAll(FIELD)].filter(visible).length;
      const aCount = [...document.querySelectorAll('[role="alert"],.error,.invalid-feedback')].filter(visible).length;
      // The highlighted element disappeared, the URL changed, or fields/errors/disabled states changed.
      if ((highlighted && (!highlighted.isConnected || !visible(highlighted))) || now !== invalidCount || off !== disabledCount || fCount !== fieldCount || aCount !== alertCount || location.href !== lastHref) {
        invalidCount = now; disabledCount = off; fieldCount = fCount; alertCount = aCount; lastHref = location.href;
        schedule();
      }
    });
    watch.observe(document.body, {childList: true, subtree: true, attributes: true, attributeFilter: ['aria-invalid', 'aria-disabled', 'hidden', 'style', 'class', 'disabled']});
    signal.addEventListener('abort', () => { watch.disconnect(); clearInterval(tipTimer); clearTimeout(recompute); tipHost.remove(); }, {once: true});
    // The site's own message for a field: aria-errormessage / aria-describedby, else the browser's validation message.
    function errorText(el) {
      const ids = [el.getAttribute('aria-errormessage'), el.getAttribute('aria-describedby')].filter(Boolean).join(' ').split(/\s+/);
      const own = ids.map(id => id && document.getElementById(id)).filter(e => e && visible(e)).map(textOf).join(' ');
      return clip(own || el.validationMessage || '', 140);
    }
    const TIME_TEXT = /^\d{1,2}:\d{2}$/;
    const BOOKED_CLS = /(booked|occupied|unavailable|disabled|ocupado|no-disponible)/i;
    function timeSlots() {
      const all = [...document.querySelectorAll('button,a[href]')].filter(el => {
        if (own(el) || !visible(el)) return false;
        const t = textOf(el);
        return TIME_TEXT.test(t) || /^\d{1,2}:\d{2}\b/.test(el.getAttribute('aria-label') || '');
      });
      const available = all.filter(el => {
        if (el.matches(':disabled,[aria-disabled="true"]')) return false;
        if (typeof el.className === 'string' && BOOKED_CLS.test(el.className)) return false;
        const st = getComputedStyle(el);
        if (/line-through/.test(st.textDecorationLine || st.textDecoration || '')) return false;
        return true;
      });
      return {all, available};
    }
    const SPECIALTY_FIELD = /(especialidad|profesional|m[eé]dico|prestaci[oó]n)/i;
    function specialtySearch() {
      return [...document.querySelectorAll('input[type="search"],input[type="text"],input:not([type])')].find(el => {
        if (own(el) || !visible(el) || el.matches(':disabled,[readonly]')) return false;
        const cue = [el.getAttribute('placeholder'), el.getAttribute('aria-label'), labelOf(el)].filter(Boolean).join(' ');
        return SPECIALTY_FIELD.test(cue);
      }) || null;
    }
    let lastStepSig = '';
    function intentStep({focus = true, waited = 0, auto = false} = {}) {
      clearTimeout(waitTimer);
      if (!intent) { askIntent(); return; }
      const label = Intent.INTENTS[intent].label;
      get('intent-ask').hidden = true; get('intent-out').hidden = false; get('intent-filter-wrap').hidden = true;
      get('intent-now').textContent = `Tu objetivo: ${label}.`;
      if (loginPage()) {
        clearHighlight();
        const service = Intent.siteRule(location.href)?.login;
        const msg = `Llegaste a una pantalla de inicio de sesión${service ? ` de ${service}` : ''}. Hasta acá acompaña este tramo: iniciar sesión lo hacés vos.`;
        if (auto && lastStepSig === 'login|' + location.href) return;
        lastStepSig = 'login|' + location.href;
        showIntentStep(msg,
          'Observación pausada en esta pantalla: NAVEGA-IA no lee ni guarda tus credenciales. Llegar acá no es tener el turno: cuando ingreses, la guía retoma tu objetivo sin empezar de cero.', [], true);
        used('intent');
        return;
      }
      const form = relatedForm();
      if (form) {
        const {steps: fields, submit} = formSteps(form, sensitive);
        // Read-only or disabled fields are the site's to fill: the person cannot answer them, so they are never the next step.
        // A choice group is unavailable only when all its options are.
        const unavailable = s => s.el.matches('input[type="radio"]') ? radios(s.el, form).every(r => r.matches(':disabled')) : s.el.matches(':disabled,[readonly]');
        const pending = fields.find(s => s.invalid) || fields.find(s => s.required && !unavailable(s) && !answered(s, form));
        const guide = {label: 'Ver todos los campos, uno por uno', go: () => { expanded = true; setGuiding(true); get('tools').open = true; guideForm(form, false); }};
        if (pending) {
          const group = groupOf(pending.el);
          const target = group || pending.el;
          const name = pending.name || 'sin etiqueta';
          const formatError = !pending.invalid && pending.el.willValidate && !pending.el.validity.valid && !pending.el.validity.valueMissing;
          const errMsg = errorText(pending.el);
          const sig = `field|${name}|${pending.invalid ? 1 : 0}|${formatError ? 1 : 0}|${errMsg}`;
          if (auto && highlighted === target && lastStepSig === sig) { placeTip(); return; }
          lastStepSig = sig;
          highlight(target, focus && !group, auto);
          nextTip = pending.invalid || formatError ? `Revisá «${clip(name, 50)}»: el sitio marca un error` : group ? `Elegí una opción de «${clip(name, 50)}»` : pending.section ? `Completá «${pending.section}» o marcá esta opción` : `Completá «${clip(name, 50)}»`;
          let text = pending.invalid || formatError
            ? `En ${formTitle(form)}: Primero corregí «${name}»: ${pending.invalid ? 'el sitio lo marca con un error' : 'el dato no tiene el formato que pide el sitio'}${errMsg ? ` («${errMsg}»)` : ''}.`
            : group
            ? `En ${formTitle(form)}: Siguiente paso: elegí una opción de «${name}»${pending.required ? ' (obligatorio)' : ''}. Podés elegir cualquiera de las opciones disponibles: NAVEGA-IA no elige por vos.`
            : pending.section
            ? `En ${formTitle(form)}: Siguiente paso: completá «${pending.section}» (obligatorio) o, si corresponde, marcá «${name}». Vos elegís.`
            : `En ${formTitle(form)}: Siguiente paso: ${pending.kind} «${name}»${pending.required ? ' (obligatorio)' : ''}.`;
          if (pending.sensitive) text += ' Es un dato sensible: completalo vos.';
          showIntentStep(text, group ? 'La guía sigue sola cuando elegís una opción.' : 'La guía sigue sola cuando pasás al siguiente campo.', [guide], false);
        } else {
          const button = form.form ? submitButtonOf(form.form) : looseSubmit(form.loose);
          if (button?.matches(':disabled,[aria-disabled="true"]')) {
            const sig = `disabled|${submit || ''}`;
            if (auto && lastStepSig === sig) return;
            lastStepSig = sig;
            clearHighlight();
            showIntentStep(`Los campos obligatorios de ${formTitle(form)} ya tienen respuesta, pero el botón «${submit}» todavía no está disponible: el sitio lo tiene desactivado. Revisá si falta algún dato o aviso.`,
              'NAVEGA-IA no puede activarlo ni sabe cuándo el sitio lo habilitará.', [guide], false);
          } else {
            const sig = `ready|${submit || ''}`;
            if (auto && highlighted === (button || null) && lastStepSig === sig) { placeTip(); return; }
            lastStepSig = sig;
            if (button) { highlight(button, false, auto); nextTip = `Revisá tus datos. «${clip(submit, 40)}» lo decidís vos`; }
            showIntentStep(`Los campos obligatorios de ${formTitle(form)} ya tienen respuesta. Revisá tus datos${submit ? ` y, cuando estés de acuerdo, vos decidís si usar «${submit}»` : ''}.`,
              Intent.explain({kind: 'submit'}), [guide], false);
          }
        }
        used('intent');
        return;
      }
      if (intent === 'turno') {
        const {all: allSlots, available: openSlots} = timeSlots();
        if (openSlots.length) {
          const first = openSlots[0];
          const sig = `slots|${openSlots.length}|${textOf(first)}`;
          if (auto && highlighted === first && lastStepSig === sig) { placeTip(); return; }
          lastStepSig = sig;
          highlight(first, false, auto);
          nextTip = 'Elegí fecha y horario disponibles (NAVEGA-IA no elige por vos)';
          showIntentStep('Elegí el profesional, la fecha y el horario que prefieras entre los disponibles.',
            'NAVEGA-IA no elige ni reserva por vos: la guía sigue cuando seleccionás un horario.', [], false);
          used('intent');
          return;
        }
        if (allSlots.length) {
          clearHighlight();
          lastStepSig = 'slots-empty';
          showIntentStep('El sitio no muestra horarios disponibles en esta vista (los que figuran están ocupados). No es un error tuyo: probá otro día u otro profesional.',
            'NAVEGA-IA no inventa disponibilidad.', [{label: 'Volver a buscar el paso', go: () => intentStep()}], true);
          used('intent');
          return;
        }
        const spec = specialtySearch();
        if (spec) {
          const sig = `spec|${spec.getAttribute('placeholder') || ''}`;
          if (auto && highlighted === spec && lastStepSig === sig) { placeTip(); return; }
          lastStepSig = sig;
          highlight(spec, focus, auto);
          nextTip = 'Escribí la especialidad que necesitás';
          showIntentStep('Escribí la especialidad o profesional que buscás y elegí una opción de la lista.',
            'Vos elegís la especialidad: la guía sigue cuando avanzás al listado.', [], false);
          used('intent');
          return;
        }
      }
      const here = location.href, seen = new Set();
      const ranked = pageMap().controls.filter(el => !el.matches(FIELD) && !el.closest('[role="search"]'))
        .map(el => ({el, name: nameOf(el), kind: kindOf(el)}))
        .map(c => ({...c, score: Intent.score(intent, c.name), dest: Intent.destination(c.el, here)}))
        .filter(c => c.score > 0 && c.dest.kind !== 'self' && !c.el.matches(':disabled,[aria-disabled="true"]'))
        // Same site first: it keeps the assistance; other sites and WhatsApp come after.
        .sort((a, b) => b.score - a.score || Intent.reach(a.dest) - Intent.reach(b.dest))
        .filter(c => { const k = c.name + '|' + (c.el.getAttribute('href') || ''); if (seen.has(k)) return false; seen.add(k); return true; });
      const top = ranked.filter(c => c.score === ranked[0]?.score);
      if (top.length > 1 && new Set(top.map(c => Intent.normalize(c.name))).size < top.length && new Set(top.map(c => c.el.getAttribute('href') || c.el)).size > 1) {
        chooseAmong(top);
        used('intent');
        return;
      }
      if (ranked.length) {
        pointTo(ranked[0], focus, auto);
        list(get('intent-options'), ranked.slice(1, 5).map(c => ({label: `Otra opción: ${describeTarget(c)}`, go: () => pointTo(c)})), o => o.label);
        used('intent');
        return;
      }
      clearHighlight();
      const state = siteState(), retry = {label: 'Volver a buscar el paso', go: () => intentStep()};
      if (state === 'loading' || (performance.now() - lastMutation < 1500 && waited < WAIT_MS)) {
        if (waited >= WAIT_MS) {
          showIntentStep(`El sitio sigue cargando después de ${WAIT_MS / 1000} s. Puede ser un problema del sitio o de la conexión, no tuyo. Podés esperar y volver a buscar, recargar la página o intentar más tarde.`,
            'Mientras el sitio carga, la medición se suspende: esa espera no cuenta como dificultad.', [retry, {label: HELP_LABELS.summary, go: showSummary}], true);
          return;
        }
        showIntentStep(`La página todavía está cargando. Esperamos un momento (hasta ${WAIT_MS / 1000} s)…`, 'Mientras el sitio carga, la medición se suspende: esa espera no cuenta como dificultad.', [], true);
        waitTimer = setTimeout(() => { if (!signal.aborted && intent && guiding && !paused) intentStep({focus, waited: waited + 1000}); }, 1000);
        return;
      }
      if (state === 'error') {
        showIntentStep('El sitio muestra un error al cargar. No es un problema tuyo. Podés recargar la página o intentar más tarde.', '', [retry, {label: HELP_LABELS.summary, go: showSummary}], true);
        return;
      }
      if (state === 'empty') {
        lastStepSig = 'empty';
        showIntentStep('Esta lista está vacía: el sitio informa que no hay turnos ni opciones disponibles ahora. No es un error tuyo: probá con otro filtro, fecha o intentá más tarde.',
          'NAVEGA-IA no inventa disponibilidad.', [retry, {label: HELP_LABELS.summary, go: showSummary}], true);
        return;
      }
      const options = [{label: HELP_LABELS.summary, go: showSummary}, {label: 'Buscar con otra palabra', go: ACTIONS.search}];
      if (formCandidates().some(c => !c.search)) options.push({label: 'Elegir un formulario de esta pantalla', go: startForm});
      showIntentStep(`No encontramos en esta pantalla un control claro para ${label}. No vamos a adivinar un paso. Podés elegir cómo seguir:`, '', options, true);
    }
    const trackForm = event => {
      if (!event.isTrusted || event.composedPath().includes(host)) return;
      const el = event.target;
      const form = el?.closest?.('form');
      if (form) lastForm = form; else if (el?.matches?.(FIELD)) lastForm = el;
    };
    document.addEventListener('focusin', trackForm, {capture: true, signal});
    document.addEventListener('pointerdown', trackForm, {capture: true, signal});
    function read() {
      if (!globalThis.speechSynthesis || typeof SpeechSynthesisUtterance === 'undefined') { status('Este navegador no ofrece lectura en voz alta aquí.'); return; }
      if (speaking) { speechSynthesis.cancel(); speaking = false; get('h-read').textContent = HELP_LABELS.read; status('Lectura detenida.'); return; }
      const selection = String(globalThis.getSelection?.() || '').trim();
      const text = selection ? clip(selection, 1500) : highlighted ? `${nameOf(highlighted)}` : showSummary();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = document.documentElement.lang || 'es-AR';
      utterance.rate = profile.preferences.voice_rate;
      utterance.onend = utterance.onerror = () => { speaking = false; get('h-read').textContent = HELP_LABELS.read; };
      speechSynthesis.cancel(); speechSynthesis.speak(utterance); speaking = true;
      get('h-read').textContent = 'Detener lectura';
      used('read');
      status(selection ? 'Leyendo el texto seleccionado.' : highlighted ? 'Leyendo el elemento resaltado.' : 'Leyendo el resumen de la pantalla. Seleccioná texto para leer otra parte.');
    }
    const ACTIONS = {summary: showSummary, search: () => { get('tools').open = true; get('search-q').focus(); status('Escribí qué buscás y presioná Buscar.'); },
      form_steps: startForm, read, text_size: () => adapt('text_scale', 1.25, 'text_size'), contrast: () => adapt('contrast', true, 'contrast'),
      large_controls: () => adapt('large_controls', true, 'large_controls')};
    function showChoices(fromOffer) {
      const map = pageMap();
      const ranked = Profile.rank(profile, lastRaw, {forms: map.forms > 0}, 3);
      ranked.forEach(r => update({type: 'help_offered', help: r.help}));
      list(get('choice-list'), ranked.map(r => ({...r, go: () => { get('choices').hidden = true; ACTIONS[r.help](); }})), r => HELP_LABELS[r.help]);
      get('choices-text').textContent = fromOffer ? 'Ayudas sugeridas para lo que está pasando:' : 'Podés empezar por estas ayudas, o elegir un control de la página para agrandarlo:';
      get('choices').hidden = false;
      get('choice-list').querySelector('button')?.focus();
    }
    function hideOffer() { get('offer').hidden = true; offerVisible = false; onChange?.(); }
    function consider(raw, state) {
      lastRaw = raw;
      if (!model || offerVisible || profile.preferences.offers !== 'auto' || !raw || !state) return null;
      const decision = Predictor.decide(model, raw, {...state, adjustment: profile.threshold_adjustment});
      if (!decision.offer) return decision;
      observation?.markOffer();
      offerVisible = true;
      const why = decision.indicators.map(i => INDICATOR_TEXT[i]).join(', ');
      get('offer-why').textContent = `Señales de los últimos 30 segundos: ${why}. Estimación del modelo experimental: ${Math.round(decision.need * 100)}% (umbral ${Math.round(decision.threshold * 100)}%). El modelo fue entrenado con datos sintéticos; no es un diagnóstico.`;
      get('offer-text').innerHTML = intent
        ? `<strong>¿Te ayudo a seguir?</strong> Notamos algunas señales de que ${Intent.INTENTS[intent].label} puede estar costando. Puede ser normal; vos decidís.`
        : '<strong>¿Querés una ayuda?</strong> Notamos algunas señales de que esta parte puede estar costando. Puede ser normal; vos decidís.';
      get('offer-yes').textContent = intent ? 'Sí, mostrame el siguiente paso' : 'Sí, ayudame';
      get('offer').hidden = false;
      get('offer').scrollIntoView?.({block: 'nearest'});
      update({type: 'offer_shown'});
      status('Hay una sugerencia de ayuda en el panel.');
      onChange?.(true);
      return decision;
    }
    get('offer-yes').addEventListener('click', () => { hideOffer(); update({type: 'offer_accepted'}); expanded = false; if (intent) intentStep(); else { showChoices(true); askIntent(); } }, {signal});
    get('offer-no').addEventListener('click', () => { hideOffer(); update({type: 'offer_rejected'}); status('Entendido. No volveremos a sugerir por un rato. «Necesito ayuda» sigue disponible.'); }, {signal});
    get('offer-never').addEventListener('click', () => { hideOffer(); update({type: 'offer_rejected'}); observation?.suppressOffers(); status('No se ofrecerá más ayuda automática en esta pestaña. Podés pedirla con «Necesito ayuda».'); }, {signal});
    get('need-help').addEventListener('click', () => { if (intent) { expanded = false; intentStep(); } else { showChoices(false); askIntent(); } }, {signal});
    get('intent-turno').addEventListener('click', () => setIntent('turno'), {signal});
    get('intent-set').addEventListener('click', () => { const text = get('intent-q').value; setIntent(Intent.parse(text), text); }, {signal});  // the text is not stored
    get('intent-q').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); get('intent-set').click(); } }, {signal});
    get('intent-next').addEventListener('click', () => intentStep(), {signal});
    get('guide-pause').addEventListener('click', () => {
      paused = !paused; clearTimeout(waitTimer); setGuiding(true);
      if (paused) status('Guía en pausa. El resaltado se mantiene; tocá «Reanudar guía» para seguir.');
      else intentStep({focus: false});
    }, {signal});
    get('guide-exit').addEventListener('click', () => { clearTimeout(waitTimer); setGuiding(false); clearHighlight(); get('intent-step').textContent = 'Saliste de la guía. Tu objetivo se conserva: «Necesito ayuda» la retoma.'; status('Saliste de la guía.'); }, {signal});
    get('guide-more').addEventListener('click', () => {
      expanded = !expanded; setGuiding(true);
      // Back to the reduced panel: the highlight returns to the current step (the field-by-field guide may have moved it).
      if (!expanded && intent) intentStep({focus: false, auto: true});
    }, {signal});
    get('intent-filter').addEventListener('input', () => { if (choiceItems.length) renderChoices(); }, {signal});
    get('intent-change').addEventListener('click', () => { setGuiding(false); intent = null; clearTimeout(waitTimer); get('intent-q').value = ''; clearHighlight(); if (connected) assistRequest('erase'); askIntent(); status('Indicá tu nuevo objetivo.'); }, {signal});
    get('all-helps').addEventListener('click', () => { get('choices').hidden = true; get('tools').open = true; get('h-summary').focus(); }, {signal});
    get('useful-yes').addEventListener('click', () => { if (lastHelp) update({type: 'help_feedback', help: lastHelp, useful: true}); get('feedback').hidden = true; status('Gracias. Lo tendremos en cuenta para sugerir ayudas.'); }, {signal});
    get('useful-no').addEventListener('click', () => { if (lastHelp) update({type: 'help_feedback', help: lastHelp, useful: false}); get('feedback').hidden = true; status('Gracias. Esa ayuda se sugerirá menos.'); }, {signal});
    get('h-summary').addEventListener('click', showSummary, {signal});
    get('h-search').addEventListener('click', runSearch, {signal});
    get('search-q').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); runSearch(); } }, {signal});
    get('h-form').addEventListener('click', startForm, {signal});
    get('form-change').addEventListener('click', () => {
      const candidates = formCandidates();
      if (candidates.length > 1) chooseForm(candidates); else status('En esta pantalla hay un solo formulario.');
    }, {signal});
    get('form-prev').addEventListener('click', () => { if (stepIndex > 0) { stepIndex--; showStep(); } }, {signal});
    get('form-next').addEventListener('click', () => { if (stepIndex < steps.steps.length - 1) { stepIndex++; showStep(); } }, {signal});
    get('form-go').addEventListener('click', () => { const s = steps?.steps[stepIndex]; if (s) { highlight(s.el, true); status('Campo enfocado. Completalo vos; NAVEGA-IA no escribe por vos.'); } }, {signal});
    get('h-read').addEventListener('click', read, {signal});
    get('a-text').addEventListener('change', e => adapt('text_scale', e.target.checked ? 1.25 : 1, 'text_size'), {signal});
    get('a-contrast').addEventListener('change', e => adapt('contrast', e.target.checked, 'contrast'), {signal});
    get('a-controls').addEventListener('change', e => adapt('large_controls', e.target.checked, 'large_controls'), {signal});
    get('a-spacing').addEventListener('change', e => adapt('spacing', e.target.checked), {signal});
    get('a-motion').addEventListener('change', e => adapt('reduce_motion', e.target.checked), {signal});
    get('p-offers').addEventListener('change', e => { update({type: 'preference', key: 'offers', value: e.target.value}); if (e.target.value === 'manual') hideOffer(); }, {signal});
    get('p-consent').addEventListener('change', e => {
      stored = e.target.checked;
      if (!connected) { renderProfile(); return; }
      if (stored) profileRequest('save', {profile, consent: true}).then(r => { stored = adopt(r); paintAdaptations(); renderProfile(); }, () => { stored = false; renderProfile(); });
      else profileRequest('erase').then(() => { renderProfile(); status('Perfil borrado del navegador. Se usa solo en esta página.'); });
    }, {signal});
    get('p-erase').addEventListener('click', () => {
      profile = Profile.empty(); stored = false; suspended = false; paintAdaptations(); renderProfile();
      if (connected) profileRequest('erase').catch(() => {});
      status('Perfil borrado y adaptaciones quitadas.');
    }, {signal});
    get('p-export').addEventListener('click', () => {
      const url = URL.createObjectURL(new Blob([JSON.stringify(profile, null, 2)], {type: 'application/json'}));
      const a = document.createElement('a'); a.href = url; a.download = 'navega-perfil.json'; root.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, {signal});
    if (connected) {
      profileRequest('load').then(r => {
        if (signal.aborted || !r?.ok || !r.profile) return;
        profile = r.profile; stored = true; paintAdaptations(); renderProfile();
        const applied = ['text_scale', 'contrast', 'large_controls', 'spacing', 'reduce_motion'].some(k => profile.preferences[k] && profile.preferences[k] !== 1);
        if (applied) status('Se aplicaron tus adaptaciones guardadas. «Restaurar cambios» las quita en esta página.');
      }, () => {});
    }
    function syncIntent() {
      if (!connected) return;
      assistRequest('load').then(r => {
        if (signal.aborted || !r?.ok || !r.intent || !Intent.INTENTS[r.intent] || intent === r.intent) return;
        intent = r.intent;
        intentStep({focus: false});
        status(`Seguís con tu objetivo: ${Intent.INTENTS[intent].label}. ${get('intent-step').textContent}`);
      });
    }
    syncIntent();
    signal.addEventListener('abort', () => { clearHighlight(); style.remove(); if (speaking) speechSynthesis.cancel(); if (connected) assistRequest('erase'); }, {once: true});
    paintAdaptations(); renderProfile();
    return {
      consider, busy, syncIntent,
      offerVisible: () => offerVisible,
      // Restore page appearance in this page without deleting the saved profile.
      restore() {
        clearHighlight(); steps = guided = null; get('form-out').hidden = get('form-choose').hidden = true;
        suspended = true; paintAdaptations();
      }
    };
  };
})();
