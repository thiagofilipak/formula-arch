/**
 * Modificadores de partida: o professor escolhe um por semana e ele muda as regras.
 * O id é o que fica no banco (live_sessions.modifier); as regras em si estão em
 * supabase/migrations/0004_modifiers.sql a 0006, 0015_lightning.sql e 0016_lightning_shock.sql, e os valores abaixo precisam bater com elas.
 */
export const MODIFIERS = [
  {
    id: "none",
    name: "modo padrão",
    rule: "o jogo corre normalmente: acertou, pontuou, e quanto mais rápido a equipe responde, mais pontos ganha.",
  },
  {
    id: "double",
    name: "pontos dobrados",
    rule: "tudo que a equipe ganha na semana vale em dobro.",
  },
  {
    id: "wrong",
    name: "só vale errar",
    rule: "a lógica se inverte: a equipe pontua pelas respostas ERRADAS. acertar não rende nada.",
  },
  {
    id: "rivals",
    name: "arqui-inimigos",
    rule:
      "cada equipe escolhe uma rival antes de começar (quem não escolher é sorteada), e os confrontos aparecem antes da primeira pergunta. " +
      "no fim, basta pontuar mais que a sua rival, não que todas: se pontuar mais, ela perde 500 pontos; se pontuar menos, perde a sua equipe. " +
      "se duas se escolherem, quem perder leva os dois descontos (1000). empate não tira nada.",
  },
  {
    id: "ultimatum",
    name: "ultimato",
    rule: "acertar garante pontos normalmente, mas errar PERDE pontos para a equipe.",
  },
  {
    id: "challenger",
    name: "desafiante",
    rule: "a equipe em último lugar no ranking quando o quiz começa pontua em dobro a partida inteira. empate no último: todas as empatadas.",
  },
  {
    id: "roulette",
    name: "roleta russa",
    rule: "uma pergunta é sorteada em segredo e vale 5x. ninguém sabe qual é até ela abrir.",
  },
  {
    id: "lightning",
    name: "relâmpago",
    rule:
      "só a primeira equipe a enviar a resposta vale: a pergunta é dela e as outras ficam de fora. quem for mais rápido leva os pontos. " +
      "se a primeira resposta estiver errada, a pergunta se perde para todo mundo e a equipe que errou leva um choque: fica de fora da pergunta seguinte.",
  },
] as const;

export type ModifierId = (typeof MODIFIERS)[number]["id"];
export type SessionModifier = ModifierId;

export const modifierOf = (id: SessionModifier | null | undefined) => MODIFIERS.find((m) => m.id === id) ?? null;

/** Só os modificadores que mudam as regras: o modo padrão não precisa de aviso durante o jogo. */
export const activeModifier = (id: SessionModifier | null | undefined) => (id === "none" ? null : modifierOf(id));
