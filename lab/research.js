'use strict';
// NAVEGA-Lab research mode: same non-content counters as the extension (extension/observation.js), plus a
// self-reported label per 30 s window. Exports the `navega-windows` format read by ml/navega_ml (origin "lab").
(() => {
  const Obs = globalThis.NavegaObservation;
  if (!Obs) return;
  const byId = id => document.getElementById(id);
  const box = document.createElement('section');
  box.className = 'panel research'; box.id = 'research'; box.setAttribute('aria-labelledby', 'research-title');
  box.innerHTML = `<h2 id="research-title">Modo investigación (opcional)</h2>
    <p>Para sesiones de evaluación acordadas. Registra solo cantidades (clics, ediciones, desplazamientos, vueltas, intentos sin efecto) y cómo te sentiste, nunca qué elegiste. Los datos quedan en esta página hasta que los descargues.</p>
    <label for="r-code">Código de participante (por ejemplo P-001, sin nombre ni DNI)</label>
    <input id="r-code" autocomplete="off" pattern="P-[0-9]{3,6}" placeholder="P-001">
    <label class="consent"><input type="checkbox" id="r-consent"> Acepto registrar esta sesión de evaluación.</label>
    <button id="r-start" class="primary" disabled>Iniciar registro</button>
    <div id="r-active" hidden>
      <p><strong>¿Cómo te resultó lo último que hiciste?</strong></p>
      <div class="help-controls"><button id="r-fluido">Me resultó fácil</button><button id="r-duda">Dudé</button><button id="r-bloqueo">Me trabé</button></div>
      <p id="r-count" role="status"></p>
      <div class="help-controls"><button id="r-export">Descargar ventanas (JSON)</button><button id="r-erase">Borrar registro</button></div>
    </div>`;
  document.querySelector('main').append(box);
  let tracker = null, windows = [], session = '', participant = '', lastClick = {el: null, t: -Infinity}, lastScroll = -Infinity, lastY = scrollY;
  const own = e => box.contains(e.target);
  const codeOk = () => /^P-[0-9]{3,6}$/.test(byId('r-code').value);
  const refresh = () => { byId('r-start').disabled = !(codeOk() && byId('r-consent').checked); };
  const count = () => { byId('r-count').textContent = `${windows.length} ventana(s) registradas en esta sesión.`; };
  byId('r-code').addEventListener('input', refresh); byId('r-consent').addEventListener('change', refresh);
  byId('r-start').addEventListener('click', () => {
    participant = byId('r-code').value; session = 'L' + crypto.getRandomValues(new Uint32Array(1))[0].toString(16);
    tracker = Obs.createTracker(); tracker.start(true); tracker.section(currentScreen(), false); windows = [];
    byId('r-active').hidden = false; byId('r-start').disabled = true; byId('r-code').disabled = true; count();
  });
  function currentScreen() { return ['welcome', 'services', 'schedule'].find(id => !byId(id).hidden) || 'welcome'; }
  function label(value) {
    if (!tracker) return;
    windows.push({participant, session, raw: tracker.window(), label: value, outcome: {}});
    count();
  }
  ['fluido', 'duda', 'bloqueo'].forEach(v => byId('r-' + v).addEventListener('click', () => label(v)));
  byId('r-export').addEventListener('click', () => {
    const data = {schema: 'navega-windows', version: 1, origin: 'lab', windows};
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], {type: 'application/json'}));
    a.download = `navega-lab-${participant}-${session}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  byId('r-erase').addEventListener('click', () => {
    tracker?.erase(); tracker = null; windows = []; byId('r-active').hidden = true; byId('r-code').disabled = false;
    byId('r-consent').checked = false; refresh();
  });
  document.addEventListener('pointerdown', e => {
    if (!tracker || own(e)) return;
    const control = e.target.closest('button,a,input,label,select');
    if (control?.matches('button:disabled')) tracker.activity('dead_clicks');
  }, true);
  document.addEventListener('click', e => {
    if (!tracker || own(e) || !e.isTrusted) return;
    const control = e.target.closest('button,a,input,label,select'), t = performance.now();
    tracker.activity('clicks');
    if (control && control === lastClick.el && t - lastClick.t < 2500) tracker.activity('repeat_clicks');
    if (control?.id === 'back-service') tracker.activity('backtracks');
    lastClick = {el: control, t};
    setTimeout(() => tracker?.section(currentScreen()), 0);
  }, true);
  document.addEventListener('change', e => { if (tracker && !own(e)) tracker.activity('edits'); }, true);
  addEventListener('scroll', () => {
    if (!tracker || performance.now() - lastScroll < 500) return;
    lastScroll = performance.now(); const dir = scrollY > lastY ? 1 : -1; lastY = scrollY; tracker.activity('scroll_groups', dir);
  }, {passive: true});
  const availability = () => tracker?.setAvailable(document.visibilityState === 'visible' && document.hasFocus());
  document.addEventListener('visibilitychange', availability); addEventListener('blur', availability); addEventListener('focus', availability);
  document.addEventListener('focusin', e => { if (tracker && !own(e) && e.target.matches('button,a,input,select')) tracker.activity('focus_changes'); });
})();
