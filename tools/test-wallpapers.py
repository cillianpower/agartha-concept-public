#!/usr/bin/env python3
"""light wallpapers to test light mode on (the owner, 2026-12-10: "none of the wallpapers i can pick are light mode
wallpapers. please find some to test"). agartha ships five, all but two dark; these come from the owner's dotfiles
(~/Development/dotfiles/wallpapers) and are not agartha's. each is copied to concepts/desktop/walls/<name>.jpg with a
palette in matugen's roles, a stand-in for matugen (not on this mac): the source colour is the chroma-weighted mean
hue of the picture, and the roles are matugen scheme-neutral's dark tones at that hue. rerun after changing NAMES.
usage: python3 tools/test-wallpapers.py [dotfiles wallpapers dir]"""
import json, math, os, sys
from PIL import Image

SRC = sys.argv[1] if len(sys.argv) > 1 else os.path.expanduser('~/Development/dotfiles/wallpapers')
OUT = os.path.join(os.path.dirname(__file__), '..', 'concepts', 'desktop', 'walls')
NAMES = ['bird-snow.jpg', 'purple-cirrus.jpg', 'flat-beach.jpg', 'ice-sheet.jpg', 'onda-orange.webp', 'gnome-spring.webp']

def lin(c): c /= 255; return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
def unlin(c): c = max(0, min(1, c)); return 255 * (12.92 * c if c <= 0.0031308 else 1.055 * c ** (1 / 2.4) - 0.055)
def to_oklab(r, g, b):
    r, g, b = lin(r), lin(g), lin(b)
    l = (0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b) ** (1 / 3)
    m = (0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b) ** (1 / 3)
    s = (0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b) ** (1 / 3)
    return (0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s, 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
            0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s)
def oklch_hex(L, C, h):
    a, b = C * math.cos(math.radians(h)), C * math.sin(math.radians(h))
    l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
    m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
    s = (L - 0.0894841775 * a - 1.2914855480 * b) ** 3
    rgb = (4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
           -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s)
    return '#' + ''.join(f'{round(unlin(c)):02x}' for c in rgb)

palettes = {}
for f in NAMES:
    name = os.path.splitext(f)[0]
    im = Image.open(os.path.join(SRC, f)).convert('RGB')
    im.save(os.path.join(OUT, name + '.jpg'), quality=90)
    sa = sb = 0
    for r, g, b in im.resize((96, 60)).getdata():
        _, a, bb = to_oklab(r, g, b); sa += a; sb += bb  # chroma-weighted: grey pixels add nothing
    h = math.degrees(math.atan2(sb, sa)) % 360
    palettes[name] = {  # matugen scheme-neutral, dark: tones 6, 12, 90, 80, 20, and tertiary a third round
        'surface': oklch_hex(0.17, 0.004, h), 'surface_container': oklch_hex(0.23, 0.004, h), 'on_surface': oklch_hex(0.91, 0.004, h),
        'primary': oklch_hex(0.82, 0.03, h), 'on_primary': oklch_hex(0.3, 0.03, h), 'tertiary': oklch_hex(0.82, 0.03, (h + 60) % 360)}
    print(name, im.size, round(h))
json.dump({'_source': 'tools/test-wallpapers.py: the owner\'s dotfiles, palettes a stand-in for matugen (mean hue, neutral dark tones)',
           'palettes': palettes}, open(os.path.join(OUT, 'palettes.json'), 'w'), indent=2)
