"""Reduz os PNGs de public/figuras (kit de slides, com transparência) para paleta indexada: mesma aparência, bem menores.
Não mexe em public/email: ali o fundo precisa ter exatamente a cor do papel, e os arquivos já são pequenos.
Uso: python3 tools/figuras/otimizar.py   (precisa do Pillow: pip install pillow)"""
import pathlib, sys
from PIL import Image

raiz = pathlib.Path(__file__).resolve().parents[2]
total_antes = total_depois = 0
for pasta in ("public/figuras",):
    for arq in sorted((raiz / pasta).glob("*.png")):
        antes = arq.stat().st_size
        img = Image.open(arq).convert("RGBA")
        cores = 64 if img.getextrema()[3][0] < 255 else 48  # com transparência, mais níveis de borda
        pal = img.quantize(colors=cores, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE)
        pal.save(arq, optimize=True)
        depois = arq.stat().st_size
        total_antes += antes
        total_depois += depois
        print(f"{antes // 1024:5d} KB -> {depois // 1024:4d} KB  {arq.relative_to(raiz)}")
print(f"total: {total_antes // 1024} KB -> {total_depois // 1024} KB")
