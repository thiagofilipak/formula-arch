# Arquiztetura

Quiz ao vivo por equipes (estilo Kahoot) e ranking do semestre para duas matérias na mesma plataforma:
História da Arquitetura e Arquitetura Brasileira.

- **`#/`**: ranking público, com a escolha da matéria e as obras em 3D desenhadas em ASCII
- **`#/jogar`**: tela do aluno no celular (login com e-mail institucional)
- **`#/telao`**: tela do professor para projetar e controlar o quiz
- **`#/admin`**: semestres, equipes, integrantes e perguntas

Frontend em React + Vite, publicado no GitHub Pages. Banco, login e tempo real no [Supabase](https://supabase.com).
O gabarito e a correção ficam no banco: o aluno nunca recebe a resposta certa antes da revelação.

## Como funciona uma aula

1. No telão, abra `#/telao`, escolha o quiz e clique em **Abrir sala**.
2. Os alunos entram em `#/jogar` no celular e ficam em espera.
3. **Começar quiz**: a pergunta aparece no telão e as opções aparecem nos celulares.
4. Cada equipe responde uma vez. A primeira resposta enviada por qualquer integrante é a que vale.
5. Quando o tempo acaba, ou todas as equipes respondem, a resposta certa aparece sozinha.
   Nas perguntas escritas, dá para marcar uma resposta como certa ou errada nessa hora.
6. **Próxima pergunta**, até o fim. Os pontos entram direto no ranking.

**Pontuação:** acertar na hora vale os pontos máximos da pergunta (1000 por padrão), e o valor cai até a metade no fim do tempo. Errar vale 0.

## Modificadores

Ao abrir a sala, o professor escolhe o modificador da semana. Ele aparece no telão e no celular e muda a pontuação
(regras em `supabase/migrations/0004` a `0006` e `0015`, e textos em `src/lib/modifiers.ts`):

| Modificador | Regra |
|---|---|
| modo padrão | acertou, pontuou; quanto mais rápido, mais pontos |
| pontos dobrados | tudo vale em dobro |
| só vale errar | só as respostas erradas pontuam |
| arqui-inimigos | cada equipe escolhe uma rival (quem não escolhe é sorteada ao começar; os confrontos aparecem antes da 1ª pergunta). No fim, basta pontuar mais que a **própria rival** (não precisa ganhar de todas): se pontuar mais, a rival perde 500; se pontuar menos, perde a própria equipe. Empate não muda nada. Se duas equipes escolheram uma à outra, a que perde sofre as duas penalidades (1000). Só conta a pontuação daquela sessão |
| ultimato | acertar pontua; errar perde metade dos pontos máximos da pergunta |
| desafiante | a equipe em último no ranking ao começar (empate: todas) pontua em dobro |
| roleta russa | uma pergunta sorteada em segredo vale 5x |
| relâmpago | só a primeira equipe a enviar a resposta vale: a pergunta é dela e as outras ficam de fora (o celular delas avisa quem foi mais rápida). Acertou, leva os pontos normais (quanto mais rápido, mais); errou, a pergunta se perde para todas e a equipe que errou leva um **choque**: fica de fora da pergunta seguinte (só ela; se o professor aceitar uma resposta de texto depois, não há choque). O telão revela assim que a primeira resposta chega |

## Hall da fama

Cada **bimestre** de uma matéria é um semestre no admin (com ano e número do bimestre). Ao fim dele, em
**Admin → Bimestres → Encerrar e coroar**, o time com mais pontos (empate: todos os empatados) entra no hall
(`/#/hall`) com os integrantes daquele dia. É uma cópia: editar o time, trocar o aluno de grupo ou apagar o
semestre depois não muda o histórico. "Desfazer coroa" remove o registro (para corrigir um erro).
Campeões de bimestres antigos entram em **Admin → Hall da fama → Lançar campeão de um bimestre anterior**, com o
e-mail da FAG de cada integrante: o e-mail identifica o aluno, então os títulos antigos se juntam aos de hoje.
Se o time já estiver registrado naquele bimestre (mesmo nome), os integrantes novos entram nele: dá para lançar um campeão por vez.
No site, em cada título do aluno, um toque mostra quem era do time.
O aluno é registrado à parte, ligado a cada time pelo qual ganhou, e recebe a premiação
**somando todos os anos** (um aluno pode cursar uma matéria num ano e a outra dois anos depois): 1 bimestre = starchitect; 2 da mesma matéria = the double; 1 de cada =
all-rounder; 2 de uma e 1 da outra = petit chelem; os 4 = grand chelem. O hall é público, mas só mostra nomes:
os e-mails nunca saem do banco.

## Álbum da semana

O bloco no rodapé da home é a constante `ALBUM` em `src/pages/Ranking.tsx` (link do Spotify e texto curto). Troque por semana.

## Configuração (uma vez)

### 1. Supabase

1. Crie um projeto em supabase.com (o plano gratuito basta).
2. Aplique os arquivos de `supabase/migrations`, em ordem (`0001` a `0016`). Pelo **SQL Editor** (cole um por vez)
   ou, com a CLI, `npx supabase link --project-ref <ref>` e `npx supabase db push --remote`.
   Se alguns já rodaram antes, rode só os seguintes.
3. Cadastre seu e-mail de professor como admin:
   ```sql
   insert into admins (email) values ('seu.email@fag.edu.br');
   ```
4. **Login por código e e-mail** (já versionado em `supabase/config.toml` e `supabase/templates/codigo.html`):
   a Site URL, o SMTP do Resend (`arquiztetura.xyz`, remetente `nao-responda@`) e os modelos com `{{ .Token }}`.
   Para aplicar: coloque a chave de envio do Resend em `.env.local` como `SMTP_PASS=...` e rode
   `set -a; . ./.env.local; set +a; npx supabase config push`. O SMTP padrão do Supabase não serve para uma turma
   (poucos e-mails por hora, só para membros do projeto), e sem SMTP próprio o plano gratuito nem deixa editar os modelos.
5. O DNS do domínio fica na Vercel (SPF, DKIM e retorno do Resend já criados).

### 2. GitHub

1. **Settings → Pages → Source**: escolha **GitHub Actions**.
2. **Settings → Secrets and variables → Actions**: crie `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY`
   (ficam em Supabase → Project Settings → API). A chave anon é pública por natureza: quem protege os dados são as regras do banco.
3. Cada push na `main` publica o site.
4. **Domínio próprio** (`arquiztetura.xyz`): em **Settings → Pages → Custom domain**, informe o domínio e marque **Enforce HTTPS**
   quando o certificado ficar pronto. No DNS (Vercel), a raiz tem quatro registros `A` (`185.199.108.153` a `.111.153`) e quatro `AAAA`
   (`2606:50c0:8000::153` a `8003::153`), e `www` é um `CNAME` para `thiagofilipak.github.io`. Os registros do Resend (e-mail) ficam
   em subdomínios (`send`, `rsend`, `resend._domainkey`) e não se misturam com os do site. O Vite serve tudo na raiz (`base: "/"`).

### 3. Rodar localmente

```bash
cp .env.example .env   # preencha com os dados do Supabase
npm install
npm run dev   # abre em http://localhost:5173/
```

## Todo semestre

Em `#/admin`, para cada matéria (os botões no topo): crie o semestre, ative-o, crie as equipes e cole os integrantes,
um por linha, com e-mail e nome (ex.: `maria.silva@minha.fag.edu.br Maria Silva`). No ranking, clicar numa equipe
mostra os nomes; os e-mails nunca aparecem. Cada matéria tem o seu semestre ativo; os anteriores continuam guardados.

Um aluno pode estar nas duas matérias, com uma equipe em cada: no quiz, ele joga pela equipe da turma do quiz que está no ar.
O telão lista os quizzes das duas matérias. Para abrir o ranking já numa matéria (no telão, por exemplo),
use `#/?materia=brasileira` ou `#/?materia=historia`.

Para trazer pontos de fora do quiz (como os da planilha antiga), use o campo **Pontos extras** da equipe.

## Observações

- Projetos gratuitos do Supabase **pausam depois de 7 dias sem uso**. Com quiz semanal, fica no limite.
  Se pausar, é só reativar no painel. Outra saída é o plano pago.
- Logos: coloque os arquivos em `public/logos/` e informe o nome no campo *Logo* da equipe (ex.: `2` para `2.png`), ou cole uma URL.

## Ícones de time

`src/lib/teamIcons.ts` tem a biblioteca: 30 figuras em 8 bits (pilares, arcos, volumes e formas desconstruídas),
cada uma uma grade 16x16 pintada com a cor do time. No admin, em cada equipe (e no lançamento de campeões antigos)
há um seletor de ícone; ele fica em `teams.logo` como `icon:<id>` e aparece no ranking, no telão, no celular,
nos confrontos e no hall da fama. Para criar mais um, acrescente uma entrada (16 linhas de 16 caracteres, `#` é pixel).

## E-mail de login e figuras para slides

O código de entrada chega por e-mail (modelo em `supabase/templates/codigo.html`, usado em `confirmation` e `magic_link`
no `config.toml`). O visual segue o do site: o MASP em ASCII, Geist Pixel/Mono, papel e tinta, faixa pontilhada, com
versão para tema escuro. As imagens ficam em `public/email/` e são servidas de `https://arquiztetura.xyz/email/`, então
**o site precisa ser publicado antes de enviar o modelo** (`npx supabase config push --yes`). O código é texto real,
selecionável, nunca imagem.

`public/figuras/` guarda o kit para slides: as cinco obras (inteira e recorte, em tinta e papel, com fundo transparente),
marca, títulos, faixa pontilhada, as fontes (`.ttf` e `.woff2`), uma galeria (`/figuras/`), um guia de estilo
(`ESTILO.md`) e o pacote `kit-slides.zip` com tudo isso junto, para anexar numa conversa com o Claude ao montar as apresentações. Tudo é gerado por `tools/figuras/` com o mesmo motor
ASCII da home; veja `tools/figuras/LEIAME.md` para gerar de novo.

## Segurança

O navegador mostra o endereço do Supabase e a chave `publishable`: isso é inevitável e não é segredo. O que protege os dados é o banco, em camadas:

1. **Permissões de tabela mínimas** (`0012_least_privilege.sql`): visitantes não acessam nenhuma tabela; quem está logado só tem o que o site usa
   (mapa em `src/`). Tabelas e funções novas já nascem fechadas.
2. **Regras de linha (RLS)** em todas as tabelas: só o admin (`is_admin()`) lê e escreve; as únicas exceções públicas são funções
   (`get_standings`, `get_team_members`, `get_hall_of_fame`).
3. **Funções SECURITY DEFINER** para tudo o que o aluno faz (responder, escolher rival), cada uma checando quem chama.
4. **Login só com e-mail da FAG** (código por e-mail), e o `service_role` nunca vai para o navegador nem para o repositório.
5. **Nada do resultado sai do banco enquanto a pergunta está aberta** (`0013`): a resposta certa só vem na revelação, o tempo e os pontos são
   calculados no servidor, a primeira resposta da equipe vale, e o ranking público só soma perguntas já reveladas.
   Regra para funções novas: toda função pública ou de aluno precisa checar `live_sessions.status` antes de devolver qualquer dado da pergunta atual.
6. **Contas sem e-mail não existem** (`enable_anonymous_sign_ins = false`) e trocar o e-mail exige confirmação nos dois endereços
   (declarado em `supabase/config.toml`; confira com `npx supabase config diff`).

7. **Código de entrada:** 8 dígitos (o Supabase só gera números), válido por 15 minutos, um por minuto para cada e-mail. Os limites de uso estão
   em `[auth.rate_limit]` do `config.toml`: 60 e-mails de login por hora no projeto e 70 pedidos de código e 70 códigos digitados a cada 5 minutos por IP.
   O padrão do Supabase (2 e-mails por hora) só deixaria entrar 2 alunos por hora. Se a turma passar de ~40 alunos juntos, aumente os três valores.
   O plano gratuito do Resend também limita a 100 e-mails por dia.

Ao criar uma tabela nova, conceda de propósito só o necessário (`grant select ... to authenticated`) e ligue o RLS.
Para conferir: rode `npx supabase db advisors --type security --linked`. Os avisos "SECURITY DEFINER executável" das funções da API são esperados.
