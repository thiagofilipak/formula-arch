import { Component, type ReactNode } from "react";

/** Mensagem na moldura do site, fora do roteador: serve para configuração faltando e erros inesperados. */
export function ErrorScreen({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="site">
      <main className="site-message">
        <h1>{title}</h1>
        <div className="soft">{children}</div>
      </main>
    </div>
  );
}

/** Evita a tela em branco: se algo quebrar ao desenhar, o aluno vê um aviso e pode recarregar. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    console.error(error);
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <ErrorScreen title="algo deu errado">
        <p>
          recarregue a página. se continuar, avise o professor.
        </p>
        <button type="button" className="site-button" onClick={() => window.location.reload()}>
          [ recarregar ]
        </button>
      </ErrorScreen>
    );
  }
}
