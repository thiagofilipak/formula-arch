# ferramenta de figuras

Gera as imagens do e-mail de login (`public/email/`) e o kit de figuras para slides (`public/figuras/`), usando o
mesmo motor ASCII 3D, as mesmas fontes e as mesmas cores do site. Guia de estilo dos slides: `public/figuras/ESTILO.md`.

## gerar de novo

1. `npm run dev` (deixe rodando)
2. em outro terminal, na raiz do repositório:
   ```
   npm i --no-save playwright-core        # só na primeira vez
   npx playwright-core install chromium   # só na primeira vez
   node tools/figuras/exportar.mjs
   python3 tools/figuras/otimizar.py      # opcional: reduz o kit de slides (precisa do Pillow)
   python3 tools/figuras/galeria.py       # atualiza a galeria public/figuras/index.html
   python3 tools/figuras/kit.py           # empacota public/figuras/kit-slides.zip (guia + figuras + fontes)
   ```
   Se o Chromium estiver em outro lugar, use `CHROMIUM_PATH=/caminho/do/chromium`.
3. as imagens do e-mail não devem passar pelo `otimizar.py`: o fundo precisa ser exatamente o papel do e-mail.

## o que cada arquivo faz

- `index.html` + `main.ts`: página interna (`/tools/figuras/` no servidor de desenvolvimento) que expõe `figObra`, `figTexto` e `figDither`, funções que desenham no canvas.
- `exportar.mjs`: abre a página com o Chromium, chama as funções e grava os PNGs. É aqui que se escolhe o ângulo de cada obra (`OBRAS`), o tamanho e a densidade.
- `otimizar.py`: converte os PNGs do kit para paleta indexada.
- `galeria.py`: gera a página de miniaturas de `public/figuras/`.
- `kit.py`: empacota o `kit-slides.zip`, o arquivo único para anexar numa conversa com o Claude na hora de montar slides.

## recipes

- **outra obra ou outro ângulo:** edite `OBRAS` em `exportar.mjs` (ângulo em radianos; a home começa em 0,6). O `zoom` define o enquadramento: o da cena (1,2 a 1,8) é o recorte da home; 0,9 mostra a obra inteira.
- **um título em geist pixel para um slide:** chame `figTexto({ texto: "caminhos da arquitetura", fonte: "pixel", fs: 160, tema: "claro", transparente: true })` e grave o resultado.
- **outro tamanho de e-mail:** mude `w`/`h`/`fs` do `hero` em `exportar.mjs` e os atributos `width`/`height` em `supabase/templates/codigo.html`.
- depois de gerar, as imagens só aparecem no e-mail depois do deploy do site (elas são servidas de `https://arquiztetura.xyz/email/`).
