'use strict';
document.getElementById('activate').addEventListener('click', async () => {
  const button = document.getElementById('activate');
  const status = document.getElementById('status');
  button.disabled = true;
  try {
    const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
    if (!tab || !/^https?:\/\//.test(tab.url || '')) throw new Error('unsupported');
    await chrome.scripting.executeScript({target: {tabId: tab.id}, files: ['observation.js', 'observation-ui.js', 'content.js']});
    status.textContent = 'Asistencia abierta. Cerrá este menú para usar el panel en la página.';
  } catch {
    status.textContent = 'No se pudo activar aquí. Abrí una página web normal y revisá el permiso del navegador. Las páginas internas y algunos documentos no admiten esta ayuda.';
  } finally { button.disabled = false; }
});
