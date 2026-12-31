"""Empacota o kit de slides em public/figuras/kit-slides.zip: guia de estilo, figuras, marca, faixa e fontes (.ttf).
Rode depois de exportar.mjs, otimizar.py e galeria.py. Uso: python3 tools/figuras/kit.py"""
import pathlib
import zipfile

pasta = pathlib.Path(__file__).resolve().parents[2] / "public" / "figuras"
destino = pasta / "kit-slides.zip"
arquivos = [pasta / "ESTILO.md", *sorted(pasta.glob("*.png")), *sorted((pasta / "fontes").glob("*.ttf")), pasta / "fontes" / "LICENCA.txt"]

with zipfile.ZipFile(destino, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
    for a in arquivos:
        z.write(a, "kit-slides/" + a.relative_to(pasta).as_posix())
print(f"{destino.name}: {len(arquivos)} arquivos, {destino.stat().st_size // 1024} KB")
