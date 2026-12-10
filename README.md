# Arquiztetura

Quiz ao vivo por equipes (estilo Kahoot) e ranking do semestre para História da Arquitetura.

- **`#/`**: ranking público com a pista de corrida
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

## Configuração (uma vez)

### 1. Supabase

1. Crie um projeto em supabase.com (o plano gratuito basta).
2. **SQL Editor**: cole e rode todo o arquivo `supabase/migrations/0001_schema.sql`.
3. Cadastre seu e-mail de professor como admin:
   ```sql
   insert into admins (email) values ('seu.email@fag.edu.br');
   ```
4. **Authentication → Emails → Templates → Magic Link**: troque o corpo do e-mail para mostrar o código:
   ```html
   <p>Seu código do Arquiztetura: <strong>{{ .Token }}</strong></p>
   ```
5. **Authentication → Emails → SMTP Settings**: configure um SMTP próprio. O SMTP padrão do Supabase
   envia poucos e-mails por hora e só para os membros do projeto, então não dá conta de uma turma.
   [Resend](https://resend.com) e [Brevo](https://brevo.com) têm planos gratuitos que bastam.
6. **Authentication → URL Configuration**: em *Site URL*, coloque `https://thiagofilipak.github.io/formula-arch/`.

### 2. GitHub

1. **Settings → Pages → Source**: escolha **GitHub Actions**.
2. **Settings → Secrets and variables → Actions**: crie `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY`
   (ficam em Supabase → Project Settings → API). A chave anon é pública por natureza: quem protege os dados são as regras do banco.
3. Cada push na `main` publica o site.

### 3. Rodar localmente

```bash
cp .env.example .env   # preencha com os dados do Supabase
npm install
npm run dev
```

## Todo semestre

Em `#/admin`: crie o semestre, ative-o, crie as equipes e cole os e-mails dos integrantes (um por linha).
O ranking e os quizzes mostram só o semestre ativo, e os anteriores continuam guardados.

Para trazer pontos de fora do quiz (como os da planilha antiga), use o campo **Pontos extras** da equipe.

## Observações

- Projetos gratuitos do Supabase **pausam depois de 7 dias sem uso**. Com quiz semanal, fica no limite.
  Se pausar, é só reativar no painel. Outra saída é o plano pago.
- Logos: coloque os arquivos em `public/logos/` e informe o nome no campo *Logo* da equipe (ex.: `2` para `2.png`), ou cole uma URL.
