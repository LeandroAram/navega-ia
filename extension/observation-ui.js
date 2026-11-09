(() => {
  'use strict';
  globalThis.NavegaObservation.attach = function (root, host, {signal, isPicking}) {
    const section = document.createElement('details');
    section.innerHTML = `<summary>Medir una sesión de prueba</summary>
      <p>Solo contamos clics, eventos de edición y grupos de desplazamiento; medimos intervalos sin esas acciones. Una espera no significa dificultad.</p>
      <p>No leemos lo escrito ni guardamos contenido. Conservamos los contadores y el origen del sitio (sin rutas ni búsquedas) en memoria temporal de la extensión para continuar en otras secciones de esta pestaña. Se borran al detener, cerrar la ayuda o pestaña, salir a otro sitio o reiniciar el navegador o la extensión. Después de iniciar, hacé clic fuera del panel para medir.</p>
      <label class="observation-consent"><input id="obs-consent" type="checkbox"> Acepto medir esta prueba de desarrollo.</label>
      <button id="obs-start" disabled>Iniciar medición</button>
      <p id="obs-storage" role="status"></p>
      <p id="obs-status" role="status">Medición desactivada.</p>
      <div id="obs-metrics" hidden>
        <dl><dt>Tiempo medido</dt><dd id="obs-active">0 s</dd><dt>Sin acción ahora</dt><dd id="obs-gap">0 s</dd><dt>Mayor intervalo sin acción</dt><dd id="obs-longest">0 s</dd><dt>Clics / ediciones / desplazamientos</dt><dd id="obs-counts">0 / 0 / 0</dd></dl>
        <button id="obs-pause" class="secondary">Pausar medición</button>
        <button id="obs-export" class="secondary">Descargar resumen</button>
        <button id="obs-erase" class="secondary">Detener y borrar medición</button>
        <p>La descarga crea un archivo en tu computadora. Borrar aquí no elimina archivos ya descargados. Todavía no hay diagnóstico, predicción ni oferta automática.</p>
      </div>`;
    root.getElementById('body').append(section);
    const get = id => section.querySelector('#'+id);
    const tracker = globalThis.NavegaObservation.createTracker();
    let timer = null;
    let panelPointer = false, panelFocus = false;
    let lastState = 'idle';
    const connected = typeof chrome !== 'undefined' && !!chrome.runtime?.sendMessage;
    let ready = !connected, departing = false, lastSaved = -Infinity;
    function request(action, extra = {}) {
      return chrome.runtime.sendMessage({channel:'navega-observation',action,...extra});
    }
    function warning() {
      get('obs-storage').textContent = 'No se pudo conservar la sesión. Descargá el resumen antes de navegar y volvé a activar la extensión.';
    }
    function save(force = false) {
      const snapshot = tracker.snapshot();
      if (!connected || !ready || !snapshot || (!force && performance.now()-lastSaved < 1000)) return;
      lastSaved = performance.now();
      request('save', {snapshot}).then(result => {if (!result?.ok) warning();}, warning);
    }
    function startTimer() { clearTimer(); timer = setInterval(() => {availability();save();}, 250); }
    function restore() {
      if (!connected) return;
      ready = false; tracker.setAvailable(false); render();
      request('load').then(result => {
        if (signal.aborted) return;
        if (!result?.ok) throw new Error('load');
        tracker.erase();
        if (result.snapshot && tracker.restore(result.snapshot)) {
          get('obs-consent').checked = true; section.open = true; startTimer();
        } else clearTimer();
        ready = true; departing = false; availability();
      }).catch(() => {if (!signal.aborted) {ready = true; warning();render();}});
    }
    function render() {
      const data = tracker.snapshot();
      const state = data?.state || 'idle';
      get('obs-metrics').hidden = !data;
      get('obs-consent').disabled = !!data;
      get('obs-start').hidden = !!data;
      get('obs-start').disabled = !ready || !get('obs-consent').checked;
      if (state !== lastState) {
        get('obs-status').textContent = {idle:'Medición desactivada.',running:'Midiendo esta página.',paused:'Medición pausada por vos.',background:'Medición suspendida: pestaña sin foco o uso del panel.'}[state];
        lastState = state;
      }
      if (!data) return;
      get('obs-active').textContent = (data.active_ms/1000).toFixed(1)+' s';
      get('obs-gap').textContent = (data.current_gap_ms/1000).toFixed(1)+' s';
      get('obs-longest').textContent = (data.longest_gap_ms/1000).toFixed(1)+' s';
      get('obs-counts').textContent = `${data.counts.clicks} / ${data.counts.edits} / ${data.counts.scroll_groups}`;
      get('obs-pause').textContent = state === 'paused' ? 'Reanudar medición' : 'Pausar medición';
    }
    function availability() {
      tracker.setAvailable(ready && !departing && document.visibilityState === 'visible' && document.hasFocus() && !panelPointer && !panelFocus && !isPicking());
      render();
    }
    function clearTimer() { if (timer !== null) clearInterval(timer); timer = null; }
    function erase() {
      if (connected) request('erase').catch(warning);
      clearTimer(); tracker.erase(); get('obs-consent').checked = false; render();
    }
    function receive(kind, event) {
      if (!event.isTrusted || event.composedPath().includes(host) || isPicking()) return;
      // No access to value, data, key, textContent, URL or field identity.
      availability(); tracker.activity(kind); render(); save(true);
    }
    get('obs-consent').addEventListener('change', render, {signal});
    get('obs-start').addEventListener('click', () => {
      availability();
      if (!ready) return;
      if (tracker.start(get('obs-consent').checked)) {
        startTimer(); render();
        if (connected) {
          ready = false; availability();
          request('start', {consent:true,snapshot:tracker.snapshot()}).then(result => {
            if (signal.aborted) return;
            ready = true;
            if (!result?.ok) {clearTimer();tracker.erase();warning();}
            availability();
          }, () => {ready = true;clearTimer();tracker.erase();warning();render();});
        }
      }
    }, {signal});
    get('obs-pause').addEventListener('click', () => {
      if (tracker.snapshot()?.state === 'paused') tracker.resume(); else tracker.pause(); render(); save(true);
    }, {signal});
    get('obs-erase').addEventListener('click', erase, {signal});
    get('obs-export').addEventListener('click', () => {
      const data = tracker.snapshot(); if (!data) return;
      const blob = new Blob([JSON.stringify(data, null, 2)], {type:'application/json'});
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a'); link.href = url; link.download = 'navega-observacion.json';
      root.append(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      get('obs-status').textContent = 'Descarga solicitada. El archivo es una prueba técnica, no un dataset etiquetado.';
    }, {signal});
    document.addEventListener('click', event => receive('clicks',event), {capture:true,signal});
    document.addEventListener('input', event => receive('edits',event), {capture:true,signal});
    document.addEventListener('scroll', event => receive('scroll_groups',event), {capture:true,passive:true,signal});
    host.addEventListener('pointerenter', () => {panelPointer=true;availability();}, {signal});
    host.addEventListener('pointerleave', () => {panelPointer=false;availability();}, {signal});
    host.addEventListener('focusin', () => {panelFocus=true;availability();}, {signal});
    host.addEventListener('focusout', event => {
      if (!root.contains(event.relatedTarget)) { panelFocus=false;availability(); }
    }, {signal});
    document.addEventListener('visibilitychange', availability, {signal});
    window.addEventListener('blur', availability, {signal});
    window.addEventListener('focus', availability, {signal});
    window.addEventListener('pagehide', () => {
      departing = true; availability(); save(true); clearTimer();
    }, {signal});
    window.addEventListener('pageshow', event => {if (event.persisted) restore();}, {signal});
    signal.addEventListener('abort', erase, {once:true});
    restore();
    return {refresh:availability};
  };
})();
