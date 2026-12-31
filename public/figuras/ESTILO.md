# arquiztetura: guia de estilo para slides

Use este guia (e as imagens desta pasta) para montar slides com a mesma cara do site https://arquiztetura.xyz.
Todos os arquivos estão em https://arquiztetura.xyz/figuras/ (galeria com miniaturas na própria pasta). O pacote completo, com este guia, as imagens e as fontes, é o `kit-slides.zip` da mesma pasta: se você recebeu este arquivo dentro do zip, as imagens estão na mesma pasta que ele e as fontes em `fontes/`.

## princípios

- **só preto, papel e cinza.** nenhuma outra cor. (a única exceção no site são as cores das equipes; não use em slides de aula.)
- **tudo em minúsculas**, inclusive títulos, nomes de obras e botões. siglas e nomes próprios também (masp, copan, le corbusier).
- **sem enfeite moderno:** nada de sombras, gradientes suaves, cantos arredondados, ícones coloridos ou fotos com filtro. linhas retas de 2 px, cantos vivos.
- **pouco texto, muito espaço.** um slide = uma ideia. o desenho em ascii é o protagonista, o texto é legenda.
- o clima é de caderno de arquiteto + terminal: papel, tinta, grade, pixel.

## cores

| nome | claro | escuro |
| --- | --- | --- |
| papel (fundo) | `#f3f2ee` | `#0d0d0d` |
| tinta (texto e linhas) | `#0d0d0d` | `#f3f2ee` |
| suave (texto secundário, legendas) | `#7a7a74` | `#8a8a84` |
| fraco (fundo pontilhado, divisórias discretas) | `#d9d8d2` | `#282826` |

não use branco puro nem preto puro de fundo: o papel é levemente quente (`#f3f2ee`) e a tinta, quase preta (`#0d0d0d`).
slides de abertura e de seção funcionam bem no escuro; slides de conteúdo, no claro.

## fontes (ambas livres, licença OFL)

- **geist pixel** (`GeistPixel-Square`): títulos, números grandes, o código, o cronômetro. nunca em texto corrido.
- **geist mono**: todo o resto (texto, legendas, rótulos, botões).
- arquivos em `fontes/`: `.ttf` para instalar no computador (keynote, powerpoint), `.woff2` para web. depois de instalada, a geist pixel aparece na lista como **"Geist Pixel Square"**.
- onde não der para instalar fontes (google slides, apresentação em computador alheio), use os títulos como imagem: `titulo-arquiztetura-*.png` já existe, e a ferramenta `tools/figuras` do repositório gera qualquer outro título em geist pixel.
- tamanhos de referência num slide 16:9 de 1920×1080: título 96–140 px (pixel), texto 32–40 px (mono), legenda 24 px (mono, cor suave). espaçamento de linha 1,4 no texto.

## elementos que se repetem

- **marca**: quadradinho cheio + "arquiztetura" em geist mono, no canto superior esquerdo (`marca-tinta.png` para fundo claro, `marca-papel.png` para fundo escuro).
- **legenda de figura**, sempre abaixo do desenho: `fig. 01  masp  lina bo bardi, são paulo, 1968`. o número e o nome da obra na cor da tinta, o resto em cinza suave, geist mono pequena.
- **faixa pontilhada** (dither): transição entre seções e borda de rodapé. `faixa-claro.png` vai do claro (em cima) ao escuro (embaixo), para fechar um slide claro com um bloco escuro; `faixa-escuro.png` faz o contrário, do escuro ao claro. cole a faixa na borda e continue com um bloco sólido da cor em que ela termina.
- **caixa de destaque**: borda de 2 px na cor da tinta, sem preenchimento, texto centralizado (é assim o campo do código no e-mail e as alternativas do quiz). serve para citação, definição ou resposta.
- **botão/link**: texto sublinhado entre colchetes, `[ entrar no quiz → ]`.

## as figuras (2400×1350, 16:9, fundo transparente)

o desenho em ascii é o mesmo da home do site, na densidade aprovada. cada obra existe em quatro versões:

- **`*-inteira-*`**: a obra toda, com ar em volta. é a melhor para ficar **ao lado de texto** ou numa moldura.
- **`*-recorte-*`**: o enquadramento apertado da home, com as pontas saindo do quadro. é a melhor para **capa, fundo ou abertura de seção**.
- **`*-tinta.png`**: caracteres escuros, para **fundo claro** (papel).
- **`*-papel.png`**: caracteres claros, para **fundo escuro** (tinta).

exemplo: `masp-inteira-tinta.png`, `copan-recorte-papel.png`.

| prefixo | obra | legenda |
| --- | --- | --- |
| `masp` | masp | lina bo bardi, são paulo, 1968 |
| `villa-savoye` | villa savoye | le corbusier, poissy, 1931 |
| `partenon` | partenon | ictino e calícrates, atenas, 447 a.c. |
| `copan` | edifício copan | oscar niemeyer, são paulo, 1966 |
| `reichstag` | parlamento alemão (reichstag) | paul wallot e norman foster, berlim, 1894 / 1999 |

outros arquivos: `marca-tinta.png`, `marca-papel.png` (quadradinho + nome), `titulo-arquiztetura-tinta.png`, `titulo-arquiztetura-papel.png` (nome grande em geist pixel), `faixa-claro.png`, `faixa-escuro.png`.

### como usar as figuras

- **capa:** fundo papel (ou tinta), figura `recorte` ocupando o slide inteiro ou a metade direita, título grande em geist pixel à esquerda, legenda da figura embaixo.
- **abertura de seção:** fundo tinta, figura `recorte-papel` bem grande (pode sangrar para fora do slide), uma linha de título.
- **conteúdo:** figura `inteira` menor (um terço a metade da largura) ao lado do texto. uma figura por slide; não empilhe.
- **miniaturas muito pequenas** viram textura cinza (o desenho é denso). abaixo de uns 600 px de largura, prefira o `recorte` ampliado a uma `inteira` minúscula.
- **corte e zoom:** dá para ampliar e cortar a figura, desde que a obra continue reconhecível. nunca distorça (mantenha a proporção) nem pinte de outra cor.
- **fotos de obras** que não estão no kit: nunca coloque a foto colorida; converta em tons de cinza com contraste alto e borda de 2 px. obras novas em ascii exigem modelar a cena 3D no repositório do site (`src/lib/ascii.ts`).

## layouts prontos (descreva assim para o claude)

1. **capa:** papel, marca no topo, título em geist pixel, subtítulo em geist mono cinza, figura grande, legenda, faixa pontilhada na base.
2. **seção:** tinta, número da seção em geist pixel enorme, nome da seção, figura em `*-papel.png`.
3. **conteúdo:** papel, título em geist pixel, 3 a 5 linhas curtas em geist mono, figura pequena com legenda.
4. **pergunta (estilo quiz):** papel, a pergunta em geist pixel, quatro caixas de 2 px com as alternativas, cronômetro em geist pixel no canto.
5. **número em destaque:** papel, um número ou data em geist pixel gigante, uma linha de explicação embaixo.
6. **fim / contato:** tinta, "arquiztetura.xyz" em geist pixel, faixa pontilhada, nome do professor em geist mono.
