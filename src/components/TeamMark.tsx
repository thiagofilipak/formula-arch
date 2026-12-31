import { teamIconOf } from "../lib/teamIcons";
import PixelIcon from "./PixelIcon";

/**
 * A marca de um time: o ícone da biblioteca na cor do time, ou, sem ícone,
 * o quadradinho colorido de sempre.
 */
export default function TeamMark({ logo, color }: { logo?: string | null; color?: string | null }) {
  const icon = teamIconOf(logo);
  if (!icon) return <span className="pixel-square team-square" style={{ background: color ?? undefined }} />;
  return <PixelIcon rows={[...icon.rows]} className="team-mark" style={{ color: color ?? undefined }} />;
}
