(() => {
  'use strict';
  const key = '__navegaAssistV03';
  if (globalThis[key]) { globalThis[key].open(); return; }
  if (!document.body) return;
  const originalFocus = document.activeElement;
  const attribute = 'data-navega-' + crypto.randomUUID().replaceAll('-', '');
  const host = document.createElement('div');
  host.setAttribute('data-navega-own', '');
  host.style.cssText = 'all:initial!important;position:fixed!important;right:12px!important;bottom:12px!important;z-index:2147483647!important;max-width:calc(100vw - 24px)!important;';
  const root = host.attachShadow({mode: 'open'});
  root.innerHTML = `<style>
    :host{color-scheme:light}*{box-sizing:border-box}.panel{width:300px;max-width:calc(100vw - 24px);max-height:calc(100vh - 24px);overflow:auto;background:#f7faf4;color:#173e34;border:2px solid #12574c;border-radius:14px;box-shadow:0 5px 24px #0003;font:16px/1.4 system-ui}.toolbar{padding:12px;background:#f7faf4;position:sticky;top:0;z-index:1;border-bottom:1px solid #d4dfd4}h2{font-size:19px;margin:0 0 6px}.toolbar-actions{display:flex;gap:8px}.toolbar-actions button{flex:1;width:auto;margin:0;font-size:14px}#body{padding:0 12px 12px;max-height:44vh;overflow:auto;overscroll-behavior:contain}p{margin:8px 0;font-size:14px}button{display:block;width:100%;min-height:44px;padding:9px;margin:7px 0;background:#12574c;color:white;border:1px solid #12574c;border-radius:8px;font:inherit;cursor:pointer}button.secondary{background:white;color:#12574c}button:disabled{opacity:.55;cursor:not-allowed}button:focus-visible,summary:focus-visible{outline:3px solid #af5400;outline-offset:2px}summary{cursor:pointer;min-height:44px;display:flex;align-items:center;font-size:14px;text-decoration:underline}details p{font-size:13px}.observation-consent{display:flex;gap:8px;font-size:14px;padding:8px 0}.observation-consent input{width:22px;height:22px;flex:none}dl{font-size:14px}dt{margin-top:6px}dd{margin:0;font-weight:650}.footer{padding:0 12px 10px;border-top:1px solid #d4dfd4}.footer button{margin-bottom:0}[hidden]{display:none!important}@media(max-height:480px){#body{max-height:32vh}}.offer{border:2px solid #925000;background:#fff6dd;border-radius:10px;padding:4px 10px;margin:10px 0}.feedback{border:1px solid #12574c;border-radius:10px;padding:2px 10px;margin:8px 0}.row{display:flex;gap:6px;align-items:center}.row>*{flex:1}.row input{flex:2}input[type=search],select{width:100%;min-height:44px;font:inherit;font-size:15px;padding:6px;border:2px solid #12574c;border-radius:8px;background:white;color:#173e34}.field-label{display:block;font-size:14px;margin-top:10px}.check{display:flex;gap:8px;align-items:center;font-size:15px;min-height:40px}.check input{width:22px;height:22px;flex:none}fieldset{border:1px solid #d4dfd4;border-radius:8px;margin:8px 0;padding:4px 8px}legend{font-size:14px;font-weight:650}button.item{text-align:left;font-size:14px;min-height:40px;margin:4px 0}.intent{border:2px solid #12574c;background:#fff;border-radius:10px;padding:6px 10px;margin:8px 0}#intent-step{font-size:15px;font-weight:650;margin:6px 0}#guide-bar button{font-size:13px;padding:6px 4px;margin:4px 0}#body[data-guiding]>:not(#assist-box),#body[data-guiding] #assist-box>:not(#offer):not(#intent):not(#guide-bar),#body[data-guiding] #intent-now,#body[data-guiding] #intent .note,#body[data-guiding] #intent-change,#body[data-guiding] #intent-next{display:none!important}#body[data-guiding][data-paused] #need-help{display:block!important}#body[data-guiding] #intent-step{font-size:16px}#guide-bar[hidden]{display:none}#intent-limit{border-left:4px solid #925000;padding-left:8px;font-size:13px}.step-list{list-style:none;padding:0;margin:6px 0;font-size:13px;display:flex;flex-direction:column;gap:3px}.step-list li{padding:3px 6px;border-radius:6px;background:#f2f6f0}.step-list li[data-state="done"]{color:#1c5d3a}.step-list li[data-state="error"]{background:#fdecea;color:#8c1d18;font-weight:650}.step-list li[data-state="current"]{background:#fff4d6;color:#5c3400;font-weight:650}.review-card{border:1px solid #12574c;background:#f7faf4;border-radius:8px;padding:6px 8px;margin:8px 0;font-size:13px}.review-card h3{font-size:14px;margin:0 0 4px}.review-card dl{margin:0;font-size:13px}.review-card dt{font-weight:650;margin-top:4px;color:#12574c}.review-card dd{margin:0;font-weight:400}.note{font-size:13px}
    </style><section class="panel" aria-label="Asistencia NAVEGA-IA"><div class="toolbar"><h2 tabindex="-1">NAVEGA-IA</h2><div class="toolbar-actions"><button id="move" class="secondary">Mover a izquierda</button><button id="fold" class="secondary" aria-expanded="true" aria-controls="body">Minimizar</button></div></div><div id="body"><button id="pick">Elegir un control</button><button id="grow" disabled>Agrandar control elegido</button><button id="restore" class="secondary">Restaurar cambios</button><p id="status" role="status">Pedí ayuda o elegí un control de la página para adaptarlo.</p><details><summary>Cómo usar y privacidad</summary><p>«Necesito ayuda» muestra ayudas para la pantalla actual: resumen, búsqueda, guía de formularios, lectura en voz alta y adaptaciones reversibles. NAVEGA-IA nunca completa, activa ni envía nada por vos.</p><p>Para agrandar un control: «Elegir un control», luego un botón, enlace, campo o lista fuera del panel. El primer clic selecciona el control.</p><p>Con teclado: Tab hasta el control y Enter. Escape cancela. En pantalla táctil, tocá el control.</p><p>La medición es opcional y requiere aceptación. Con ella, un modelo experimental local puede sugerir ayuda; no es un diagnóstico. El perfil de ayudas se guarda solo si lo aceptás. No se envían formularios ni datos a servidores. Algunos sitios, marcos incrustados o páginas internas del navegador no permiten estas ayudas.</p></details></div><div class="footer" id="footer"><button id="close" class="secondary">Cerrar y restaurar</button></div></section>`;
  const get = id => root.getElementById(id);
  const sheet = document.createElement('style');
  sheet.setAttribute('data-navega-own', '');
  document.head.append(sheet); document.body.append(host);
  const instruction = document.createElement('p');
  instruction.setAttribute('role', 'status');
  instruction.style.cssText = 'padding:9px;background:#fff2cf;border:2px solid #925000;border-radius:8px;font-weight:650;color:#573000;';
  instruction.textContent = 'Hacé clic FUERA del panel, sobre un control con borde punteado. Escape cancela.';
  instruction.hidden = true;
  get('body').prepend(instruction);
  const preview = document.createElement('div');
  preview.setAttribute('aria-hidden', 'true');
  preview.setAttribute('data-navega-own', '');
  preview.style.cssText = 'all:initial!important;position:fixed!important;pointer-events:none!important;z-index:2147483646!important;border:3px dashed #ad5100!important;border-radius:5px!important;box-sizing:border-box!important;';
  preview.hidden = true;
  preview.style.setProperty('display', 'none', 'important');
  document.body.append(preview);
  let picking = false, selected = null, selectedAttribute = null;
  let observation = null, assist = null;
  const changed = new Map();
  const abort = new AbortController();
  const selector = 'button,a[href],a[onclick],input:not([type="hidden"]),select,textarea,[role="button"],[role="link"],[role="combobox"]';
  function status(text) { get('status').textContent = text; }
  function paint() {
    sheet.textContent = [...changed.entries()].map(([el, size]) => `[${attribute}="${size.id}"]{min-height:48px!important;min-width:48px!important;height:auto!important;max-height:none!important;padding:12px!important;font-size:${size.font}px!important;line-height:1.5!important;white-space:normal!important;${size.inline ? 'display:inline-flex!important;align-items:center!important;' : ''}}`).join('\n') + (selected ? `[${attribute}-selected]{outline:3px solid #ad5100!important;outline-offset:4px!important;}` : '');
  }
  function unselect() {
    if (selected) { if (selectedAttribute === null) selected.removeAttribute(attribute+'-selected'); else selected.setAttribute(attribute+'-selected', selectedAttribute); }
    selected = null; selectedAttribute = null; get('grow').disabled = true;
  }
  function restore() {
    unselect();
    changed.forEach((value, el) => {if(value.previous === null)el.removeAttribute(attribute);else el.setAttribute(attribute,value.previous);});
    changed.clear(); paint(); status('Se restauraron los controles.');
  }
  function candidate(event) {
    if (!picking || event.composedPath().includes(host)) return null;
    const target = event.target instanceof Element ? event.target.closest(selector) : null;
    return target && !target.matches(':disabled,[aria-disabled="true"]') && target.getClientRects().length ? target : null;
  }
  function clearPreview() { preview.hidden = true; preview.style.setProperty('display', 'none', 'important'); }
  function previewControl(event) {
    const target = candidate(event);
    if (!target) { clearPreview(); return; }
    const rect = target.getBoundingClientRect();
    for (const [property, value] of Object.entries({left:rect.left-4,top:rect.top-4,width:rect.width+8,height:rect.height+8})) preview.style.setProperty(property, value+'px', 'important');
    preview.hidden = false;
    preview.style.setProperty('display', 'block', 'important');
  }
  function cancelPick() { picking = false; instruction.hidden = true; clearPreview(); get('pick').textContent = 'Elegir un control'; get('pick').setAttribute('aria-pressed', 'false'); observation?.refresh(); }
  get('pick').setAttribute('aria-pressed', 'false');
  document.addEventListener('pointerover', previewControl, {capture:true, signal:abort.signal});
  document.addEventListener('focusin', previewControl, {capture:true, signal:abort.signal});
  document.addEventListener('pointerout', clearPreview, {capture:true, signal:abort.signal});
  document.addEventListener('focusout', clearPreview, {capture:true, signal:abort.signal});
  document.addEventListener('scroll', clearPreview, {capture:true, signal:abort.signal});
  window.addEventListener('resize', clearPreview, {signal:abort.signal});
  get('pick').addEventListener('click', () => {
    if (picking) { cancelPick(); status('Selección cancelada.'); return; }
    picking = true; observation?.refresh(); instruction.hidden = false; get('pick').textContent = 'Cancelar selección'; get('pick').setAttribute('aria-pressed', 'true');
    get('body').scrollTop = 0;
    status('Esperando tu selección en la página.');
  });
  function capture(event) {
    if (!picking || event.composedPath().includes(host)) return;
    if (event.type === 'keydown' && !['Enter', ' '].includes(event.key)) return;
    const target = candidate(event);
    if (!target) { clearPreview(); status('Ese elemento no es un control disponible. Probá sobre un botón, enlace, campo o lista fuera del panel.'); return; }
    event.preventDefault(); event.stopImmediatePropagation();
    unselect(); selected = target; selectedAttribute = target.getAttribute(attribute+'-selected'); target.setAttribute(attribute+'-selected',''); cancelPick();
    get('grow').disabled = false; paint(); status('Control seleccionado. Ahora podés agrandarlo.'); get('grow').focus();
  }
  document.addEventListener('click', capture, {capture:true, signal:abort.signal});
  document.addEventListener('keydown', capture, {capture:true, signal:abort.signal});
  document.addEventListener('keydown', event => {if(event.key==='Escape' && picking){event.preventDefault();cancelPick();status('Selección cancelada.');get('pick').focus();}}, {capture:true, signal:abort.signal});
  get('grow').addEventListener('click', () => {
    if (!selected || !selected.isConnected) { unselect(); paint(); status('El control cambió o desapareció. Elegí otro.'); return; }
    if (!changed.has(selected)) {
      const computed = getComputedStyle(selected);
      const previous = selected.getAttribute(attribute);
      const value = {id:String(changed.size+1),font:Math.max(18,parseFloat(computed.fontSize)||18),inline:computed.display==='inline',previous};
      changed.set(selected,value); selected.setAttribute(attribute,value.id);
    }
    paint(); status('Control agrandado. Podés usarlo o restaurar los cambios.');
  });
  get('restore').addEventListener('click', () => {cancelPick();restore();assist?.restore();status('Se restauraron los controles y las adaptaciones de esta página.');});
  let leftSide = false;
  get('move').addEventListener('click', () => {
    leftSide = !leftSide;
    host.style.setProperty('left', leftSide ? '12px' : 'auto', 'important');
    host.style.setProperty('right', leftSide ? 'auto' : '12px', 'important');
    get('move').textContent = leftSide ? 'Mover a derecha' : 'Mover a izquierda';
    clearPreview();
  });
  get('fold').addEventListener('click', () => {const open=get('fold').getAttribute('aria-expanded')==='true';get('body').hidden=open;get('footer').hidden=open;get('fold').setAttribute('aria-expanded',String(!open));get('fold').textContent=open?'Mostrar panel':'Minimizar';get('fold').removeAttribute('data-alert');cancelPick();status('Selección pausada. Podés elegir otro control.');});
  get('close').addEventListener('click', () => {cancelPick();restore();abort.abort();preview.remove();host.remove();sheet.remove();delete globalThis[key];if(originalFocus?.isConnected)originalFocus.focus();});
  globalThis[key] = {open(){get('body').hidden=false;get('footer').hidden=false;get('fold').setAttribute('aria-expanded','true');get('fold').textContent='Minimizar';root.querySelector('h2').focus();assist?.syncIntent?.();}};
  observation = globalThis.NavegaObservation.attach(root, host, {signal: abort.signal, isPicking: () => picking, isBusy: () => assist?.busy() || false, onTick: (raw, state) => assist?.consider(raw, state)});
  assist = globalThis.NavegaAssist.attach(root, host, {signal: abort.signal, observation, status, onChange(alert) {
    if (alert && get('body').hidden) { get('fold').textContent = 'Mostrar panel (hay una sugerencia)'; get('fold').setAttribute('data-alert', ''); }
  }});
  get('body').prepend(instruction);
  globalThis[key].open();
})();
