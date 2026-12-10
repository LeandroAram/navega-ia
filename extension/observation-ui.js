(() => {
  'use strict';
  const CONTROL = 'button,a[href],a[onclick],input:not([type="hidden"]),select,textarea,summary,[role="button"],[role="link"],[role="combobox"],[role="tab"],[role="menuitem"],[role="checkbox"],[role="radio"]';
  const TEXT_ENTRY = 'input:not([type="button"]):not([type="submit"]):not([type="reset"]):not([type="checkbox"]):not([type="radio"]),textarea,select,[contenteditable=""],[contenteditable="true"]';
  // Attributes only, never values: used to stop measuring, not to record anything.
  const SENSITIVE_AUTOCOMPLETE = /(password|one-time-code|cc-|card|security-code)/i;
  const SENSITIVE_NAME = /(pass|clave|contrase|pin\b|cvv|cvc|tarjeta|card|token|cbu|iban|otp)/i;
  function sensitive(el) {
    if (!el || el.nodeType !== 1 || !el.matches?.('input,textarea,[contenteditable]')) return false;
    const type = (el.getAttribute('type') || '').toLowerCase();
    if (type === 'password') return true;
    if (SENSITIVE_AUTOCOMPLETE.test(el.getAttribute('autocomplete') || '')) return true;
    return SENSITIVE_NAME.test([el.getAttribute('name'), el.id, el.getAttribute('aria-label')].filter(Boolean).join(' '));
  }
  globalThis.NavegaObservation.sensitive = sensitive;
  globalThis.NavegaObservation.attach = function (root, host, {signal, isPicking, isBusy = () => false, onTick = () => {}}) {
    const section = document.createElement('details');
    section.innerHTML = `<summary>Medir una sesión de prueba</summary>
      <p>Contamos acciones sin leer su contenido: clics, reintentos sobre el mismo control, clics sin respuesta visible, ediciones (sin el texto), desplazamientos y cambios de dirección, cambios y vueltas de sección, retrocesos y avisos de validación. Una espera o un reintento no significan dificultad.</p>
      <p>Con la medición activa, un modelo experimental local (entrenado con datos sintéticos) puede sugerirte ayuda; vos decidís. Se pausa sola en contraseñas o datos de pago. Las secciones se comparan con códigos irreversibles, sin guardar rutas ni búsquedas. Todo queda en memoria temporal de esta pestaña y se borra al detener, cerrar la ayuda o la pestaña, salir a otro sitio o reiniciar el navegador o la extensión. Después de iniciar, hacé clic fuera del panel para medir.</p>
      <label class="observation-consent"><input id="obs-consent" type="checkbox"> Acepto medir esta prueba de desarrollo.</label>
      <button id="obs-start" disabled>Iniciar medición</button>
      <p id="obs-storage" role="status"></p>
      <p id="obs-status" role="status">Medición desactivada.</p>
      <div id="obs-metrics" hidden>
        <dl><dt>Tiempo medido</dt><dd id="obs-active">0 s</dd><dt>Sin acción ahora</dt><dd id="obs-gap">0 s</dd><dt>Mayor intervalo sin acción</dt><dd id="obs-longest">0 s</dd><dt>Clics / ediciones / desplazamientos</dt><dd id="obs-counts">0 / 0 / 0</dd><dt>Últimos 30 s: reintentos · sin respuesta · vueltas de sección · retrocesos · avisos de validación · cambios de dirección</dt><dd id="obs-signals">0 · 0 · 0 · 0 · 0 · 0</dd></dl>
        <button id="obs-pause" class="secondary">Pausar medición</button>
        <button id="obs-export" class="secondary">Descargar resumen</button>
        <button id="obs-erase" class="secondary">Detener y borrar medición</button>
        <p>La descarga crea un archivo en tu computadora con contadores, sin códigos de sección. Borrar aquí no elimina archivos ya descargados. Ninguna sugerencia es un diagnóstico.</p>
      </div>`;
    root.getElementById('body').append(section);
    const get = id => section.querySelector('#' + id);
    const tracker = globalThis.NavegaObservation.createTracker();
    let timer = null, lastTick = -Infinity;
    let panelPointer = false, panelFocus = false, sensitiveFocus = false, siteBusy = false, ignoreUntil = -Infinity;
    let lastState = 'idle';
    const connected = typeof chrome !== 'undefined' && !!chrome.runtime?.sendMessage;
    let ready = !connected, departing = false, lastSaved = -Infinity;
    let pendingArrival = false, lastClick = {control: null, time: -Infinity}, lastPointer = -Infinity, mutations = 0, lastInvalid = -Infinity;
    const scrollPositions = new WeakMap();
    const sectionKey = () => globalThis.location ? location.pathname + location.hash : '';
    function request(action, extra = {}) {
      return chrome.runtime.sendMessage({channel: 'navega-observation', action, ...extra});
    }
    function warning() {
      get('obs-storage').textContent = 'No se pudo conservar la sesión. Descargá el resumen antes de navegar y volvé a activar la extensión.';
    }
    function save(force = false) {
      const snapshot = tracker.snapshot();
      if (!connected || !ready || !snapshot || (!force && performance.now() - lastSaved < 1000)) return;
      lastSaved = performance.now();
      request('save', {snapshot}).then(result => { if (!result?.ok) warning(); }, warning);
    }
    function tick() {
      availability();
      if (tracker.isRunning()) { if (pendingArrival) arrived(); else tracker.section(sectionKey()); }
      if (performance.now() - lastTick >= 1000) {
        lastTick = performance.now();
        if (tracker.isRunning()) onTick(tracker.window(), tracker.assistState());
      }
      save();
    }
    function startTimer() { clearTimer(); timer = setInterval(tick, 250); }
    function arrived() {
      // A full navigation inside the same site: count section change and history movement.
      // Measurement can still be unavailable (the reopened panel holds focus): count once it resumes.
      pendingArrival = !tracker.isRunning();
      if (pendingArrival) return;
      tracker.section(sectionKey());
      const nav = globalThis.performance?.getEntriesByType?.('navigation')?.[0];
      if (nav?.type === 'back_forward') tracker.activity('backtracks');
    }
    function restore() {
      if (!connected) return;
      ready = false; tracker.setAvailable(false); render();
      request('load').then(result => {
        if (signal.aborted) return;
        if (!result?.ok) throw new Error('load');
        tracker.erase();
        const restored = result.snapshot && tracker.restore(result.snapshot);
        if (restored) { get('obs-consent').checked = true; section.open = true; startTimer(); } else clearTimer();
        ready = true; departing = false; availability();
        if (restored) { arrived(); render(); save(true); }
      }).catch(() => { if (!signal.aborted) { ready = true; warning(); render(); } });
    }
    function render() {
      const data = tracker.snapshot();
      const state = data?.state || 'idle';
      get('obs-metrics').hidden = !data;
      get('obs-consent').disabled = !!data;
      get('obs-start').hidden = !!data;
      get('obs-start').disabled = !ready || !get('obs-consent').checked;
      const label = state === 'background' && sensitiveFocus ? 'sensitive' : state === 'background' && siteBusy ? (siteBusy === 'login' ? 'login' : 'busy') : state;
      if (label !== lastState) {
        get('obs-status').textContent = {idle: 'Medición desactivada.', running: 'Midiendo esta página.', paused: 'Medición pausada por vos.',
          background: 'Medición suspendida: pestaña sin foco o uso del panel.',
          busy: 'Medición suspendida: el sitio está cargando. Esa espera no cuenta como dificultad.',
          login: 'Pausa automática: inicio de sesión. No medimos ni leemos lo que escribís acá.',
          sensitive: 'Pausa automática: campo sensible (contraseña, código o pago). No medimos mientras lo usás.'}[label];
        lastState = label;
      }
      if (!data) return;
      const raw = tracker.window();
      get('obs-active').textContent = (data.active_ms / 1000).toFixed(1) + ' s';
      get('obs-gap').textContent = (data.current_gap_ms / 1000).toFixed(1) + ' s';
      get('obs-longest').textContent = (data.longest_gap_ms / 1000).toFixed(1) + ' s';
      get('obs-counts').textContent = `${data.counts.clicks} / ${data.counts.edits} / ${data.counts.scroll_groups}`;
      get('obs-signals').textContent = [raw.repeat_clicks, raw.dead_clicks, raw.revisits, raw.backtracks, raw.invalid_events, raw.scroll_reversals].join(' · ');
      get('obs-pause').textContent = state === 'paused' ? 'Reanudar medición' : 'Pausar medición';
    }
    function availability() {
      siteBusy = isBusy();
      tracker.setAvailable(ready && !departing && document.visibilityState === 'visible' && document.hasFocus() && !panelPointer && !panelFocus && !sensitiveFocus && !isPicking() && !siteBusy);
      render();
    }
    function clearTimer() { if (timer !== null) clearInterval(timer); timer = null; }
    function erase() {
      if (connected) request('erase').catch(warning);
      clearTimer(); tracker.erase(); get('obs-consent').checked = false; render();
    }
    const outside = event => event.isTrusted && !event.composedPath().includes(host) && !isPicking();
    function record(kind, direction) { availability(); tracker.activity(kind, direction); render(); save(true); }
    // Handlers never access value, data, key, textContent or field identity beyond sensitivity attributes.
    function click(event) {
      if (!outside(event)) return;
      const target = event.target?.nodeType === 1 ? event.target : event.target?.parentElement;
      const control = target?.closest?.(CONTROL) || null;
      const time = performance.now();
      record('clicks');
      if (control && control === lastClick.control && time - lastClick.time < 2500) tracker.activity('repeat_clicks');
      lastClick = {control, time};
      if (!target || target.closest?.(TEXT_ENTRY) || target.closest?.('label') || globalThis.getSelection?.()?.type === 'Range') return;
      const before = {mutations, key: sectionKey(), focus: document.activeElement, scroll: globalThis.scrollY};
      setTimeout(() => {
        if (signal.aborted || departing) return;
        const reacted = mutations !== before.mutations || sectionKey() !== before.key || document.activeElement !== before.focus || globalThis.scrollY !== before.scroll;
        if (!reacted) { tracker.activity('dead_clicks'); render(); }
      }, 800);
    }
    function scroll(event) {
      if (!outside(event) || performance.now() < ignoreUntil) return;
      const target = event.target?.nodeType === 1 ? event.target : document;
      const position = target === document ? globalThis.scrollY : target.scrollTop;
      let direction = 0;
      if (Number.isFinite(position)) {
        const previous = scrollPositions.get(target);
        if (Number.isFinite(previous) && position !== previous) direction = position > previous ? 1 : -1;
        scrollPositions.set(target, position);
      }
      record('scroll_groups', direction);
    }
    function invalid() {
      if (performance.now() - lastInvalid < 1000) return;
      lastInvalid = performance.now(); tracker.activity('invalid_events'); render();
    }
    get('obs-consent').addEventListener('change', render, {signal});
    get('obs-start').addEventListener('click', () => {
      availability();
      if (!ready) return;
      if (tracker.start(get('obs-consent').checked)) {
        tracker.section(sectionKey(), false);
        startTimer(); render();
        if (connected) {
          ready = false; availability();
          request('start', {consent: true, snapshot: tracker.snapshot()}).then(result => {
            if (signal.aborted) return;
            ready = true;
            if (!result?.ok) { clearTimer(); tracker.erase(); warning(); }
            availability();
          }, () => { ready = true; clearTimer(); tracker.erase(); warning(); render(); });
        }
      }
    }, {signal});
    get('obs-pause').addEventListener('click', () => {
      if (tracker.snapshot()?.state === 'paused') tracker.resume(); else tracker.pause(); render(); save(true);
    }, {signal});
    get('obs-erase').addEventListener('click', erase, {signal});
    get('obs-export').addEventListener('click', () => {
      const data = tracker.snapshot(); if (!data) return;
      const summary = globalThis.NavegaObservation.publicSummary(data, tracker.window());
      const blob = new Blob([JSON.stringify(summary, null, 2)], {type: 'application/json'});
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a'); link.href = url; link.download = 'navega-observacion.json';
      root.append(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      get('obs-status').textContent = 'Descarga solicitada. El archivo es una prueba técnica, no un dataset etiquetado.';
    }, {signal});
    document.addEventListener('pointerdown', () => { lastPointer = performance.now(); }, {capture: true, signal});
    document.addEventListener('click', click, {capture: true, signal});
    document.addEventListener('input', event => { if (outside(event) && !sensitive(event.target)) record('edits'); }, {capture: true, signal});
    document.addEventListener('scroll', scroll, {capture: true, passive: true, signal});
    document.addEventListener('invalid', event => { if (event.isTrusted) invalid(); }, {capture: true, signal});
    document.addEventListener('focusin', event => {
      if (!event.isTrusted || event.composedPath().includes(host)) return;
      const wasSensitive = sensitiveFocus;
      sensitiveFocus = sensitive(event.target);
      if (sensitiveFocus || wasSensitive) availability();
      if (!sensitiveFocus && performance.now() >= ignoreUntil && performance.now() - lastPointer > 300 && event.target?.matches?.(CONTROL)) record('focus_changes');
    }, {capture: true, signal});
    document.addEventListener('focusout', event => {
      if (sensitiveFocus && sensitive(event.target)) { sensitiveFocus = false; availability(); }
    }, {capture: true, signal});
    window.addEventListener('popstate', () => { if (tracker.isRunning()) { tracker.activity('backtracks'); tracker.section(sectionKey()); render(); } }, {signal});
    if (typeof MutationObserver !== 'undefined') {
      const observer = new MutationObserver(list => {
        for (const m of list) {
          const node = m.target?.nodeType === 1 ? m.target : m.target?.parentElement;
          if (node?.closest?.('[data-navega-own]') || (m.type === 'attributes' && m.attributeName?.startsWith('data-navega'))) continue;
          mutations++;
          if (m.type === 'attributes' && m.attributeName === 'aria-invalid' && m.target.getAttribute('aria-invalid') === 'true') invalid();
        }
      });
      observer.observe(document.documentElement, {subtree: true, childList: true, attributes: true, characterData: true});
      signal.addEventListener('abort', () => observer.disconnect(), {once: true});
    }
    host.addEventListener('pointerenter', () => { panelPointer = true; availability(); }, {signal});
    host.addEventListener('pointerleave', () => { panelPointer = false; availability(); }, {signal});
    host.addEventListener('focusin', () => { panelFocus = true; availability(); }, {signal});
    host.addEventListener('focusout', event => {
      if (!root.contains(event.relatedTarget)) { panelFocus = false; availability(); }
    }, {signal});
    document.addEventListener('visibilitychange', availability, {signal});
    window.addEventListener('blur', availability, {signal});
    window.addEventListener('focus', availability, {signal});
    window.addEventListener('pagehide', () => {
      departing = true; availability(); save(true); clearTimer();
    }, {signal});
    window.addEventListener('pageshow', event => { if (event.persisted) restore(); }, {signal});
    signal.addEventListener('abort', erase, {once: true});
    restore();
    return {
      refresh: availability,
      active: () => !!tracker.snapshot(),
      window: () => tracker.window(),
      // Page changes made by NAVEGA-IA (scrolling to a result, focusing a field) are not user signals.
      ignoreFor(ms) { ignoreUntil = performance.now() + ms; },
      markOffer() { tracker.markOffer(); save(true); },
      suppressOffers() { tracker.suppressOffers(); save(true); }
    };
  };
})();
