import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { useTheme } from "../lib/theme";

/**
 * Moldura das páginas do site (home, entrar, jogar): papel e tinta nos temas claro e escuro,
 * e a barra do topo com a marca, o professor, a troca de tema e uma ação à direita.
 */
export default function SitePage(props: { action?: ReactNode; className?: string; children: ReactNode }) {
  const { action, className, children } = props;
  const { theme, toggle } = useTheme();

  return (
    <div className={className ? `site ${className}` : "site"}>
      <nav className="site-nav">
        <Link to="/" className="site-nav-item site-nav-brand">
          <span className="pixel-square" />
          arquiztetura
        </Link>
        <Link to="/hall" className="site-nav-item site-nav-hall">
          <span className="hall-long">hall da fama</span>
          <span className="hall-short">hall</span>
        </Link>
        <span className="site-nav-item site-nav-info">prof. thiago filipak</span>
        <button type="button" className="site-nav-item site-nav-theme" onClick={toggle}>
          [ {theme === "dark" ? "claro" : "escuro"} ]
        </button>
        {action && <span className="site-nav-item site-nav-action">{action}</span>}
      </nav>
      {children}
    </div>
  );
}

/** Uma mensagem curta dentro da moldura do site (ex.: área restrita). */
export function SiteMessage({ children }: { children: ReactNode }) {
  return (
    <SitePage action={<Link to="/">ranking</Link>}>
      <main className="site-message">{children}</main>
    </SitePage>
  );
}

/** Carregando, já com a moldura do site (evita piscar o tema antigo entre páginas). */
export function SiteLoading() {
  return (
    <SiteMessage>
      <p className="soft">
        <span className="pixel-square blinking" /> carregando…
      </p>
    </SiteMessage>
  );
}
