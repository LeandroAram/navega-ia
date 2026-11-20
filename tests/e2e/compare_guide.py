"""Before/after comparison of the guided route on the simulated appointment form.

Runs the same person actions with a given extension folder and counts the clicks on the NAVEGA-IA panel needed
to get from the first field to the stop before «Confirmar turno». Simulation only: nothing is sent.

    python3 tests/e2e/compare_guide.py --extension <folder> --label 0.5.0 --out /tmp/cmp
"""
import argparse
import json
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import run_e2e as e2e  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

VALUES = {'nombre': 'Persona de Prueba', 'dni': '00000000', 'telefono': '0000000000', 'obra': 'ninguna'}
PANEL_CONTROLS = """host => { const d = host.shadowRoot, v = el => !!el && el.getClientRects().length > 0;
  return [...d.querySelectorAll('#body button, #body summary, #body input, #body select')].filter(v).length; }"""


def person_acts(page):
    """What the person does with the highlighted element (fictitious data)."""
    el = page.locator('[data-navega-focus]')
    tag = el.evaluate('e => e.tagName.toLowerCase() + "#" + (e.id || e.name || "")')
    if tag.startswith('fieldset') or tag.startswith('input#') and el.get_attribute('type') == 'radio':
        group = el if tag.startswith('fieldset') else page.locator('fieldset', has=el)
        group.locator('input[type=radio]:not(:disabled)').first.check()
    elif tag.startswith('select'):
        el.select_option(index=1)
    else:
        el.fill(VALUES.get(tag.split('#')[1], 'dato de prueba'))
        page.keyboard.press('Tab')
    return tag


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--extension', required=True)
    parser.add_argument('--label', required=True)
    parser.add_argument('--chrome')
    parser.add_argument('--out', default='/tmp/navega-compare')
    args = parser.parse_args()
    out = Path(args.out); out.mkdir(parents=True, exist_ok=True)
    server, url = e2e.serve_fixture()
    ext = Path(args.extension)
    with sync_playwright() as pw:
        ctx = pw.chromium.launch_persistent_context(
            str(out / f'profile-{args.label}'), headless=False, executable_path=args.chrome,
            args=[f'--disable-extensions-except={ext}', f'--load-extension={ext}', '--headless=new'], viewport={'width': 1280, 'height': 900})
        worker = ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event('serviceworker')
        page = ctx.new_page()
        page.goto(url + 'tests/e2e/turnos/solicitar.html')
        e2e.activate(worker, page)
        p = e2e.panel(page)
        p.locator('#intent-turno').click()
        e2e.wait_text(p.locator('#intent-step'), 'Especialidad')
        time.sleep(0.6)
        first = {'panel_controls_visible': p.evaluate(PANEL_CONTROLS), 'instruction_next_to_field': page.evaluate(e2e.TIP_JS).get('shown', False)}
        page.screenshot(path=str(out / f'{args.label}-primer-paso.png'))
        clicks, steps, shots = 0, [], set()
        for _ in range(20):
            step = p.locator('#intent-step').inner_text()
            if 'si usar «Confirmar turno»' in step:
                break
            tag = person_acts(page)
            steps.append(tag)
            if 'fieldset' in tag and 'grupo' not in shots:
                shots.add('grupo')
            time.sleep(1.2)
            if p.locator('#intent-step').inner_text() == step:
                p.locator('#intent-next').click()  # the guide did not follow by itself: the person has to ask
                clicks += 1
                time.sleep(0.4)
        page.screenshot(path=str(out / f'{args.label}-antes-de-confirmar.png'))
        result = {'version': args.label, 'fields_answered': len(steps), 'panel_clicks_after_objective': clicks,
                  'reached_stop_before_submit': 'si usar «Confirmar turno»' in p.locator('#intent-step').inner_text(),
                  'submits': page.evaluate('window.__submits'), **first}
        ctx.close()
    server.shutdown()
    (out / f'{args.label}.json').write_text(json.dumps(result, indent=2, ensure_ascii=False), encoding='utf-8')
    print(json.dumps(result, ensure_ascii=False))


if __name__ == '__main__':
    main()
