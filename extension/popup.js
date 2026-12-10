'use strict';
const $ = id => document.getElementById(id);
const intentLabel = code => (globalThis.NavegaIntent?.INTENTS?.[code]?.label) || code;

async function activeTab() {
  const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
  return tab && /^https?:\/\//.test(tab.url || '') ? tab : null;
}

async function openInTab(tab, resumeIntent) {
  const status = $('status');
  try {
    if (resumeIntent) {
      await chrome.runtime.sendMessage({channel: 'navega-popup', action: 'resume', tabId: tab.id, url: tab.url, intent: resumeIntent});
    }
    await chrome.scripting.executeScript({target: {tabId: tab.id}, files: NAVEGA_SCRIPTS});
    status.textContent = resumeIntent
      ? `Objetivo «${intentLabel(resumeIntent)}» retomado. Cerrá este menú para seguir en la página.`
      : 'Asistencia abierta. Cerrá este menú para usar el panel en la página.';
  } catch {
    status.textContent = 'No se pudo activar aquí. Abrí una página web normal y revisá el permiso del navegador. Las páginas internas y algunos documentos no admiten esta ayuda.';
  }
}

async function init() {
  const tab = await activeTab();
  if (!tab) return;
  const origin = new URL(tab.url).origin;
  const host = new URL(tab.url).hostname;
  const info = await chrome.runtime.sendMessage({channel: 'navega-popup', action: 'status', tabId: tab.id, url: tab.url}).catch(() => null);
  if (!info?.ok) return;

  if (info.recentIntent && !info.activeIntent) {
    const label = intentLabel(info.recentIntent);
    $('resume-box').hidden = false;
    $('resume-text').textContent = info.sameOrigin
      ? `Tenías en curso «${label}» en este sitio. Podés retomarlo sin empezar de cero.`
      : `Venías con «${label}»${info.recentHost ? ` desde ${info.recentHost}` : ''}. Podés retomarlo acá con un clic (solo se activa en esta pestaña).`;
    $('resume-btn').textContent = `Retomar: ${label}`;
    $('resume-btn').addEventListener('click', async () => {
      $('resume-btn').disabled = true;
      await openInTab(tab, info.recentIntent);
      $('resume-btn').disabled = false;
    });
    $('resume-clear').addEventListener('click', async () => {
      await chrome.runtime.sendMessage({channel: 'navega-popup', action: 'clearRecent', tabId: tab.id});
      $('resume-box').hidden = true;
      $('status').textContent = 'Objetivo anterior descartado.';
    });
  }

  // Optional single-site permission for automatic post-login resumption on this host only (never all sites).
  if ((info.activeIntent || info.recentIntent) && chrome.permissions?.request) {
    $('perm-box').hidden = false;
    const renderPerm = granted => {
      $('perm-text').textContent = granted
        ? `Permiso activo solo para ${host}: la guía continúa sola al cambiar de página en este sitio o al volver de un inicio de sesión.`
        : `Opcional (solo para ${host}): permite que la guía continúe sola al pasar de página en este sitio y al volver de un inicio de sesión. Sin este permiso, podés retomar en un clic desde este menú. Nunca pide acceso a todos los sitios ni lee contraseñas.`;
      $('perm-btn').textContent = granted ? `Quitar permiso automático en ${host}` : `Permitir retomar sola en ${host}`;
      $('perm-btn').onclick = async () => {
        $('perm-btn').disabled = true;
        try {
          if (granted) {
            await chrome.permissions.remove({origins: [origin + '/*']});
            renderPerm(false);
            $('status').textContent = `Se quitó el permiso automático en ${host}.`;
          } else {
            const ok = await chrome.permissions.request({origins: [origin + '/*']});
            renderPerm(!!ok);
            $('status').textContent = ok
              ? `Listo: al volver a ${host} tras iniciar sesión, la guía podrá retomarse sola.`
              : 'No se otorgó el permiso. Igual podés retomar tu objetivo con un clic desde este menú.';
          }
        } finally { $('perm-btn').disabled = false; }
      };
    };
    renderPerm(!!info.hasSitePermission);
  }
}

$('activate').addEventListener('click', async () => {
  const button = $('activate');
  button.disabled = true;
  try {
    const tab = await activeTab();
    if (!tab) throw new Error('unsupported');
    await openInTab(tab, null);
  } catch {
    $('status').textContent = 'No se pudo activar aquí. Abrí una página web normal y revisá el permiso del navegador. Las páginas internas y algunos documentos no admiten esta ayuda.';
  } finally { button.disabled = false; }
});

init();
