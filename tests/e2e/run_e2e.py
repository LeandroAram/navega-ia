"""End-to-end check of the real extension in Chrome (Chrome for Testing) with Playwright.

It loads a copy of `extension/` whose manifest adds `host_permissions` ONLY so the test can inject the same
`NAVEGA_SCRIPTS` the popup injects (automation cannot click the toolbar icon to grant activeTab).
It never submits forms or types into real sites; on external sites it only reads structure and applies
reversible adaptations. Results and screenshots go to --out (not committed).

    python3 tests/e2e/run_e2e.py --chrome /path/to/chrome [--external] [--out DIR]
"""
import argparse
import functools
import http.server
import json
import os
import shutil
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
SECRET_TEXT, SECRET_KEY = 'SECRETO-TEXTO-123', 'CLAVE-XYZ-987'
EXTERNAL = [
    {'url': 'https://www.argentina.gob.ar/', 'query': 'trámites'},
    {'url': 'https://www.w3.org/WAI/demos/bad/', 'query': 'home'},
    {'url': 'https://httpbin.org/forms/post', 'query': 'pizza', 'form': True},
    {'url': 'https://es.wikipedia.org/wiki/Accesibilidad_web', 'query': 'buscar'},
]


class Report:
    def __init__(self, out):
        self.out, self.checks = out, []

    def check(self, name, ok, detail=''):
        self.checks.append({'name': name, 'ok': bool(ok), 'detail': str(detail)[:400]})
        print(('PASS ' if ok else 'FAIL ') + name + (f' — {detail}' if detail else ''), flush=True)
        return ok

    def shot(self, page, name):
        page.screenshot(path=str(self.out / f'{name}.png'))


def test_extension_dir():
    target = Path(tempfile.mkdtemp(prefix='navega-ext-'))
    shutil.copytree(ROOT / 'extension', target, dirs_exist_ok=True)
    manifest = json.loads((target / 'manifest.json').read_text(encoding='utf-8'))
    manifest['host_permissions'] = ['<all_urls>']
    (target / 'manifest.json').write_text(json.dumps(manifest), encoding='utf-8')
    return target


def serve_fixture():
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(ROOT))
    handler.log_message = lambda *a: None
    server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server, f'http://127.0.0.1:{server.server_address[1]}/'


def panel(page):
    return page.locator('body > div[data-navega-own]').first


def activate(worker, page):
    page.bring_to_front()
    # Other windows on the test display can hold OS focus; the tracker (correctly) suspends without focus.
    page.context.new_cdp_session(page).send('Emulation.setFocusEmulationEnabled', {'enabled': True})
    return worker.evaluate("""async url => {
      const tabs = await chrome.tabs.query({});
      const tab = tabs.find(t => t.url === url);
      await chrome.scripting.executeScript({target: {tabId: tab.id}, files: NAVEGA_SCRIPTS});
      return tab.id;
    }""", page.url)


def expand(p, selector):
    p.locator(selector).evaluate('el => { el.open = true; }')


def storage(worker, area):
    return worker.evaluate(f'() => chrome.storage.{area}.get(null)')


def wait_text(locator, needle, timeout=8):
    end = time.time() + timeout
    text = ''
    while time.time() < end:
        text = locator.inner_text()
        if needle.lower() in text.lower():
            return True, text
        time.sleep(0.2)
    return False, text


def fixture_flow(ctx, worker, url, r):
    page = ctx.new_page()
    trace = lambda label: os.environ.get('E2E_TRACE') and print('TRACE', label, panel(page).locator('#obs-status').inner_text(),
                                                                 panel(page).locator('#obs-active').inner_text(), page.evaluate('document.hasFocus()'), flush=True)
    page.goto(url + 'tests/e2e/fixture/index.html')
    activate(worker, page)
    p = panel(page)
    p.locator('#need-help').wait_for()
    r.check('activation: panel injected on a normal page', p.locator('#need-help').is_visible())
    r.check('no measurement before consent', not storage(worker, 'session'), storage(worker, 'session'))
    r.check('start disabled without consent', p.locator('#obs-start').is_disabled())

    expand(p, 'details:has(#obs-consent)')
    p.locator('#obs-consent').check()
    p.locator('#obs-start').click()
    page.mouse.move(100, 100)
    ok, text = wait_text(p.locator('#obs-status'), 'Midiendo')
    r.check('consent then start measures', ok, text)

    page.locator('#nombre').click()
    page.keyboard.type(SECRET_TEXT)
    page.locator('#clave').click()
    ok, text = wait_text(p.locator('#obs-status'), 'campo sensible')
    r.check('automatic pause on password field', ok, text)
    page.keyboard.type(SECRET_KEY)
    page.locator('#email').click()
    ok, text = wait_text(p.locator('#obs-status'), 'Midiendo')
    r.check('measurement resumes after leaving the sensitive field', ok, text)

    trace('before dead')
    for _ in range(4):
        page.locator('#dead').click()
        time.sleep(0.7)
        trace('dead')
    for target in ('#datos', '#ayuda', '#datos', '#ayuda'):
        page.evaluate("h => { location.hash = h; }", target)
        time.sleep(0.4)
    trace('hash')
    page.go_back()
    time.sleep(0.4)
    trace('back')
    for y in (900, 200, 1100, 100, 1300, 0):
        page.mouse.wheel(0, y - page.evaluate('scrollY'))
        time.sleep(0.5)
    page.evaluate("document.getElementById('nombre').value = ''")
    page.evaluate("document.getElementById('contact').checkValidity()")
    signals = p.locator('#obs-signals').inner_text()
    r.check('new non-content signals counted (retries · no response · revisits · back · validation · reversals)',
            all(int(x) > 0 for x in signals.split(' · ')[:5]), signals)

    offer = p.locator('#offer')
    try:
        offer.wait_for(state='visible', timeout=30000)
        shown = True
    except Exception:
        shown = False
    r.check('local model offers help after sustained, multi-signal difficulty', shown,
            p.locator('#offer-why').inner_text() if shown else signals)
    r.shot(page, 'fixture-offer')
    if shown:
        p.locator('#offer-no').click()
        r.check('offer can be rejected', offer.is_hidden())
        time.sleep(3)
        r.check('cooldown: no new offer right after rejection', offer.is_hidden())

    page.evaluate('window.__submitsBefore = window.__submits')
    p.locator('#need-help').click()
    r.check('manual help always available', p.locator('#choices').is_visible())
    expand(p, '#tools')
    p.locator('#h-summary').click()
    summary = p.locator('#summary-out').inner_text()
    r.check('summary lists headings, controls and the form', all(t in summary for t in ('Datos de contacto', 'formulario', 'Ver botón: Enviar solicitud')), summary)
    p.locator('#search-q').fill('ayuda')
    p.locator('#h-search').click()
    first = p.locator('#search-out button').first
    first.wait_for()
    first.click()
    r.check('search highlights a page element', page.locator('[data-navega-focus]').count() == 1,
            p.locator('#search-out').inner_text())

    p.locator('#h-form').click()
    seen = []
    for _ in range(12):
        seen.append(p.locator('#form-step').inner_text())
        if p.locator('#form-next').is_disabled():
            break
        p.locator('#form-next').click()
    joined = '\n'.join(seen)
    r.check('form guide follows the form the person was using, not the first one (site search)',
            '«Nombre»' in seen[0] and 'Buscar en el sitio' not in joined, seen[0])
    r.check('form guide walks fields and warns on sensitive ones', 'Contraseña' in joined and 'vos' in joined.lower(), joined)
    p.locator('#form-prev').click()
    p.locator('#form-go').click()
    values = page.evaluate("({n: nombre.value, c: clave.value, s: window.__submits})")
    r.check('assistant never fills, clicks submit or submits', values == {'n': '', 'c': SECRET_KEY, 's': 0}, values)

    before = page.evaluate("getComputedStyle(document.documentElement).zoom")
    p.locator('#a-text').check()
    p.locator('#a-contrast').check()
    after = page.evaluate("[getComputedStyle(document.documentElement).zoom, getComputedStyle(document.querySelector('h1')).color]")
    r.shot(page, 'fixture-adapted')
    p.locator('#restore').click()
    restored = page.evaluate("getComputedStyle(document.documentElement).zoom")
    r.check('reversible adaptations apply and restore', after[0] != before and restored == before, (before, after, restored))

    expand(p, '#profile')
    p.locator('#p-consent').check()
    time.sleep(0.5)
    local = storage(worker, 'local')
    dump = json.dumps(local)
    r.check('profile stored only after consent, without page content', local and not any(
        s in dump for s in (SECRET_TEXT, SECRET_KEY, '127.0.0.1', 'contacto', 'Enviar')), dump[:300])
    # The worker keeps the tab's origin next to the snapshot (session storage) only to stop on cross-origin navigation.
    session_dump = json.dumps([v['snapshot'] for v in storage(worker, 'session').values()])
    r.check('measurement snapshot holds no values, text, URLs or section names', session_dump != '{}' and not any(
        s in session_dump for s in (SECRET_TEXT, SECRET_KEY, '127.0.0.1', '#datos', 'ayuda', 'index.html')), session_dump[:200])

    with page.expect_download() as download:
        p.locator('#obs-export').click()
    path = r.out / 'observation-summary.json'
    download.value.save_as(path)
    out = subprocess.run([sys.executable, str(ROOT / 'python' / 'validate_observation.py'), str(path)], capture_output=True, text=True)
    r.check('exported summary passes the Python validator', out.returncode == 0, out.stdout + out.stderr)

    active_before = p.locator('#obs-active').inner_text()
    sections = lambda: sum(v['snapshot']['counts']['section_changes'] for v in storage(worker, 'session').values())
    sections_before = sections()
    page.locator('a[href="second.html"]').click()
    page.wait_for_url('**/second.html')
    p2 = panel(page)
    try:
        p2.locator('#obs-active').wait_for(timeout=8000)
        persisted = float(p2.locator('#obs-active').inner_text().split()[0]) >= float(active_before.split()[0]) - 0.5
    except Exception:
        persisted = False
    r.check('same-origin navigation keeps the panel and measurement', persisted, active_before)
    page.locator('h1').first.click()
    time.sleep(1.5)
    r.check('full same-origin navigation counts a section change once measurement resumes',
            sections() > sections_before, (sections_before, sections()))
    reloaded = storage(worker, 'local')
    r.check('saved profile reloads on the new page', bool(reloaded))

    expand(p2, '#profile')
    p2.locator('#p-erase').click()
    time.sleep(0.5)
    r.check('profile erase removes it from the browser', not storage(worker, 'local'), storage(worker, 'local'))
    expand(p2, 'details:has(#obs-consent)')
    p2.locator('#obs-erase').click()
    time.sleep(0.5)
    r.check('measurement erase removes stored data', not storage(worker, 'session'), storage(worker, 'session'))
    p2.locator('#close').click()
    r.check('close removes the panel', panel(page).count() == 0)
    page.close()


def form_choice_flow(ctx, worker, url, r):
    page = ctx.new_page()
    page.goto(url + 'tests/e2e/fixture/index.html')
    activate(worker, page)
    p = panel(page)
    p.locator('#need-help').wait_for()
    expand(p, '#tools')
    p.locator('#h-form').click()
    options = p.locator('#form-choose button')
    texts = options.all_inner_texts() if p.locator('#form-choose').is_visible() else []
    r.check('several forms and none in use: the guide asks which one', len(texts) == 2 and 'Buscador' in texts[0]
            and 'Datos de contacto' in texts[1] and p.locator('#form-out').is_hidden(), texts)
    options.nth(1).click()
    step = p.locator('#form-step').inner_text()
    r.check('the chosen form is guided', '«Nombre»' in step, step)
    p.locator('#form-next').click()
    p.locator('#h-form').click()
    step = p.locator('#form-step').inner_text()
    r.check('reopening the guide keeps the chosen form and step', 'Paso 2' in step and '«Correo»' in step, step)
    p.locator('#form-change').click()
    p.locator('#form-choose button').first.click()
    step = p.locator('#form-step').inner_text()
    r.check('the person can switch to another form', 'Buscar en el sitio' in step, step)
    page.locator('#email').click()
    p.locator('#h-form').click()
    step = p.locator('#form-step').inner_text()
    r.check('after using another form on the page, the guide follows it', '«Nombre»' in step and p.locator('#form-choose').is_hidden(), step)
    page.evaluate("document.getElementById('contact').style.display = 'contents'")
    p.locator('#h-form').click()
    step = p.locator('#form-step').inner_text()
    r.check('a form without its own box (display: contents) is still guided', '«Nombre»' in step, step)
    r.check('form guide never submits', page.evaluate('window.__submits') == 0)
    page.close()


def lab_flow(ctx, url, r):
    page = ctx.new_page()
    page.goto(url + 'lab/')
    page.locator('#r-code').fill('P-001')
    page.locator('#r-consent').check()
    page.locator('#r-start').click()
    page.locator('#consent').check()
    page.locator('#start').click()
    page.locator('#save').click(force=True)
    page.locator('input[name="service"]').first.check()
    # Answering "¿Cómo te resultó?" takes time; it must not count as delay in the labeled task window.
    page.locator('#r-duda').hover()
    time.sleep(4)
    page.locator('#r-duda').click()
    page.locator('#save').click()
    page.locator('#back-service').click()
    page.locator('#save').click()
    page.locator('#r-fluido').hover()
    time.sleep(4)
    page.locator('#r-fluido').click()
    page.locator('#r-fluido').click()
    with page.expect_download() as download:
        page.locator('#r-export').click()
    path = r.out / 'lab-windows.json'
    download.value.save_as(path)
    code = ('import json,sys; sys.path.insert(0,"ml"); from navega_ml.schema import validate_dataset; '
            'd=validate_dataset(json.load(open(sys.argv[1]))); print(d["origin"], len(d["windows"]), [w["label"] for w in d["windows"]])')
    out = subprocess.run([sys.executable, '-c', code, str(path)], cwd=ROOT, capture_output=True, text=True)
    r.check('Lab exports labeled windows in the navega-windows format accepted by the ML pipeline',
            out.returncode == 0 and 'lab 2' in out.stdout, out.stdout + out.stderr)
    data = json.loads(path.read_text(encoding='utf-8'))
    first, second = (data['windows'] + [{'raw': {}}] * 2)[:2]
    r.check('Lab: time spent answering is excluded from the labeled window',
            first['raw'].get('longest_gap_ms', 1e9) < 3000 and second['raw'].get('longest_gap_ms', 1e9) < 3000,
            [w['raw'] for w in data['windows']])
    r.check('Lab: the next window starts after the previous answer (no overlap)',
            second['raw'].get('clicks') == 3 and second['raw'].get('backtracks') == 1, second['raw'])
    r.check('Lab export holds counters and self-reports only (no chosen service, day or time)',
            not any(s in json.dumps(data) for s in ('Atenci', 'Biblioteca', 'Actividades', ':00', '-11-', '-12-')) and data['windows'][0]['raw']['clicks'] > 0,
            json.dumps(data['windows'][0])[:300])
    page.close()


def external_flow(ctx, worker, site, r):
    page = ctx.new_page()
    posts = []
    page.on('request', lambda req: posts.append(req.url) if req.method == 'POST' else None)
    name = site['url'].split('/')[2]
    try:
        page.goto(site['url'], wait_until='domcontentloaded', timeout=45000)
        page.wait_for_timeout(1500)
        activate(worker, page)
        p = panel(page)
        p.locator('#need-help').wait_for(timeout=8000)
        p.locator('#need-help').click()
        expand(p, '#tools')
        p.locator('#h-summary').click()
        summary = p.locator('#summary-out').inner_text()
        r.check(f'{name}: summary of the real page', len(summary) > 40, summary[:200])
        p.locator('#search-q').fill(site['query'])
        p.locator('#h-search').click()
        results = p.locator('#search-out').inner_text()
        r.check(f'{name}: search returns page elements', bool(results.strip()), results[:200])
        if p.locator('#search-out button').count():
            p.locator('#search-out button').first.click()
        if site.get('form'):
            p.locator('#h-form').click()
            step = p.locator('#form-step').inner_text()
            if p.locator('#form-next').is_enabled():
                p.locator('#form-next').click()
            p.locator('#form-go').click()
            r.check(f'{name}: form guide without submitting', bool(step) and not [u for u in posts if 'httpbin' in u],
                    (step, posts))
        p.locator('#a-contrast').check()
        p.locator('#a-text').check()
        r.shot(page, f'external-{name}')
        p.locator('#restore').click()
        zoom = page.evaluate("getComputedStyle(document.documentElement).zoom")
        r.check(f'{name}: adaptations restored', zoom in ('1', 'normal'), zoom)
        r.check(f'{name}: no form submission triggered', not posts or all('httpbin' not in u for u in posts), posts[:3])
        p.locator('#close').click()
    except Exception as error:  # keep going with the other sites
        r.check(f'{name}: reachable and usable', False, repr(error))
    finally:
        page.close()


HIGHLIGHTED = "[...document.querySelectorAll('[data-navega-focus]')].map(e => (e.innerText || e.getAttribute('aria-label') || e.id || '').trim())"
# The short instruction next to the highlighted element: shown, apart from it and from the panel, and click-through.
TIP_JS = """() => { const host = [...document.querySelectorAll('[data-navega-own]')].find(h => h.shadowRoot?.getElementById('tip'));
      const tip = host?.shadowRoot.getElementById('tip'), el = document.querySelector('[data-navega-focus]');
      if (!tip || tip.hidden || !el) return {shown: false};
      const t = tip.getBoundingClientRect(), r = el.getBoundingClientRect(), panel = document.querySelector('body > div[data-navega-own]').shadowRoot.querySelector('.panel')?.getBoundingClientRect();
      const apart = (a, b) => !b || a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom;
      const parts = (el.matches('input,select,textarea,button,a') ? [el] : [...el.querySelectorAll('input,select,textarea,button,a[href],label,legend')]).map(x => {
        if (!x.matches('label,legend')) return x.getBoundingClientRect(); const g = document.createRange(); g.selectNodeContents(x); return g.getBoundingClientRect(); });
      const hit = document.elementFromPoint(t.left + t.width / 2, t.top + t.height / 2);
      const scope = el.closest('form') || document.body;
      const others = [...scope.querySelectorAll('input:not([type=hidden]),select,textarea,button,label,legend')].filter(x => x.getClientRects().length).map(x => {
        if (!x.matches('label,legend')) return x.getBoundingClientRect(); const g = document.createRange(); g.selectNodeContents(x); return g.getBoundingClientRect(); });
      return {shown: true, text: tip.textContent, apart: parts.every(x => apart(t, x) && apart(x, panel)) && others.every(x => apart(t, x)), tipEl: apart(t, r), t: [t.left, t.top, t.right, t.bottom].map(Math.round), r: [r.left, r.top, r.right, r.bottom].map(Math.round), vh: innerHeight, through: hit !== host, near: Math.abs(t.top - r.top) < 160 || Math.abs(t.left - r.left) < 400}; }"""


def secondary(p):
    """While guiding, measurement and other tools are behind «Más opciones»."""
    more = p.locator('#guide-more')
    if more.is_visible() and more.inner_text() == 'Más opciones':
        more.click()
        return True
    return False


def start_measuring(p, page):
    folded = secondary(p)
    expand(p, 'details:has(#obs-consent)')
    p.locator('#obs-consent').check()
    p.locator('#obs-start').click()
    page.mouse.click(5, 300)
    result = wait_text(p.locator('#obs-status'), 'Midiendo')
    if folded:
        p.locator('#guide-more').click()
    return result


def struggle(page):
    """Combined signals without content: clicks with no response, back-and-forth between sections, going back, scrolling up and down."""
    for _ in range(4):
        page.locator('.looks-like-button').click()
        time.sleep(0.7)
    for target in ('#a', '#b', '#a', '#b'):
        page.evaluate("h => { location.hash = h; }", target)
        time.sleep(0.4)
    page.go_back()
    time.sleep(0.4)
    for y in (500, 0, 600, 0, 500, 0):
        page.mouse.wheel(0, y - page.evaluate('scrollY'))
        time.sleep(0.5)


def wait_offer(p, timeout=40000):
    try:
        p.locator('#offer').wait_for(state='visible', timeout=timeout)
        return True
    except Exception:
        return False


def turnos_flow(ctx, worker, url, r):
    """Simulated service: one appointment route, with calm reading, a rejected offer and an accepted one."""
    base = url + 'tests/e2e/turnos/'
    page = ctx.new_page()
    page.goto(base + 'index.html')
    activate(worker, page)
    p = panel(page)
    p.locator('#need-help').wait_for()
    r.check('turnos: «Necesito ayuda» and the objective question are visible on activation',
            p.locator('#need-help').is_visible() and p.locator('#intent-turno').is_visible())
    ok, text = start_measuring(p, page)
    r.check('turnos: measurement started with consent', ok, text)

    # Calm reading: slow scrolling, going back up to re-read and long pauses. A pause is not difficulty.
    for y in (300, 600, 900, 600, 1200, 1500, 1200, 1800):
        page.mouse.wheel(0, y - page.evaluate('scrollY'))
        time.sleep(2.5)
    time.sleep(14)
    raw = p.locator('#obs-signals').inner_text()
    r.check('turnos: calm reading (scrolling, re-reading, a 14 s pause) gets no automatic offer', p.locator('#offer').is_hidden(),
            f"signals {raw}; longest {p.locator('#obs-longest').inner_text()}")
    r.shot(page, 'turnos-1-lectura-tranquila')

    p.locator('#intent-turno').click()
    step = p.locator('#intent-step').inner_text()
    r.check('turnos: with no pertinent control on the page, it says so and lets the person choose (nothing invented)',
            'No encontramos' in step and 'No vamos a adivinar' in step and not page.evaluate(HIGHLIGHTED)
            and p.locator('#intent-options button').count() >= 2, step)
    r.shot(page, 'turnos-2-sin-control-claro')
    p.locator('#intent-options button').first.click()
    r.check('guía (simulación): a fallback option that opens a tool shows it (the reduced panel does not hide it)', p.locator('#summary-out').is_visible())

    page.locator('nav a', has_text='Servicios').click()
    page.wait_for_url('**/servicios.html')
    p = panel(page)
    ok, step = wait_text(p.locator('#intent-step'), 'Turnos', timeout=10)
    r.check('turnos: the objective is kept when moving to another section of the same site', ok and 'sacar un turno' in p.locator('#intent-now').inner_text(), step)
    r.check('turnos: on arrival the pertinent link is highlighted, not «Turnos de otros organismos» or WhatsApp',
            page.evaluate(HIGHLIGHTED) == ['Turnos'], page.evaluate(HIGHLIGHTED))
    r.check('turnos: a disabled «Sacar turno» button is not recommended', 'Sacar turno' not in p.locator('#intent-options').inner_text())
    r.check('turnos: the explanation says where the link leads (same site)', 'otra sección de este sitio' in p.locator('#intent-limit').inner_text(),
            p.locator('#intent-limit').inner_text())
    page.mouse.click(5, 300)
    ok, _ = wait_text(p.locator('#obs-status'), 'Midiendo')
    struggle(page)
    shown = wait_offer(p)
    why = p.locator('#offer-why').inner_text() if shown else p.locator('#obs-signals').inner_text()
    r.check('turnos: combined difficulty signals produce an automatic offer about the objective',
            shown and 'sacar un turno' in p.locator('#offer-text').inner_text(), why)
    r.shot(page, 'turnos-3-oferta')
    if shown:
        p.locator('#offer-no').click()
        r.check('turnos: the offer can be rejected', p.locator('#offer').is_hidden())
        time.sleep(4)
        r.check('turnos: no new offer right after rejecting', p.locator('#offer').is_hidden())
    p.locator('#guide-exit').click()
    p.locator('#need-help').click()
    r.check('turnos: «Necesito ayuda» still gives the next step after rejecting the offer',
            '«Turnos»' in p.locator('#intent-step').inner_text() and page.evaluate(HIGHLIGHTED) == ['Turnos'])
    secondary(p)  # measurement controls are among the secondary tools while guiding
    expand(p, 'details:has(#obs-consent)')
    p.locator('#obs-pause').click()
    ok, text = wait_text(p.locator('#obs-status'), 'pausada')
    r.check('turnos: the person can pause measurement (no automatic offers while paused)', ok, text)
    p.locator('#close').click()
    time.sleep(0.5)
    session = storage(worker, 'session')
    r.check('turnos: closing removes the panel, the highlight and the stored objective',
            panel(page).count() == 0 and not page.evaluate(HIGHLIGHTED) and not any(k.startswith('assist:') for k in session), session)
    page.close()

    # Accepted offer and the full route up to just before the final submission.
    page = ctx.new_page()
    page.goto(base + 'servicios.html')
    activate(worker, page)
    p = panel(page)
    p.locator('#intent-q').fill('Quiero sacar un turno')
    p.locator('#intent-q').press('Enter')
    r.check('turnos: the objective can be typed in the person\'s words', 'sacar un turno' in p.locator('#intent-now').inner_text())
    session = json.dumps(storage(worker, 'session'), ensure_ascii=False)
    r.check('turnos: only the objective code is kept, never the typed words', '"intent": "turno"' in session and 'Quiero' not in session, session)
    ok, text = start_measuring(p, page)
    secondary(p)  # the person leaves «Más ayudas» open
    struggle(page)
    shown = wait_offer(p)
    r.check('turnos (accept): automatic offer appears', shown, p.locator('#obs-signals').inner_text())
    if shown:
        p.locator('#offer-yes').click()
    r.check('guía (simulación): accepting help returns to the reduced panel even if «Más opciones» was open',
            p.locator('#guide-more').inner_text() == 'Más opciones' and not p.locator('#tools').is_visible())
    step = p.locator('#intent-step').inner_text()
    r.check('turnos (accept): accepting highlights a pertinent control and explains a concrete next step',
            'Usá el enlace «Turnos»' in step and page.evaluate(HIGHLIGHTED) == ['Turnos'] and p.locator('#choices').is_hidden(), step)
    r.shot(page, 'turnos-4-aceptada')
    page.locator('[data-navega-focus]').click()  # the person uses the highlighted link
    page.wait_for_url('**/turnos.html')
    p = panel(page)
    ok, step = wait_text(p.locator('#intent-step'), 'Pedir turno online', timeout=10)
    r.check('turnos: next section, next step: «Pedir turno online» (not «Consultar» or «Cancelar»)', ok and page.evaluate(HIGHLIGHTED) == ['Pedir turno online'], step)
    other = p.locator('#intent-options button', has_text='WhatsApp')
    r.check('turnos: the WhatsApp route is offered as another option', other.count() == 1)
    if other.count():
        other.click()
        r.check('turnos: choosing WhatsApp explains that the assistance cannot follow there',
                'no puede acompañarte dentro de WhatsApp' in p.locator('#intent-limit').inner_text(), p.locator('#intent-limit').inner_text())
        r.shot(page, 'turnos-5-whatsapp')
    page.locator('a', has_text='Pedir turno online').click()
    page.wait_for_url('**/solicitar.html')
    p = panel(page)
    ok, step = wait_text(p.locator('#intent-step'), 'Especialidad', timeout=10)
    r.check('turnos: on the request form, the appointment form is guided (not the site search)',
            ok and page.evaluate("document.querySelector('[data-navega-focus]')?.id") == 'especialidad', step)
    prog0 = p.locator('#intent-progress').inner_text()
    r.check('utilidad (simulación): distingue elecciones pendientes y respondidas en el formulario',
            p.locator('#intent-progress').is_visible() and 'Ahora:' in prog0 and 'Pendiente:' in prog0, prog0)
    compact = p.evaluate("""host => { const d = host.shadowRoot, v = el => !!el && el.getClientRects().length > 0;
      const shown = [...d.querySelectorAll('#body button, #body summary, #body input')].filter(v).map(b => b.textContent.trim() || b.id);
      return {shown, step: v(d.getElementById('intent-step')), tools: v(d.getElementById('tools')), pick: v(d.getElementById('pick'))}; }""")
    r.check('guía (simulación): while guiding, the panel shows one instruction, pause/exit and «Más opciones»; the other tools are folded away',
            compact['step'] and not compact['tools'] and not compact['pick'] and len(compact['shown']) <= 4, compact['shown'])
    r.shot(page, 'turnos-6-formulario')
    page.go_back()
    page.wait_for_url('**/turnos.html')
    p = panel(page)
    ok, step = wait_text(p.locator('#intent-step'), 'Pedir turno online', timeout=10)
    r.check('guía (simulación): going back, the guide follows the page it is on («Pedir turno online» again)', ok and page.evaluate(HIGHLIGHTED) == ['Pedir turno online'], step)
    page.locator('a', has_text='Pedir turno online').click()
    page.wait_for_url('**/solicitar.html')
    p = panel(page)
    wait_text(p.locator('#intent-step'), 'Especialidad', timeout=10)
    secondary(p)
    expand(p, '#tools')
    p.locator('#h-form').click()
    if p.locator('#form-choose').is_visible():
        p.locator('#form-options button', has_text='Solicitar turno').click()
    r.check('turnos: «Más opciones» abre la guía campo por campo cuando se necesita', p.locator('#form-out').is_visible(), p.locator('#form-step').inner_text())
    p.locator('#guide-more').click()  # back to the reduced panel
    page.evaluate("() => { const host = document.querySelector('body > div[data-navega-own]'); window.__panelClicks = 0; document.addEventListener('click', e => { if (e.composedPath().includes(host)) window.__panelClicks++; }, true); }")
    tip_js = TIP_JS
    person = [('Especialidad', lambda: page.locator('#especialidad').select_option('Pediatría')),
              ('Día', lambda: page.locator('input[value="lunes"]').check()),
              ('Modalidad', lambda: page.locator('input[value="video"]').check()),
              ('Nombre y apellido', lambda: (page.locator('#nombre').fill('Persona de Prueba'), page.keyboard.press('Tab'))),
              ('DNI', None),
              ('Teléfono', None),
              ('Obra social (escribí «ninguna» si no tenés)', lambda: (page.locator('#obra').fill('ninguna'), page.keyboard.press('Tab')))]
    order_ok, empty_ok, enabled_ok, group_ok, tip_ok, seen, tips, empties = True, True, True, True, True, [], [], []
    for i, (name, act) in enumerate(person):
        needle = name.split(' (')[0]
        ok, step = wait_text(p.locator('#intent-step'), needle, timeout=5)
        if not ok:
            ok, step = wait_text(p.locator('#intent-step'), needle.lower(), timeout=2)
        seen.append(step)
        order_ok &= ok
        time.sleep(0.4)
        t = page.evaluate(tip_js)
        tips.append(t)
        tip_ok &= t['shown'] and t['apart'] and t['through'] and t['near'] and (name.split(' (')[0].lower() in t['text'].lower())
        enabled_ok &= page.evaluate("() => !document.querySelector('[data-navega-focus]').disabled")
        group_ok &= name not in ('Día', 'Modalidad') or (page.evaluate("document.querySelector('[data-navega-focus]').tagName") == 'FIELDSET' and 'Elegí una opción' in step)
        empty_ok &= page.evaluate("() => { const el = document.querySelector('[data-navega-focus]'); if (el.matches('fieldset')) return !el.querySelector('input:checked'); return el.type === 'radio' ? !document.querySelector(`input[name='${el.name}']:checked`) : !el.value; }")
        if name == 'Modalidad':
            same = page.evaluate("document.querySelector('[data-navega-focus]')?.tagName")
            page.locator('#nombre').focus(); page.keyboard.press('Tab')  # moving around without choosing
            time.sleep(0.8)
            r.check('guía (simulación): a choice group does not advance until the person chooses', '«Modalidad»' in p.locator('#intent-step').inner_text() and same == 'FIELDSET'
                    and not page.evaluate("document.querySelector('input[name=modalidad]:checked')"), p.locator('#intent-step').inner_text())
        if name == 'DNI':
            page.locator('#dni').fill('12.345.678')
            page.keyboard.press('Tab')
            ok, err = wait_text(p.locator('#intent-step'), 'Corregí «DNI»', timeout=5)
            time.sleep(0.5)
            covers = page.evaluate("""() => { const host = [...document.querySelectorAll('[data-navega-own]')].find(h => h.shadowRoot?.getElementById('tip'));
              const t = host.shadowRoot.getElementById('tip').getBoundingClientRect(), m = document.getElementById('dni-error').getBoundingClientRect();
              return !(t.right <= m.left || t.left >= m.right || t.bottom <= m.top || t.top >= m.bottom); }""")
            r.check('guía (simulación): the instruction does not cover the site\'s error message', not covers)
            r.check('guía (simulación): a site validation error comes first: it explains the site message and marks the field (text alone is not correct)',
                    ok and '7 u 8 números' in err and page.evaluate("document.querySelector('[data-navega-focus]')?.id") == 'dni', err)
            r.shot(page, 'guia-error-dni')
            page.locator('#dni').fill('00000000')
            page.keyboard.press('Tab')
        if name == 'Teléfono':
            page.locator('#telefono').fill('abc')
            page.keyboard.press('Tab')
            time.sleep(0.8)
            r.check('guía (simulación): a value the browser rejects (type/format) does not count as answered', '«Teléfono»' in p.locator('#intent-step').inner_text(), p.locator('#intent-step').inner_text())
            p.locator('#guide-pause').click()
            page.locator('#telefono').fill('0000000000')
            page.keyboard.press('Tab')
            time.sleep(0.8)
            paused = '«Teléfono»' in p.locator('#intent-step').inner_text() and not page.evaluate(tip_js)['shown']
            p.locator('#guide-pause').click()
            ok, _ = wait_text(p.locator('#intent-step'), 'obra social', timeout=5)
            r.check('guía (simulación): «Pausar» stops following (no tip, no changes); «Reanudar» picks up from the page state', paused and ok)
        if act:
            act()
    panel_clicks = page.evaluate('window.__panelClicks')
    r.check('guía (simulación): each step follows the page state with no «Siguiente paso» (a read-only prefilled field is skipped)', order_ok, ' / '.join(s.split('Siguiente paso: ')[-1][:40] for s in seen))
    r.check('guía (simulación): the short instruction is next to the highlighted element, never over it, another field or the panel, and lets clicks through', tip_ok, tips)
    aria = [s for s in seen if '«Modalidad»' in s or 'obra social' in s.lower()]
    r.check('turnos: fields and groups marked only with aria-required are recommended as next step, not skipped',
            len(aria) == 2, aria)
    r.check('turnos: NAVEGA-IA never filled a field (each was empty when highlighted)', empty_ok)
    r.check('turnos: no disabled control is highlighted', enabled_ok)
    r.check('turnos: a choice group is highlighted as a whole and the panel says any available option is fine', group_ok)
    ok, step = wait_text(p.locator('#intent-step'), '«Confirmar turno»', timeout=5)
    r.check('turnos: at the end it stops before the final submission and leaves the decision to the person',
            ok and 'decidí' in step and 'Vos decidís' in p.locator('#intent-limit').inner_text()
            and page.evaluate(HIGHLIGHTED) == ['Confirmar turno'], step)
    r.check('guía (simulación): from acceptance to the final step, the only panel clicks were pause and resume (2), not one per field', panel_clicks == 2, panel_clicks)
    r.check('turnos: nothing was submitted', page.evaluate('window.__submits') == 0)
    r.shot(page, 'turnos-7-antes-del-envio')
    page.evaluate("document.getElementById('confirmar').disabled = true")
    ok, step = wait_text(p.locator('#intent-step'), 'desactivado', timeout=5)
    r.check('turnos: a disabled submit button is not recommended; the panel says it is not available yet',
            ok and not page.evaluate(HIGHLIGHTED), step)
    page.evaluate("document.getElementById('confirmar').disabled = false")
    ok, step = wait_text(p.locator('#intent-step'), '«Confirmar turno»', timeout=5)
    r.check('guía (simulación): when the site enables the submit button again, the guide updates by itself', ok, step)
    # Regression: clearing a text field marked only with aria-required="true" must return the guide to that field,
    # never keep recommending «Confirmar turno» and never store the typed content.
    page.locator('#obra').click()
    page.locator('#obra').fill('')
    page.keyboard.press('Tab')
    ok_cleared, step_cleared = wait_text(p.locator('#intent-step'), 'obra social', timeout=5)
    hi_cleared = page.evaluate("document.querySelector('[data-navega-focus]')?.id || ''")
    stored_blob = json.dumps(worker.evaluate("async () => ({s: await chrome.storage.session.get(null), l: await chrome.storage.local.get(null)})"))
    r.check('guía (simulación): al vaciar un campo con solo aria-required="true", vuelve a señalarlo y no recomienda «Confirmar turno»',
            ok_cleared and 'Confirmar turno' not in step_cleared and 'Ya completaste' not in step_cleared
            and hi_cleared == 'obra' and 'ninguna' not in stored_blob.lower(),
            f'{step_cleared} | focus={hi_cleared}')
    page.evaluate("document.getElementById('obra').closest('p,div,label')?.remove(); document.getElementById('obra')?.remove(); document.querySelector('label[for=obra]')?.remove()")
    page.evaluate("document.getElementById('telefono').value = ''; document.getElementById('telefono').dispatchEvent(new Event('change', {bubbles: true}))")
    page.locator('#telefono').focus(); page.keyboard.press('Tab')
    ok, step = wait_text(p.locator('#intent-step'), '«Teléfono»', timeout=5)
    r.check('guía (simulación): when the page changes (a field is emptied, another disappears), the guide updates to the real state', ok, step)
    # A radio group marked only with aria-required is still announced as required by the field-by-field guide.
    page.evaluate("document.querySelectorAll('input[name=dia]').forEach(r => { r.required = false; r.setAttribute('aria-required', 'true'); })")
    secondary(p)
    expand(p, '#tools')
    p.locator('#h-form').click()
    while '«Día»' not in p.locator('#form-step').inner_text() and p.locator('#form-prev').is_enabled():
        p.locator('#form-prev').click()
    while '«Día»' not in p.locator('#form-step').inner_text() and p.locator('#form-next').is_enabled():
        p.locator('#form-next').click()
    r.check('turnos: a radio group with aria-required is announced as required', '«Día» (obligatorio)' in p.locator('#form-step').inner_text(), p.locator('#form-step').inner_text())
    page.close()


def coverage_alternatives_flow(ctx, worker, url, r):
    """Verify plainFieldInstruction() only mentions coverage alternatives when a real visible enabled control exists,
    and treats text inputs as «Completá» (never «Elegí»)."""
    page = ctx.new_page()
    page.goto(url + 'tests/e2e/turnos/solicitar.html')
    page.set_content("""<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Solo obra social</title></head><body>
      <h1>Solicitar turno</h1>
      <form id="f">
        <p><label for="os">Obra social</label> <input id="os" name="os" type="text" required></p>
        <p id="alt-wrap" hidden><label><input id="alt" type="checkbox"> Pido turno sin obra social</label></p>
        <button type="submit">Confirmar turno</button>
      </form>
    </body></html>""")
    activate(worker, page)
    p = panel(page)
    p.locator('#intent-turno').click()
    ok1, step1 = wait_text(p.locator('#intent-step'), 'Obra social', timeout=5)
    r.check('cobertura (sin alternativa): campo de texto indica «Completá» y no inventa opción sin obra social',
            ok1 and 'Completá «Obra social»' in step1 and 'Elegí' not in step1
            and 'sin obra social' not in step1.lower() and 'particular' not in step1.lower(), step1)
    # Visible but disabled alternative must still NOT be mentioned.
    page.evaluate("() => { document.getElementById('alt-wrap').hidden = false; document.getElementById('alt').disabled = true; }")
    time.sleep(0.8)
    step_dis = p.locator('#intent-step').inner_text()
    r.check('cobertura (alternativa desactivada): no menciona un control desactivado',
            'Completá «Obra social»' in step_dis and 'sin obra social' not in step_dis.lower(), step_dis)
    # Real, visible and enabled alternative IS mentioned, while still using «Completá» for the text field.
    page.evaluate("() => { document.getElementById('alt').disabled = false; }")
    ok2, step2 = wait_text(p.locator('#intent-step'), 'Pido turno sin obra social', timeout=5)
    r.check('cobertura (con alternativa real visible): indica «Completá» y menciona el control real disponible',
            ok2 and 'Completá «Obra social»' in step2 and 'Elegí' not in step2
            and 'Pido turno sin obra social' in step2, step2)
    page.close()


def proactive_difficulty_flow(ctx, worker, url, r):
    """Controlled reproducible sequence: reading pause alone does NOT trigger offer -> concrete difficulty
    (validation errors + retries) triggers contextual offer -> accepting opens direct guidance -> resolving
    advances automatically without auto-submitting."""
    page = ctx.new_page()
    page.goto(url + 'tests/e2e/turnos/solicitar.html')
    page.evaluate("document.getElementById('turno').addEventListener('submit', e => { e.preventDefault(); window.__submits = (window.__submits || 0) + 1; }); window.__submits = 0;")
    activate(worker, page)
    p = panel(page)
    start_measuring(p, page)
    # 1. Reading pause alone (> 15s window) must NOT trigger an automatic offer.
    time.sleep(16.5)
    r.check('proactiva (controlada · pausa sola): una pausa de lectura sola no dispara la oferta automática',
            not p.locator('#offer').is_visible(), p.locator('#offer-text').inner_text() if p.locator('#offer').is_visible() else 'oculta')
    # 2. Concrete difficulty: user fills initial fields, hits DNI validation error and retries without clicking «Sacar un turno».
    page.locator('#especialidad').select_option('Pediatría')
    page.locator('input[value="lunes"]').check()
    page.locator('input[value="video"]').check()
    page.locator('#nombre').fill('Persona de Prueba')
    for bad_val in ('12.345.678', '12.345', '12 345 678'):
        page.locator('#dni').fill(bad_val)
        page.keyboard.press('Tab')
        page.locator('#confirmar').click()
        time.sleep(0.25)
        page.locator('#confirmar').click()
        time.sleep(0.25)
        page.locator('#dni').click()
        time.sleep(0.25)
    try:
        p.locator('#offer').wait_for(state='visible', timeout=18000)
        title = p.locator('#offer-text').inner_text()
        ok_offer = 'DNI' in title
    except Exception:
        title = 'oculta'
        ok_offer = False
    r.check('proactiva (controlada · dificultad concreta): oferta automática contextual refiere al obstáculo real («DNI»)',
            ok_offer and p.locator('#offer').is_visible() and 'corregir' in title.lower(), title)
    r.shot(page, 'proactiva-1-oferta-dni')
    # 3. Accepting the offer opens direct contextual guidance on DNI without extra setup clicks.
    p.locator('#offer-yes').click()
    ok_guide, step_dni = wait_text(p.locator('#intent-step'), 'Corregí «DNI»', timeout=6)
    r.check('proactiva (controlada · aceptación): aceptar lleva directo a corregir «DNI» con el mensaje real del sitio',
            ok_guide and '7 u 8 números' in step_dni and page.evaluate("document.querySelector('[data-navega-focus]')?.id") == 'dni', step_dni)
    r.shot(page, 'proactiva-2-guia-dni')
    # 4. Resolving the obstacle advances automatically to the next step and stops before final submit.
    page.locator('#dni').fill('00000000')
    page.keyboard.press('Tab')
    ok_next, step_next = wait_text(p.locator('#intent-step'), '«Teléfono»', timeout=6)
    r.check('proactiva (controlada · resolución): al corregir DNI, la guía continúa sola al siguiente campo («Teléfono»)',
            ok_next and page.evaluate("document.querySelector('[data-navega-focus]')?.id") == 'telefono', step_next)
    page.locator('#telefono').fill('01100000000')
    page.keyboard.press('Tab')
    page.locator('#obra').fill('ninguna')
    page.keyboard.press('Tab')
    ok_end, step_end = wait_text(p.locator('#intent-step'), '«Confirmar turno»', timeout=6)
    r.check('proactiva (controlada · continuación): llega a revisión previa sin enviar automáticamente',
            ok_end and page.evaluate('window.__submits') == 0 and page.evaluate(HIGHLIGHTED) == ['Confirmar turno'], step_end)
    r.shot(page, 'proactiva-3-continuacion')
    page.close()


def list_states_flow(ctx, worker, url, r):
    """Simulated list that the site loads later: loading, error, empty, too slow, and available (the person chooses)."""
    base = url + 'tests/e2e/turnos/lista.html'
    for estado, expect in (('error', 'error al cargar'), ('vacia', 'está vacía')):
        page = ctx.new_page()
        page.goto(f'{base}?estado={estado}')
        activate(worker, page)
        p = panel(page)
        p.locator('#intent-turno').click()
        loading = p.locator('#intent-step').inner_text()
        ok, step = wait_text(p.locator('#intent-step'), expect, timeout=12)
        r.check(f'lista ({estado}): while loading it waits and says so, then reports the state; nothing highlighted',
                'todavía está cargando' in loading and ok and not page.evaluate(HIGHLIGHTED), f'{loading} -> {step}')
        page.close()
    page = ctx.new_page()
    page.goto(f'{base}?estado=lenta')
    activate(worker, page)
    p = panel(page)
    start_measuring(p, page)
    ok, text = wait_text(p.locator('#obs-status'), 'el sitio está cargando', timeout=6)
    r.check('lista (lenta): while the site is loading, measurement is suspended (the wait is not difficulty)', ok, text)
    p.locator('#intent-turno').click()
    ok, step = wait_text(p.locator('#intent-step'), 'sigue cargando después de 15 s', timeout=25)
    r.check('lista (lenta): the wait is bounded; after 15 s it says the site is still loading and offers options',
            ok and p.locator('#intent-options button').count() >= 1, step)
    page.close()
    page = ctx.new_page()
    page.goto(f'{base}?estado=lista')
    activate(worker, page)
    p = panel(page)
    p.locator('#intent-turno').click()
    ok, step = wait_text(p.locator('#intent-step'), '¿Cuál necesitás?', timeout=12)
    r.check('lista: once loaded, several «Sacar turno» ask the person to choose; nothing is chosen for them',
            ok and 'Hay 4 opciones' in step and not page.evaluate(HIGHLIGHTED), step)
    p.locator('#intent-filter').fill('pedia')
    names = [b.inner_text() for b in p.locator('#intent-options button').all()]
    r.check('lista: the panel filter narrows the options by row text; the site filter is offered too',
            sum('Pediatría' in n for n in names) == 1 and not any('Odontología' in n for n in names) and any('filtro del sitio' in n for n in names), names)
    p.locator('#intent-filter').fill('vacunacion')
    names = [b.inner_text() for b in p.locator('#intent-options button').all()]
    r.check('lista: the filter searches the whole row, beyond the shortened label', sum('Pediatría' in n for n in names) == 1, names)
    ok, text = start_measuring(p, page)
    r.check('lista: a completed progress indicator on the page is not taken as loading (measurement runs)', ok, text)
    p.locator('#intent-options button', has_text='Pediatría').click()
    step = p.locator('#intent-step').inner_text()
    marked_row = page.evaluate("document.querySelector('[data-navega-focus]')?.closest('tr')?.innerText || ''")
    r.check('lista: the chosen row\'s control is highlighted, with its context', 'Pediatría' in marked_row and 'de «Pediatría' in step, step)
    page.close()


def real_turnos_flow(ctx, worker, r):
    """Real public site, up to the Mi Argentina login. Nothing is typed or sent; no session is started."""
    page = ctx.new_page()
    page.goto('https://www.argentina.gob.ar/turnos', wait_until='domcontentloaded', timeout=45000)
    page.evaluate("window.__submits = 0; document.addEventListener('submit', e => { window.__submits++; e.preventDefault(); }, true)")
    activate(worker, page)
    p = panel(page)
    p.locator('#intent-turno').click()
    ok, step = wait_text(p.locator('#intent-step'), '¿Cuál necesitás?', timeout=20)
    r.check('argentina.gob.ar/turnos: the list of trámites is recognized; the person is asked to choose (nothing highlighted)',
            ok and not page.evaluate(HIGHLIGHTED), step)
    ok, text = start_measuring(p, page)
    for _ in range(4):
        page.locator('main h1').first.click()
        time.sleep(0.7)
    for target in ('#a', '#b', '#a', '#b'):
        page.evaluate("h => { location.hash = h; }", target)
        time.sleep(0.4)
    page.go_back()
    time.sleep(0.4)
    for y in (900, 0, 1200, 0, 900, 0):
        page.mouse.wheel(0, y - page.evaluate('scrollY'))
        time.sleep(0.5)
    shown = wait_offer(p)
    r.check('argentina.gob.ar/turnos: combined difficulty signals produce the automatic offer', shown, p.locator('#obs-signals').inner_text())
    if shown:
        p.locator('#offer-yes').click()
    ok, step = wait_text(p.locator('#intent-step'), '¿Cuál necesitás?', timeout=10)
    first = p.locator('#intent-options button').first.inner_text()
    word = next((w for w in first.split() if len(w) > 6), first.split()[0])
    p.locator('#intent-filter').fill(word)
    try:
        p.locator('#intent-options button').first.click(timeout=8000)
    except Exception:
        r.shot(page, 'real-debug')
        print('DEBUG', word, '|', p.locator('#intent-out').inner_text()[:600], '|', p.locator('#intent-options').inner_html()[:300])
        raise
    step, limit = p.locator('#intent-step').inner_text(), p.locator('#intent-limit').inner_text()
    href = page.evaluate("document.querySelector('[data-navega-focus]')?.href || ''")
    r.check('argentina.gob.ar/turnos: after accepting and choosing, a real «Sacar turno» of that row is highlighted',
            'seleccionTurno' in href and 'Sacar turno' in step, f'{step} | {href}')
    r.check('argentina.gob.ar/turnos: it explains the other site, the new tab, how to re-activate and that login is next',
            all(t in limit for t in ('turnos.argentina.gob.ar', 'pestaña nueva', 'Activar en esta página', 'Mi Argentina')), limit)
    time.sleep(0.6)
    t = page.evaluate(TIP_JS)
    r.check('guía (sitio real): the short instruction is next to the real «Sacar turno», not over it or the panel, and lets clicks through',
            t['shown'] and t['apart'] and t['through'] and 'Sacar turno' in t['text'], t)
    r.shot(page, 'real-1-tramite-elegido')
    with ctx.expect_page() as popup:
        page.locator('[data-navega-focus]').click()  # the person uses the highlighted link
    login = popup.value
    try:
        login.wait_for_url('**://id.argentina.gob.ar/**', timeout=45000)  # turnos.argentina.gob.ar → mi.argentina.gob.ar → id.argentina.gob.ar
    except Exception:
        pass
    login.wait_for_load_state('domcontentloaded')
    time.sleep(2)
    r.check('Mi Argentina: the route reaches the login page (id.argentina.gob.ar)', 'id.argentina.gob.ar' in login.url, login.url[:80])
    r.check('the original tab keeps the assistance; the new tab has none until re-activated',
            panel(page).count() == 1 and panel(login).count() == 0)
    login.evaluate("window.__submits = 0; document.addEventListener('submit', e => { window.__submits++; e.preventDefault(); }, true)")
    activate(worker, login)
    pl = panel(login)
    pl.locator('#intent-turno').click()
    step, limit = pl.locator('#intent-step').inner_text(), pl.locator('#intent-limit').inner_text()
    r.check('Mi Argentina: re-activated, it says this is the login, that the person signs in, and that it is not the appointment yet',
            'inicio de sesión de Mi Argentina' in step and 'lo hacés vos' in step and 'no es tener el turno' in limit and not login.evaluate(HIGHLIGHTED), f'{step} | {limit}')
    r.shot(login, 'real-2-mi-argentina')
    r.check('Mi Argentina: nothing typed or submitted', login.evaluate("window.__submits") == 0 and
            login.evaluate("[...document.querySelectorAll('input')].every(i => !i.value || i.type === 'hidden')"))
    login.close()
    page.close()


def narrow_zoom_and_errors_flow(ctx, worker, url, r):
    """Simulación: ventana angosta (420x640) y zoom aumentado (140%), verificando scroll y tooltip sobre errores."""
    page = ctx.new_page()
    page.set_viewport_size({'width': 420, 'height': 640})
    page.goto(url + 'tests/e2e/turnos/solicitar.html')
    page.evaluate("document.documentElement.style.zoom = '1.4'")
    activate(worker, page)
    p = panel(page)
    p.locator('#intent-turno').click()
    time.sleep(0.8)

    def layout_ok():
        return page.evaluate("""() => {
          const el = document.querySelector('[data-navega-focus]');
          const panel = document.querySelector('body > div[data-navega-own]')?.getBoundingClientRect();
          const tip = document.querySelector('body > div[data-navega-tip]')?.shadowRoot?.querySelector('.tip');
          const er = el?.getBoundingClientRect();
          const ov = (a, b) => a && b && a.width > 0 && a.height > 0 && b.width > 0 && b.height > 0 &&
            a.right > b.left && a.left < b.right && a.bottom > b.top && a.top < b.bottom;
          const errId = el?.getAttribute('aria-errormessage') || el?.getAttribute('aria-describedby') || '';
          const errEl = errId.split(/\\s+/).map(id => id && document.getElementById(id)).find(e => e && e.getBoundingClientRect().height > 0);
          const tipRect = tip && !tip.hidden ? tip.getBoundingClientRect() : null;
          return {
            hasEl: !!el,
            elCoveredByPanel: ov(er, panel),
            tipShown: !!tipRect,
            tipCoversEl: ov(tipRect, er),
            tipCoversErr: ov(tipRect, errEl?.getBoundingClientRect()),
            tipCoversPanel: ov(tipRect, panel),
            elInView: !!er && er.top >= 0 && er.bottom <= innerHeight,
          };
        }""")

    # Advance through Specialty -> Dia -> Modalidad -> Nombre -> DNI (triggering validation error)
    page.locator('#especialidad').select_option(index=1)
    time.sleep(0.7)
    page.locator('input[name="dia"]:not(:disabled)').first.check()
    time.sleep(0.7)
    page.locator('input[name="modalidad"]:not(:disabled)').first.check()
    time.sleep(0.7)
    page.locator('#nombre').fill('Ana Prueba')
    page.locator('#nombre').blur()
    time.sleep(0.8)
    s_narrow = layout_ok()
    r.check('ventana angosta + zoom 140%: el campo siguiente (#dni) no queda tapado por el panel tras auto-scroll',
            s_narrow['hasEl'] and not s_narrow['elCoveredByPanel'], s_narrow)

    # Trigger DNI validation error in narrow + zoomed viewport
    page.locator('#dni').fill('123')
    page.locator('#dni').blur()
    time.sleep(0.9)
    s_err = layout_ok()
    r.check('ventana angosta + zoom 140%: la ayuda nunca tapa el campo activo ni su mensaje de error',
            s_err['hasEl'] and not s_err['tipCoversEl'] and not s_err['tipCoversErr'] and not s_err['tipCoversPanel'], s_err)
    r.shot(page, 'narrow-zoom-dni-error')

    # Fix DNI and verify changing an earlier choice (#especialidad -> empty) updates the guide automatically
    page.locator('#dni').fill('30123456')
    page.locator('#dni').blur()
    time.sleep(0.8)
    page.locator('#especialidad').select_option('')
    time.sleep(0.8)
    step = p.locator('#intent-step').inner_text()
    r.check('cambio de elección previa: vaciar Especialidad hace que la guía vuelva automáticamente a Especialidad',
            'Especialidad' in step, step)
    if p.locator('#fold').get_attribute('aria-expanded') == 'false':
        p.locator('#fold').click()
    p.locator('#close').click()
    page.close()


def real_doctoralia_after_listing(page, r, panel_clicks, prefix='doctoralia'):
    """Steps 2-4 on Doctoralia starting from the real specialty listing (no personal data or booking created)."""
    p = panel(page)
    ok_persist, step2 = wait_text(p.locator('#intent-step'), 'horario', timeout=15)
    hi2 = page.evaluate("() => document.querySelector('[data-navega-focus]')?.innerText?.trim() || null")
    filter_btns = p.locator('#intent-options button', has_text='Ir al filtro:')
    r.check(f'{prefix} (2/4 listado): mantiene objetivo sola, no recomienda el primer horario y ofrece filtros reales del sitio',
            ok_persist and hi2 is None and filter_btns.count() >= 1,
            f'{step2} | hi={hi2} | filters={filter_btns.count()}')
    if filter_btns.count():
        filter_btns.first.click()
        time.sleep(0.5)
        hi_filter = page.evaluate("() => document.querySelector('[data-navega-focus]')?.innerText?.trim() || ''")
        r.check(f'{prefix} (2/4 filtros): el acceso al filtro resalta un control real disponible del sitio',
                bool(hi_filter), f'highlighted_filter={hi_filter}')
    r.shot(page, 'doctoralia-2-listado')

    # Step 3: Click a real available slot (chosen by the user, not auto-recommended) to reach «Datos relativos a la cita»
    avail_slot = page.locator('button.calendar-slot-available:visible, a.calendar-slot-available:visible').first
    avail_slot.scroll_into_view_if_needed(timeout=5000)
    avail_slot.click()
    page.wait_for_url('**/booking/**', timeout=30000)
    time.sleep(2.5)
    p = panel(page)
    ok_book, step3 = wait_text(p.locator('#intent-now'), 'sacar un turno', timeout=15)
    step3_text = p.locator('#intent-step').inner_text()
    r.check(f'{prefix} (3/4 datos de cita): mantiene objetivo sola tras elegir horario y explica la elección en lenguaje cotidiano',
            ok_book and ('booking' in page.url) and ('obra social' in step3_text.lower() or 'primera visita' in step3_text.lower()),
            f'{page.url} | {step3_text}')
    r.shot(page, 'doctoralia-3-datos-cita')

    # Verify Back navigation updates the guide to the listing page automatically
    page.go_back(wait_until='domcontentloaded', timeout=30000)
    time.sleep(2.0)
    p = panel(page)
    ok_back, step_back = wait_text(p.locator('#intent-step'), 'horario', timeout=15)
    r.check(f'{prefix} (volver atrás): al volver al listado, la guía actualiza sola al estado actual',
            ok_back, step_back)

    # Go forward again to booking screen and advance only using non-personal options («Pido turno sin obra social» + «Continuar») to reach auth screen
    page.go_forward(wait_until='domcontentloaded', timeout=30000)
    time.sleep(2.0)
    try:
        sin_os = page.locator('text=Pido turno sin obra social').first
        if sin_os.is_visible(timeout=3000):
            sin_os.click()
            time.sleep(1.2)
    except Exception:
        pass
    try:
        primera = page.locator('input[type="radio"]:checked')
        if primera.count() == 0:
            page.locator('input[type="radio"]').first.click(force=True)
            time.sleep(0.8)
    except Exception:
        pass
    p = panel(page)
    ok_review, step_review = wait_text(p.locator('#intent-step'), 'Revisá los datos del turno', timeout=12)
    rev_text = p.locator('#intent-review').inner_text() if p.locator('#intent-review').is_visible() else ''
    r.check(f'{prefix} (revisión previa): muestra resumen visible del turno y pasa a «Continuar» dejando la decisión a la persona',
            ok_review and 'Continuar' in step_review and 'Vos decidís' in p.locator('#intent-limit').inner_text() and bool(rev_text),
            f'{step_review} | review={rev_text[:160]}')
    r.shot(page, 'doctoralia-3b-revision')
    try:
        cont = page.locator('button:has-text("Continuar")').first
        cont.wait_for(state='visible', timeout=5000)
        for _ in range(10):
            if not cont.is_disabled():
                break
            time.sleep(0.3)
        if not cont.is_disabled():
            cont.click()
            page.wait_for_url('**/authentication/**', timeout=15000)
            time.sleep(2.0)
    except Exception:
        pass

    # Step 4: On authentication screen (email/SSO, no password field), verify login detection & observation pause
    p = panel(page)
    ok_auth, step4 = wait_text(p.locator('#intent-step'), 'inicio de sesión', timeout=12)
    limit4 = p.locator('#intent-limit').inner_text()
    page.mouse.click(5, 300)
    ok_pause, obs4 = wait_text(p.locator('#obs-status'), 'inicio de sesión', timeout=8)
    r.check(f'{prefix} (autenticación): la medición se pausa sola mientras la persona inicia sesión',
            ok_pause, obs4)
    no_inputs_filled = page.evaluate("[...document.querySelectorAll('input[type=\"email\"],input[type=\"password\"],input[type=\"text\"]')].every(i => !i.value)")
    r.check(f'{prefix} (4/4 autenticación): detecta login por correo/SSO, pausa observación y aclara que no es tener el turno',
            ok_auth and 'no es tener el turno' in limit4 and 'pausada' in limit4.lower() and no_inputs_filled,
            f'{page.url} | {step4} | {limit4} | panel_clicks={panel_clicks}')
    r.shot(page, 'doctoralia-4-autenticacion')


def click_doctoralia_specialty(page, r, shot_name='doctoralia-specialty-fail'):
    """Click the real visible «Médico clínico» specialty link on Doctoralia. Never falls back to page.goto."""
    for sel in ('#onetrust-accept-btn-handler', 'button:has-text("Aceptar")', '[aria-label="Cerrar"]'):
        try:
            btn = page.locator(sel).first
            if btn.is_visible(timeout=800):
                btn.click()
                time.sleep(0.4)
        except Exception:
            pass
    try:
        link = page.locator('a[href$="/medico-clinico"]:visible').first
        if not link.is_visible(timeout=4000):
            link = page.locator('a:has-text("Médico clínico"):visible').first
        link.wait_for(state='visible', timeout=8000)
        link.scroll_into_view_if_needed(timeout=5000)
        link.click(timeout=10000)
        page.wait_for_url('**/medico-clinico**', timeout=30000)
        return True, f'enlace del sitio -> {page.url}'
    except Exception as exc:
        r.shot(page, shot_name)
        try:
            diag = page.evaluate("""() => {
              const links = [...document.querySelectorAll('a')].filter(a => /m[eé]dico cl[ií]nico/i.test(a.textContent || '')).map(a => {
                const rc = a.getBoundingClientRect();
                const st = getComputedStyle(a);
                return {href: a.href, vis: rc.width > 0 && rc.height > 0 && st.visibility !== 'hidden' && st.display !== 'none',
                        rect: [Math.round(rc.x), Math.round(rc.y), Math.round(rc.width), Math.round(rc.height)]};
              });
              return {url: location.href, links: links.slice(0, 5)};
            }""")
        except Exception:
            diag = {'url': page.url}
        return False, f'falló clic en «Médico clínico» ({shot_name}.png): {exc} | diag={diag}'


def real_doctoralia_flow(ctx, worker, r):
    """Sitio real: Doctoralia Argentina (www.doctoraliar.com). No inventa datos personales ni genera reservas."""
    page = ctx.new_page()
    panel_clicks = 0
    page.goto('https://www.doctoraliar.com/', wait_until='domcontentloaded', timeout=45000)
    time.sleep(1.5)
    # Accept cookies banner if shown so the page is unobstructed
    for sel in ('#onetrust-accept-btn-handler', 'button:has-text("Aceptar")'):
        try:
            btn = page.locator(sel).first
            if btn.is_visible(timeout=1500):
                btn.click()
                time.sleep(0.5)
                break
        except Exception:
            pass

    activate(worker, page)
    p = panel(page)
    p.locator('#intent-turno').click()
    panel_clicks += 1
    time.sleep(1.0)
    step1 = p.locator('#intent-step').inner_text()
    hi1 = page.evaluate("document.querySelector('[data-navega-focus]')?.getAttribute('placeholder') || document.querySelector('[data-navega-focus]')?.tagName || ''")
    r.check('doctoralia (1/4 inicio): resalta el campo de especialidad para que la persona elija',
            bool(hi1) and ('especialidad' in step1.lower() or 'especialidad' in hi1.lower()), f'{step1} | {hi1}')
    r.shot(page, 'doctoralia-1-inicio')
    # Optional numeric measurement (local only) so the login pause can be verified; it is consent, not guidance.
    start_measuring(p, page)

    # Step 2: the person picks a specialty via the site itself (NO silent page.goto fallback).
    nav_ok, nav_detail = click_doctoralia_specialty(page, r, 'doctoralia-inicio-click-fail')
    r.check('doctoralia (recorrido completo · elección de especialidad): navega al listado real desde el sitio sin goto',
            nav_ok, nav_detail)
    if nav_ok:
        time.sleep(2.5)
        real_doctoralia_after_listing(page, r, panel_clicks, prefix='doctoralia')
        page.close()
        return

    # If the full-flow specialty selection failed, keep that failure explicit and run subsequent steps separately.
    page.close()
    sep = ctx.new_page()
    sep.goto('https://www.doctoraliar.com/medico-clinico', wait_until='domcontentloaded', timeout=45000)
    time.sleep(2.0)
    activate(worker, sep)
    sp = panel(sep)
    sp.locator('#intent-turno').click()
    start_measuring(sp, sep)
    time.sleep(1.5)
    real_doctoralia_after_listing(sep, r, panel_clicks=1, prefix='doctoralia (pasos posteriores aislados)')
    sep.close()


def minimal_permissions_flow(pw, args, r):
    """Verify the unmodified manifest (no <all_urls>): 0 host permissions initially, badge + 1-click resume, and single-origin continuity only."""
    orig_ext = ROOT / 'extension'
    manifest = json.loads((orig_ext / 'manifest.json').read_text(encoding='utf-8'))
    r.check('permisos mínimos (manifiesto original): sin host_permissions ni <all_urls>',
            'host_permissions' not in manifest and manifest.get('permissions') == ['activeTab', 'scripting', 'storage'],
            f"permissions={manifest.get('permissions')} host_permissions={manifest.get('host_permissions')}")

    # Part A: load the exact unmodified extension/ folder (0 granted origin permissions).
    flags = [f'--disable-extensions-except={orig_ext}', f'--load-extension={orig_ext}']
    if args.headless:
        flags.append('--headless=new')
    ctx = pw.chromium.launch_persistent_context(
        tempfile.mkdtemp(prefix='navega-minperm-'), headless=False, executable_path=args.chrome,
        args=flags, viewport={'width': 1280, 'height': 900})
    worker = ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event('serviceworker')
    perms0 = worker.evaluate("async () => await chrome.permissions.getAll()")
    r.check('permisos mínimos (instalación limpia): 0 orígenes autorizados al instalar',
            perms0.get('origins') == [], perms0)

    page = ctx.new_page()
    page.goto('https://www.doctoraliar.com/', wait_until='domcontentloaded', timeout=45000)
    time.sleep(1.5)
    for sel in ('#onetrust-accept-btn-handler', 'button:has-text("Aceptar")'):
        try:
            btn = page.locator(sel).first
            if btn.is_visible(timeout=1500):
                btn.click()
                time.sleep(0.5)
                break
        except Exception:
            pass
    no_bg_access = worker.evaluate("""async () => {
      const [tab] = await chrome.tabs.query({active: true});
      try {
        await chrome.scripting.executeScript({target: {tabId: tab.id}, func: () => 1});
        return {ok: true};
      } catch (e) {
        return {ok: false, err: String(e)};
      }
    }""")
    r.check('permisos mínimos (sin permiso de sitio): background no puede inyectar sin acción de la persona',
            no_bg_access.get('ok') is False, no_bg_access)

    # Seed the session objective as if the person activated via activeTab on doctoraliar.com, then navigate via real link.
    tab_id = worker.evaluate("async () => (await chrome.tabs.query({active: true}))[0].id")
    worker.evaluate("""async (tabId) => {
      await chrome.storage.session.set({
        ['assist:' + tabId]: {origin: 'https://www.doctoraliar.com', intent: 'turno'},
        'assist:recent': {origin: 'https://www.doctoraliar.com', intent: 'turno', tabId, leftOrigin: false, at: Date.now()}
      });
    }""", tab_id)
    nav_ok_a, nav_detail_a = click_doctoralia_specialty(page, r, 'minperm-medico-clinico-fail')
    if nav_ok_a:
        time.sleep(2.0)
        after_nav = worker.evaluate("""async (tabId) => {
          const s = await chrome.storage.session.get(['assist:' + tabId, 'assist:recent']);
          const badge = await chrome.action.getBadgeText({tabId});
          return {active: s['assist:' + tabId] || null, recent: s['assist:recent'] || null, badge};
        }""", tab_id)
        r.check('permisos mínimos (sin permiso de sitio): al cambiar de página conserva objetivo reciente y muestra badge «•» para retomar en 1 clic',
                after_nav['recent'] is not None and after_nav['recent'].get('intent') == 'turno' and after_nav['badge'] == '•',
                after_nav)
    else:
        r.check('permisos mínimos (sin permiso de sitio): al cambiar de página conserva objetivo reciente y muestra badge «•» para retomar en 1 clic',
                False, nav_detail_a)
    ctx.close()

    # Part B: single-origin permission ONLY for https://www.doctoraliar.com/* (never <all_urls>)
    single_ext = Path(tempfile.mkdtemp(prefix='navega-single-origin-'))
    shutil.copytree(orig_ext, single_ext, dirs_exist_ok=True)
    m_single = json.loads((single_ext / 'manifest.json').read_text(encoding='utf-8'))
    m_single['host_permissions'] = ['https://www.doctoraliar.com/*']
    (single_ext / 'manifest.json').write_text(json.dumps(m_single), encoding='utf-8')
    flags_b = [f'--disable-extensions-except={single_ext}', f'--load-extension={single_ext}']
    if args.headless:
        flags_b.append('--headless=new')
    ctx_b = pw.chromium.launch_persistent_context(
        tempfile.mkdtemp(prefix='navega-single-'), headless=False, executable_path=args.chrome,
        args=flags_b, viewport={'width': 1280, 'height': 900})
    worker_b = ctx_b.service_workers[0] if ctx_b.service_workers else ctx_b.wait_for_event('serviceworker')
    perms_b = worker_b.evaluate("async () => await chrome.permissions.getAll()")
    r.check('permisos mínimos (solo 1 origen): únicamente https://www.doctoraliar.com/* autorizado, sin <all_urls>',
            perms_b.get('origins') == ['https://www.doctoraliar.com/*'], perms_b)
    # Verify an unrelated origin cannot be accessed
    other = ctx_b.new_page()
    other.goto('https://example.com/', wait_until='domcontentloaded', timeout=30000)
    other_access = worker_b.evaluate("""async () => {
      const [tab] = await chrome.tabs.query({active: true});
      try {
        await chrome.scripting.executeScript({target: {tabId: tab.id}, func: () => 1});
        return {ok: true};
      } catch (e) {
        return {ok: false, err: String(e)};
      }
    }""")
    r.check('permisos mínimos (solo 1 origen): otro dominio (example.com) sigue bloqueado para la extensión',
            other_access.get('ok') is False, other_access)
    other.close()
    # Run the full real Doctoralia flow with ONLY https://www.doctoraliar.com/*
    real_doctoralia_flow(ctx_b, worker_b, r)
    ctx_b.close()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--chrome', default=os.environ.get('CHROME_PATH'))
    parser.add_argument('--out', default=str(ROOT / 'tests' / 'e2e' / 'out'))
    parser.add_argument('--external', action='store_true')
    parser.add_argument('--doctoralia', action='store_true')
    parser.add_argument('--minimal-perms', action='store_true')
    parser.add_argument('--record-video', action='store_true')
    parser.add_argument('--headless', action='store_true')
    parser.add_argument('--only-turnos', action='store_true')
    args = parser.parse_args()
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    r = Report(out)
    if args.minimal_perms:
        with sync_playwright() as pw:
            minimal_permissions_flow(pw, args, r)
        (out / 'results.json').write_text(json.dumps(r.checks, indent=2, ensure_ascii=False), encoding='utf-8')
        passed = sum(c['ok'] for c in r.checks)
        print(f'{passed}/{len(r.checks)} checks passed')
        sys.exit(0 if passed == len(r.checks) else 1)
    ext = test_extension_dir()
    server, url = serve_fixture()
    with sync_playwright() as pw:
        flags = [f'--disable-extensions-except={ext}', f'--load-extension={ext}']
        if args.headless:
            flags.append('--headless=new')
        ctx_kwargs = dict(headless=False, executable_path=args.chrome, args=flags, accept_downloads=True,
                          viewport={'width': 1280, 'height': 900})
        if args.record_video:
            ctx_kwargs['record_video_dir'] = str(out / 'videos')
            ctx_kwargs['record_video_size'] = {'width': 1280, 'height': 900}
        ctx = pw.chromium.launch_persistent_context(tempfile.mkdtemp(prefix='navega-profile-'), **ctx_kwargs)
        worker = ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event('serviceworker')
        if not args.doctoralia:
            if not args.only_turnos:
                fixture_flow(ctx, worker, url, r)
                form_choice_flow(ctx, worker, url, r)
                lab_flow(ctx, url, r)
            turnos_flow(ctx, worker, url, r)
            coverage_alternatives_flow(ctx, worker, url, r)
            proactive_difficulty_flow(ctx, worker, url, r)
            narrow_zoom_and_errors_flow(ctx, worker, url, r)
            list_states_flow(ctx, worker, url, r)
        if args.doctoralia:
            real_doctoralia_flow(ctx, worker, r)
        if args.external:
            real_turnos_flow(ctx, worker, r)
            if not args.only_turnos:
                for site in EXTERNAL:
                    external_flow(ctx, worker, site, r)
        ctx.close()
    server.shutdown()
    (out / 'results.json').write_text(json.dumps(r.checks, indent=2, ensure_ascii=False), encoding='utf-8')
    failed = [c for c in r.checks if not c['ok']]
    print(f'{len(r.checks) - len(failed)}/{len(r.checks)} checks passed')
    sys.exit(1 if failed else 0)


if __name__ == '__main__':
    main()
