"""Gera public/figuras/index.html, a galeria com as figuras do kit de slides.
Uso: python3 tools/figuras/galeria.py"""
import pathlib

pasta = pathlib.Path(__file__).resolve().parents[2] / "public" / "figuras"
OBRAS = [
    ("masp", "masp", "lina bo bardi, são paulo, 1968"),
    ("villa-savoye", "villa savoye", "le corbusier, poissy, 1931"),
    ("partenon", "partenon", "ictino e calícrates, atenas, 447 a.c."),
    ("copan", "edifício copan", "oscar niemeyer, são paulo, 1966"),
    ("reichstag", "parlamento alemão (reichstag)", "paul wallot e norman foster, berlim, 1894 / 1999"),
]


def tela(arquivo, alt, fundo, legenda):
    return (
        f'<figure><a href="{arquivo}"><div class="tela {fundo}"><img src="{arquivo}" alt="{alt}" loading="lazy"></div></a>'
        f"<figcaption><b>{arquivo}</b> · {legenda}</figcaption></figure>\n"
    )


h = """<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>figuras · arquiztetura</title><meta name="robots" content="noindex">
<style>
@font-face{font-family:"Geist Mono";src:url("fontes/GeistMono-Variable.woff2") format("woff2");font-weight:100 900}
@font-face{font-family:"Geist Pixel";src:url("fontes/GeistPixel-Square.woff2") format("woff2")}
:root{--paper:#f3f2ee;--ink:#0d0d0d;--soft:#7a7a74}
*{box-sizing:border-box}body{margin:0;background:var(--paper);color:var(--ink);font:14px/1.5 "Geist Mono",ui-monospace,monospace;padding:32px 24px 64px;max-width:1100px;margin-inline:auto}
h1,h2{font-family:"Geist Pixel","Geist Mono",monospace;font-weight:400;margin:0}h1{font-size:44px;line-height:1.1;margin:24px 0 8px}h2{font-size:26px;margin:48px 0 4px}
p{margin:0 0 8px;color:var(--soft)}a{color:inherit}.marca:before{content:"";display:inline-block;width:10px;height:10px;background:var(--ink);margin-right:8px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:16px;margin-top:12px}
figure{margin:0}.tela{border:2px solid var(--ink);aspect-ratio:16/9;display:flex;align-items:center;justify-content:center}.tela img{width:100%;height:100%;object-fit:contain;display:block}
.claro{background:var(--paper)}.escuro{background:var(--ink)}figcaption{font-size:12px;color:var(--soft);margin-top:6px}figcaption b{color:var(--ink);font-weight:400}
.faixa img{width:100%;display:block;image-rendering:pixelated}
</style></head><body>
<div class="marca">arquiztetura</div>
<h1>figuras para slides</h1>
<p>desenhos ascii das obras da home, na fonte e nas cores do site. clique numa imagem para abrir em tamanho real (2400×1350, fundo transparente) e baixar. as miniaturas parecem borradas porque o desenho é muito denso: em tamanho de slide os caracteres aparecem.</p>
<p><b>inteira</b>: a obra toda, com ar em volta (boa ao lado de texto). <b>recorte</b>: o enquadramento apertado da home (boa como capa ou fundo). <b>tinta</b>: para fundo claro. <b>papel</b>: para fundo escuro.</p>
<p><a href="kit-slides.zip"><b>baixar tudo (kit-slides.zip)</b></a>: guia de estilo, todas as figuras e as fontes, para anexar de uma vez numa conversa com o claude.</p>
<p>guia de estilo para montar os slides: <a href="ESTILO.md">ESTILO.md</a> &nbsp;·&nbsp; fontes: <a href="fontes/GeistPixel-Square.ttf">geist pixel (.ttf)</a>, <a href="fontes/GeistMono-Variable.ttf">geist mono (.ttf)</a></p>
"""
for i, (id, nome, leg) in enumerate(OBRAS, 1):
    h += f'<h2>fig. {i:02d} &nbsp;{nome}</h2><p>{leg}</p><div class="grid">\n'
    for enq in ("inteira", "recorte"):
        h += tela(f"{id}-{enq}-tinta.png", f"{nome}, {enq}, tinta sobre papel", "claro", f"{enq}, fundo claro")
        h += tela(f"{id}-{enq}-papel.png", f"{nome}, {enq}, papel sobre tinta", "escuro", f"{enq}, fundo escuro")
    h += "</div>\n"
h += '<h2>marca, títulos e faixa</h2><div class="grid">\n'
h += tela("marca-tinta.png", "marca", "claro", "fundo claro") + tela("marca-papel.png", "marca", "escuro", "fundo escuro")
h += tela("titulo-arquiztetura-tinta.png", "arquiztetura", "claro", "fundo claro")
h += tela("titulo-arquiztetura-papel.png", "arquiztetura", "escuro", "fundo escuro")
h += """</div>
<div class="faixa" style="margin-top:20px"><img src="faixa-claro.png" alt="faixa pontilhada, versão clara"><figcaption><b>faixa-claro.png</b> · claro em cima, escuro embaixo</figcaption></div>
<div class="faixa" style="margin-top:14px"><img src="faixa-escuro.png" alt="faixa pontilhada, versão escura" style="background:#0d0d0d"><figcaption><b>faixa-escuro.png</b> · escuro em cima, claro embaixo</figcaption></div>
</body></html>
"""
(pasta / "index.html").write_text(h, encoding="utf-8")
print("galeria:", len(h) // 1024, "KB,", sum(1 for _ in pasta.glob("*.png")), "imagens")
