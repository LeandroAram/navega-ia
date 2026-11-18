// Simulated service for NAVEGA-IA tests. Nothing is sent anywhere: submissions are counted and cancelled.
window.__submits = 0;
document.addEventListener('submit', e => { window.__submits++; e.preventDefault(); document.getElementById('sent')?.removeAttribute('hidden'); }, true);
