# checks the simulated trackpad buttons on the desktop page (URL env overrides the page): clicks each, reports whether the tiles or the workspace layers moved.
# needs the dev server (npm run dev) and a headless chromium; CHROME is its path. the screenshots go to the folder given.
# run: CHROME=<path to chrome-headless-shell> python3 tools/check-niri-gestures.py <folder>
# needs playwright for python (install in a venv, not in the project).
import json, os, sys
from playwright.sync_api import sync_playwright
URL = os.environ.get("URL", "http://localhost:5173/concepts/desktop/?state=rest")
def tiles(page):
    return page.evaluate("""() => [...document.querySelectorAll('.tile')].map(t => {
        const r = t.getBoundingClientRect(); return [t.dataset.id ?? t.className, Math.round(r.x), Math.round(r.y)]; })""")
def layers(page):
    return page.evaluate("""() => [...document.querySelectorAll('.layer')].map(l => getComputedStyle(l).transform)""")
def note(page):
    return page.locator('#gnote').inner_text()
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ['CHROME'], args=['--no-sandbox', '--disable-gpu'])
    page = b.new_page(viewport={'width': 1728, 'height': 1117})
    page.goto(URL)
    page.wait_for_timeout(800)
    results = {}
    for g in ['2:left', '2:right', '3:left', '3:right', '3:up', '3:down', '4:up']:
        t0, l0 = tiles(page), layers(page)
        page.click(f'button[data-g="{g}"]')
        page.wait_for_timeout(900)  # the swipe (220 ms) plus the spring settling
        t1, l1 = tiles(page), layers(page)
        results[g] = {
            'note': note(page),
            'tiles_moved': t0 != t1,
            'layer_moved': l0 != l1,
        }
        page.screenshot(path=f"{sys.argv[1]}/gesture-{g.replace(':','-')}.png")
    b.close()
print(json.dumps(results, indent=1))
