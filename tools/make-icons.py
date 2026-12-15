#!/usr/bin/env python3
"""Genererer alle PNG-ikon frå icons/icon.svg (rsvg-convert + PIL for maskable).

Kjor: python3 tools/make-icons.py   (frå repo-rot)
- purpose:any     → avrunda transparent hjørne (icon-192/512) = SVG-en sin form.
- purpose:maskable→ full-bleed firkant, kunsten i midtre 80 % (launcheren kan beskjere til sirkel).
- apple-touch-icon → full-bleed, dekkjande bakgrunn (iOS ser helst ingen transparent).
"""
import subprocess, os
from PIL import Image

ROT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SVG = os.path.join(ROT, 'icons', 'icon.svg')
OUT = os.path.join(ROT, 'icons')

def rsvg(størrelse, mål):
    subprocess.run(['rsvg-convert', '-w', str(størrelse), '-h', str(størrelse),
                    SVG, '-o', mål], check=True)

def main():
    # vanlege (any): SVG-en sin avrunda form, transparent hjørne
    rsvg(192, os.path.join(OUT, 'icon-192.png'))
    rsvg(512, os.path.join(OUT, 'icon-512.png'))
    rsvg(32,  os.path.join(OUT, 'favicon-32.png'))
    rsvg(180, os.path.join(OUT, 'apple-touch-icon-180.png'))
    # iOS: apple-touch-icon må vere dekkjande — lim inn på bakgrunnsfargen
    at = os.path.join(OUT, 'apple-touch-icon-180.png')
    im = Image.open(at).convert('RGBA')
    bak = Image.new('RGBA', im.size, (30, 86, 200, 255))
    bak.alpha_composite(im)
    bak.convert('RGB').save(at)

    # maskable: full-bleed blå bakgrunn, kunsten (SVG-512) skalert til 80 % midt i
    for mål_størrelse in (192, 512):
        base = os.path.join(OUT, f'_maskbase-{mål_størrelse}.png')
        rsvg(mål_størrelse, base)
        kunst = Image.open(base).convert('RGBA')
        canvas = Image.new('RGBA', (mål_størrelse, mål_størrelse), (42, 100, 222, 255))
        indre = int(mål_størrelse * 0.80)
        kunst = kunst.resize((indre, indre), Image.LANCZOS)
        off = (mål_størrelse - indre) // 2
        canvas.alpha_composite(kunst, (off, off))
        canvas.save(os.path.join(OUT, f'maskable-{mål_størrelse}.png'))
        os.remove(base)
    print('OK — ikon i', OUT)

if __name__ == '__main__':
    main()
