import { TEAM_ICONS, iconValue, teamIconOf } from "../lib/teamIcons";
import TeamMark from "./TeamMark";

/** Escolha do ícone do time: a biblioteca inteira, mostrada na cor do time. */
export default function TeamIconPicker(props: {
  value: string | null;
  color: string;
  onChange: (logo: string | null) => void;
}) {
  const { value, color, onChange } = props;
  return (
    <div className="icon-picker" role="radiogroup" aria-label="ícone do time">
      <button type="button" role="radio" aria-checked={!value} title="sem ícone" onClick={() => onChange(null)}>
        <span className="pixel-square" style={{ background: color }} />
      </button>
      {TEAM_ICONS.map((i) => (
        <button
          key={i.id}
          type="button"
          role="radio"
          aria-checked={value === iconValue(i.id)}
          title={i.name}
          onClick={() => onChange(iconValue(i.id))}
        >
          <TeamMark logo={iconValue(i.id)} color={color} />
        </button>
      ))}
      {value && !teamIconOf(value) && <span className="muted">logo antigo: {value}</span>}
    </div>
  );
}
