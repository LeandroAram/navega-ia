const assert = require('node:assert/strict');
const I = require('../extension/intent.js');
// Objective recognition: words and phrases, accents and case ignored; unknown objectives are not guessed.
assert.equal(I.parse('Quiero sacar un turno'), 'turno');
assert.equal(I.parse('Necesito una CITA con el médico'), 'turno');
assert.equal(I.parse('quiero reservar'), 'turno');
assert.equal(I.parse('pagar una factura'), null);
assert.equal(I.parse('Quiero cancelar un turno'), null);
assert.equal(I.parse('consultar mis turnos'), null);
assert.equal(I.parse(''), null);
// Pertinent controls: a new appointment ranks above related actions that do not get one.
assert(I.score('turno', 'Sacar turno') > I.score('turno', 'Turnos'));
assert(I.score('turno', 'Pedir turno online') > 0);
assert.equal(I.score('turno', 'Buscar turno asignado'), 0);
assert.equal(I.score('turno', 'Cancelar mi turno'), 0);
assert.equal(I.score('turno', 'Contacto'), 0);
// Destinations from the page's own attributes.
const link = (href, attrs = {}) => ({closest: s => s === 'a[href]' ? {getAttribute: k => k === 'href' ? href : attrs[k] ?? null, hasAttribute: k => k in attrs} : null, matches: () => false});
const here = 'https://salud.example.org/inicio';
assert.deepEqual(I.destination(link('/turnos'), here), {kind: 'same', blank: false});
assert.deepEqual(I.destination(link('#horarios'), here), {kind: 'page', blank: false});
assert.deepEqual(I.destination(link('/inicio'), here), {kind: 'self', blank: false});
assert.deepEqual(I.destination(link('/inicio'), here + '#seccion'), {kind: 'self', blank: false}, 'a fragment shown in the page does not make a link to it new');
assert.deepEqual(I.destination(link('https://turnos.example.net/x', {target: '_blank'}), here), {kind: 'external', host: 'turnos.example.net', blank: true});
for (const href of ['https://wa.me/5493880000000', 'https://api.whatsapp.com/send?phone=1', 'whatsapp://send?phone=1']) assert.equal(I.destination(link(href), here).kind, 'whatsapp', href);
assert.equal(I.destination(link('tel:+541100000000'), here).kind, 'phone');
assert.equal(I.destination(link('/turnos.pdf', {download: ''}), here).kind, 'download');
const submit = {closest: s => s === 'form' ? {} : null, matches: s => s.startsWith('button')};
assert.equal(I.destination(submit, here).kind, 'submit');
assert.match(I.explain({kind: 'whatsapp'}), /no puede acompañarte dentro de WhatsApp/);
assert.match(I.explain({kind: 'external', host: 'turnos.example.net', blank: true}), /otro sitio \(turnos\.example\.net\) y se abre en una pestaña nueva.*retomar tu objetivo/);
assert.match(I.explain({kind: 'external', host: 'turnos.example.net', blank: false}), /otro sitio \(turnos\.example\.net\).*retomar/);
assert.equal(I.siteRule('https://www.argentina.gob.ar/turnos').observed, '2026-11-18');
assert.equal(I.siteRule('https://id.argentina.gob.ar/ingresar/?next=x').login, 'Mi Argentina');
assert.equal(I.siteRule('https://www.doctoraliar.com/booking/authentication/123').login, 'Doctoralia');
assert.equal(I.siteRule('https://www.argentina.gob.ar/salud'), null);
assert(I.LOADING.test('Cargando información ...') && I.ERROR.test('No se pudo cargar la lista') && I.EMPTY.test('No se encontraron resultados') && I.EMPTY.test('Sin turnos disponibles'));
assert.match(I.explain({kind: 'submit'}), /no lo pulsa/);
console.log('PASS: objective recognition, pertinent-control ranking, link destinations (same site, other site, WhatsApp, phone, download, submit) and their limits.');
