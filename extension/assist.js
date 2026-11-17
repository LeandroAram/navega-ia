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
  const fieldsOf = form => [...form.querySelectorAll(FIELD)].filter(visible);
  const submitOf = form => { const b = [...form.querySelectorAll('button:not([type="button"]):not([type="reset"]),input[type="submit"]')].find(visible); return b ? nameOf(b) || 'Enviar' : null; };
  function headingFor(form) {
    const inside = [...form.querySelectorAll('h1,h2,h3,h4,[role="heading"]')].find(visible);
    if (inside) return textOf(inside);
    const legend = [...form.querySelectorAll('legend')].find(visible);
    let before = legend ? textOf(legend) : '';
    for (const h of document.querySelectorAll('h1,h2,h3,h4,[role="heading"]')) {
      if (!(h.compareDocumentPosition(form) & Node.DOCUMENT_POSITION_FOLLOWING)) break;
      if (visible(h)) before = textOf(h);
    }
    return before;
  }
  // Each visible form is a candidate; fields outside any form are one more. Names come from the page structure.
  function formCandidates() {
    const list = [...document.querySelectorAll('form')].filter(f => !own(f) && fieldsOf(f).length).map(form => {
      const fields = fieldsOf(form);
      const isSearch = form.matches('[role="search"]') || !!form.closest('[role="search"]') || (fields.length === 1 && fields[0].matches('input[type="search"]'));
      const own = clip(form.getAttribute('aria-label') || (form.getAttribute('aria-labelledby') || '').split(/\s+/).map(id => id && document.getElementById(id)).filter(Boolean).map(textOf).join(' ') || form.getAttribute('title') || '');
      return {form, search: isSearch, name: own || (isSearch ? labelOf(fields[0]) : headingFor(form)), fields: fields.length, submit: submitOf(form)};
    });
    const loose = [...document.querySelectorAll(FIELD)].filter(el => visible(el) && !el.closest('form'));
    if (loose.length) list.push({form: null, loose, search: false, name: 'campos fuera de un formulario', fields: loose.length, submit: null});
    return list;
  }
  const describeForm = c => `${c.search ? 'Buscador' : 'Formulario'}${c.name ? ` «${c.name}»` : ''} · ${c.fields} campo(s)${c.submit ? ` · botón «${c.submit}»` : ''}`;
  function formSteps(candidate, sensitive) {
    const form = candidate.form;
    const fields = form ? fieldsOf(form) : candidate.loose.filter(visible);
    const seen = new Set();
    const steps = [];
    for (const el of fields) {
      // A group of radio buttons is one decision.
      if (el.matches('input[type="radio"]') && el.name) { if (seen.has(el.name)) continue; seen.add(el.name); }
      steps.push({el, name: el.matches('input[type="radio"]') ? clip(el.closest('fieldset')?.querySelector('legend')?.innerText || labelOf(el)) : labelOf(el),
        kind: kindOf(el), required: el.required || el.getAttribute('aria-required') === 'true',
        invalid: el.getAttribute('aria-invalid') === 'true' || (el.willValidate && el.validity && !el.validity.valid && el.matches(':user-invalid')),
        sensitive: sensitive(el)});
    }
    return {steps, submit: form ? submitOf(form) : null};
  }

  globalThis.NavegaAssist = {pageMap, search, formCandidates, formSteps, nameOf, HELP_LABELS, INDICATOR_TEXT};

  globalThis.NavegaAssist.attach = function (root, host, {signal, observation, status, onChange}) {
    const Profile = globalThis.NavegaProfile, Predictor = globalThis.NavegaPredictor, model = globalThis.NavegaModelData;
    const sensitive = globalThis.NavegaObservation.sensitive;
    const mark = 'data-navega-focus';
    const style = document.createElement('style');
    style.setAttribute('data-navega-own', '');
    document.head.append(style);
    let profile = Profile.empty(), stored = false, lastRaw = null, highlighted = null, steps = null, stepIndex = 0;
    let lastForm = null, guided = null, offerVisible = false, lastHelp = null, speaking = false, suspended = false;
    const connected = typeof chrome !== 'undefined' && !!chrome.runtime?.sendMessage;
    const box = document.createElement('div');
    box.innerHTML = `<div id="offer" class="offer" role="region" aria-label="Sugerencia de ayuda" hidden>
        <p id="offer-text"><strong>¿Querés una ayuda?</strong> Notamos algunas señales de que esta parte puede estar costando. Puede ser normal; vos decidís.</p>
        <button id="offer-yes">Sí, mostrame opciones</button>
        <button id="offer-no" class="secondary">Ahora no</button>
        <button id="offer-never" class="secondary">No ofrecer más en esta pestaña</button>
        <details><summary>¿Por qué veo esto?</summary><p id="offer-why"></p></details>
      </div>
      <button id="need-help">Necesito ayuda</button>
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
    function highlight(el, focus) {
      clearHighlight();
      if (!el?.isConnected) { status('Ese elemento ya no está en la página.'); return; }
      observation?.ignoreFor(1500);
      highlighted = el; el.setAttribute(mark, '');
      el.scrollIntoView({block: 'center', behavior: profile.preferences.reduce_motion ? 'auto' : 'smooth'});
      // Focus only form fields or controls, never activate them.
      if (focus && el.matches(CONTROL)) el.focus({preventScroll: true});
    }
    function clearHighlight() { highlighted?.removeAttribute(mark); highlighted = null; }
    function used(help) {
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
    function showStep() {
      const step = steps.steps[stepIndex];
      const last = stepIndex === steps.steps.length - 1;
      let text = `Paso ${stepIndex + 1} de ${steps.steps.length}: ${step.kind} «${step.name || 'sin etiqueta'}»${step.required ? ' (obligatorio)' : ''}.`;
      if (step.invalid) text += ' El sitio marca este campo con un error; revisá el mensaje junto al campo.';
      if (step.sensitive) text += ' Es un dato sensible: completalo vos. NAVEGA-IA no lo mide ni lo lee.';
      if (last) text += steps.submit ? ` Cuando revises todo, vos decidís si usar «${steps.submit}». NAVEGA-IA no envía formularios.` : ' Revisá todo antes de continuar; NAVEGA-IA no envía formularios.';
      get('form-step').textContent = text;
      get('form-prev').disabled = stepIndex === 0; get('form-next').disabled = last;
      highlight(step.el, false);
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
      get('offer').hidden = false;
      get('offer').scrollIntoView?.({block: 'nearest'});
      update({type: 'offer_shown'});
      status('Hay una sugerencia de ayuda en el panel.');
      onChange?.(true);
      return decision;
    }
    get('offer-yes').addEventListener('click', () => { hideOffer(); update({type: 'offer_accepted'}); showChoices(true); }, {signal});
    get('offer-no').addEventListener('click', () => { hideOffer(); update({type: 'offer_rejected'}); status('Entendido. No volveremos a sugerir por un rato. «Necesito ayuda» sigue disponible.'); }, {signal});
    get('offer-never').addEventListener('click', () => { hideOffer(); update({type: 'offer_rejected'}); observation?.suppressOffers(); status('No se ofrecerá más ayuda automática en esta pestaña. Podés pedirla con «Necesito ayuda».'); }, {signal});
    get('need-help').addEventListener('click', () => showChoices(false), {signal});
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
    signal.addEventListener('abort', () => { clearHighlight(); style.remove(); if (speaking) speechSynthesis.cancel(); }, {once: true});
    paintAdaptations(); renderProfile();
    return {
      consider,
      offerVisible: () => offerVisible,
      // Restore page appearance in this page without deleting the saved profile.
      restore() {
        clearHighlight(); steps = guided = null; get('form-out').hidden = get('form-choose').hidden = true;
        suspended = true; paintAdaptations();
      }
    };
  };
})();
