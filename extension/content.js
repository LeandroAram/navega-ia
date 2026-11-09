(() => {
  'use strict';
  const key = '__navegaAssistV01';
  if (globalThis[key]) { globalThis[key].open(); return; }
  if (!document.body) return;
  const originalFocus = document.activeElement;
  const attribute = 'data-navega-' + crypto.randomUUID().replaceAll('-', '');
  const host = document.createElement('div');
  host.style.cssText = 'all:initial!important;position:fixed!important;right:12px!important;bottom:12px!important;z-index:2147483647!important;max-width:calc(100vw - 24px)!important;';
  const root = host.attachShadow({mode: 'open'});
  root.innerHTML = `<style>
    :host{color-scheme:light}*{box-sizing:border-box}.panel{width:320px;max-width:calc(100vw - 24px);max-height:70vh;overflow:auto;background:#f7faf4;color:#173e34;border:2px solid #12574c;border-radius:16px;padding:18px;box-shadow:0 5px 24px #0003;font:16px/1.5 system-ui}h2{font-size:20px;margin:0 0 8px}p{margin:10px 0;font-size:14px}button{display:block;width:100%;min-height:46px;padding:10px;margin:8px 0;background:#12574c;color:white;border:1px solid #12574c;border-radius:8px;font:inherit;cursor:pointer}button.secondary{background:white;color:#12574c}button:disabled{opacity:.55;cursor:not-allowed}button:focus-visible{outline:3px solid #af5400;outline-offset:2px}.small{font-size:12px}.collapsed{display:none}[hidden]{display:none!important}
    </style><section class="panel" aria-label="Asistencia NAVEGA-IA"><h2 tabindex="-1">NAVEGA-IA</h2><button id="fold" class="secondary" aria-expanded="true">Minimizar panel</button><div id="body"><p>Ayuda sobre esta página · Prueba manual</p><button id="pick">Elegir un control de la página</button><button id="grow" disabled>Agrandar el control elegido</button><button id="restore" class="secondary" disabled>Restaurar todos los cambios</button><p id="status" role="status">Elegí un botón, enlace, campo o lista. El primer toque lo selecciona sin activarlo.</p><p class="small">No se guardan datos ni se envían formularios. Al cambiar de página, volvé a activar la extensión.</p><button id="close" class="secondary">Cerrar y restaurar</button></div></section>`;
  const get = id => root.getElementById(id);
  const sheet = document.createElement('style');
  document.head.append(sheet); document.body.append(host);
  const instruction = document.createElement('p');
  instruction.setAttribute('role', 'status');
  instruction.style.cssText = 'padding:12px;background:#fff2cf;border:2px solid #925000;border-radius:8px;font-weight:650;color:#573000;';
  instruction.textContent = 'Ahora hacé clic FUERA de este panel, sobre un botón, enlace, campo o lista. El borde punteado indica qué podés elegir. Escape cancela.';
  instruction.hidden = true;
  get('body').prepend(instruction);
  const preview = document.createElement('div');
  preview.setAttribute('aria-hidden', 'true');
  preview.style.cssText = 'all:initial!important;position:fixed!important;pointer-events:none!important;z-index:2147483646!important;border:3px dashed #ad5100!important;border-radius:5px!important;box-sizing:border-box!important;';
  preview.hidden = true;
  preview.style.setProperty('display', 'none', 'important');
  document.body.append(preview);
  let picking = false, selected = null, selectedAttribute = null;
  const changed = new Map();
  const abort = new AbortController();
  const selector = 'button,a[href],a[onclick],input:not([type="hidden"]),select,textarea,[role="button"],[role="link"],[role="combobox"]';
  function status(text) { get('status').textContent = text; }
  function paint() {
    sheet.textContent = [...changed.entries()].map(([el, size]) => `[${attribute}="${size.id}"]{min-height:48px!important;min-width:48px!important;height:auto!important;max-height:none!important;padding:12px!important;font-size:${size.font}px!important;line-height:1.5!important;white-space:normal!important;${size.inline ? 'display:inline-flex!important;align-items:center!important;' : ''}}`).join('\n') + (selected ? `[${attribute}-selected]{outline:3px solid #ad5100!important;outline-offset:4px!important;}` : '');
    get('restore').disabled = changed.size === 0 && !selected;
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
  function cancelPick() { picking = false; instruction.hidden = true; clearPreview(); get('pick').textContent = 'Elegir un control de la página'; get('pick').setAttribute('aria-pressed', 'false'); }
  get('pick').setAttribute('aria-pressed', 'false');
  document.addEventListener('pointerover', previewControl, {capture:true, signal:abort.signal});
  document.addEventListener('focusin', previewControl, {capture:true, signal:abort.signal});
  document.addEventListener('pointerout', clearPreview, {capture:true, signal:abort.signal});
  document.addEventListener('focusout', clearPreview, {capture:true, signal:abort.signal});
  document.addEventListener('scroll', clearPreview, {capture:true, signal:abort.signal});
  window.addEventListener('resize', clearPreview, {signal:abort.signal});
  get('pick').addEventListener('click', () => {
    if (picking) { cancelPick(); status('Selección cancelada.'); return; }
    picking = true; instruction.hidden = false; get('pick').textContent = 'Cancelar selección'; get('pick').setAttribute('aria-pressed', 'true');
    status('Esperando tu selección fuera del panel. Con teclado: Tab hasta el control y Enter para elegirlo. En pantalla táctil, tocá el control directamente.');
  });
  function capture(event) {
    if (!picking || event.composedPath().includes(host)) return;
    if (event.type === 'keydown' && !['Enter', ' '].includes(event.key)) return;
    const target = candidate(event);
    if (!target) { clearPreview(); status('Ese elemento no es un control disponible. Probá sobre un botón, enlace, campo o lista fuera del panel.'); return; }
    event.preventDefault(); event.stopImmediatePropagation();
    unselect(); selected = target; selectedAttribute = target.getAttribute(attribute+'-selected'); target.setAttribute(attribute+'-selected',''); cancelPick();
    get('grow').disabled = false; paint(); status('Control seleccionado. Podés agrandarlo o elegir otro. La acción original no se ejecutó.'); get('grow').focus();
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
    paint(); status('Control agrandado. Ahora podés usarlo normalmente. Si el diseño se altera, elegí Restaurar todos los cambios.');
  });
  get('restore').addEventListener('click', () => {cancelPick();restore();});
  get('fold').addEventListener('click', () => {const open=get('fold').getAttribute('aria-expanded')==='true';get('body').hidden=open;get('fold').setAttribute('aria-expanded',String(!open));get('fold').textContent=open?'Mostrar panel':'Minimizar panel';cancelPick();});
  get('close').addEventListener('click', () => {cancelPick();restore();abort.abort();preview.remove();host.remove();sheet.remove();delete globalThis[key];if(originalFocus?.isConnected)originalFocus.focus();});
  globalThis[key] = {open(){get('body').hidden=false;get('fold').setAttribute('aria-expanded','true');get('fold').textContent='Minimizar panel';root.querySelector('h2').focus();}};
  globalThis[key].open();
})();
