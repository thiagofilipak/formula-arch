import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import TeamMark from "./TeamMark";

interface Matchup {
  team_name: string;
  team_tag: string;
  team_color: string;
  team_logo: string | null;
  rival_name: string;
  rival_tag: string;
  rival_color: string;
  rival_logo: string | null;
  auto: boolean;
}

/** Arqui-inimigos: quem escolheu quem (as sorteadas aparecem marcadas), antes da primeira pergunta. */
export default function Matchups({ sessionId, mine }: { sessionId: string; mine?: string }) {
  const [rows, setRows] = useState<Matchup[] | null>(null);

  useEffect(() => {
    supabase.rpc("get_rivalries", { p_session: sessionId }).then(({ data }) => setRows((data as Matchup[]) ?? []));
  }, [sessionId]);

  if (!rows) return <p className="soft">carregando confrontos…</p>;
  return (
    <ul className="matchups">
      {rows.map((r) => (
        <li key={r.team_name} className={r.team_name === mine ? "mine" : undefined}>
          <TeamMark logo={r.team_logo} color={r.team_color} />
          <span className="name">{r.team_name}</span>
          <span className="soft">vs</span>
          <TeamMark logo={r.rival_logo} color={r.rival_color} />
          <span className="name">{r.rival_name}</span>
          <span className="soft">{r.auto ? "sorteada" : "escolheu"}</span>
        </li>
      ))}
    </ul>
  );
}
