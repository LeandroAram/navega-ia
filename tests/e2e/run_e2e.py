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


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--chrome', default=os.environ.get('CHROME_PATH'))
    parser.add_argument('--out', default=str(ROOT / 'tests' / 'e2e' / 'out'))
    parser.add_argument('--external', action='store_true')
    parser.add_argument('--headless', action='store_true')
    args = parser.parse_args()
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    r = Report(out)
    ext = test_extension_dir()
    server, url = serve_fixture()
    with sync_playwright() as pw:
        flags = [f'--disable-extensions-except={ext}', f'--load-extension={ext}']
        if args.headless:
            flags.append('--headless=new')
        ctx = pw.chromium.launch_persistent_context(tempfile.mkdtemp(prefix='navega-profile-'), headless=False,
                                                    executable_path=args.chrome, args=flags, accept_downloads=True,
                                                    viewport={'width': 1280, 'height': 900})
        worker = ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event('serviceworker')
        fixture_flow(ctx, worker, url, r)
        form_choice_flow(ctx, worker, url, r)
        lab_flow(ctx, url, r)
        if args.external:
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
