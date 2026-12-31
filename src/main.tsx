import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { ErrorBoundary, ErrorScreen } from "./components/ErrorScreen";
import "./styles.css";

const root = createRoot(document.getElementById("root")!);
const configured = Boolean(import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY);

if (!configured) {
  // Sem as chaves do Supabase o cliente nem consegue ser criado: avisa em vez de ficar em branco.
  root.render(
    <ErrorScreen title="falta configurar">
      <p>
        defina VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY (veja .env.example) e reinicie o servidor.
      </p>
    </ErrorScreen>,
  );
} else {
  // Import dinâmico: o cliente do Supabase só carrega quando as chaves existem.
  import("./App").then(({ default: App }) =>
    root.render(
      <StrictMode>
        <ErrorBoundary>
          <App />
        </ErrorBoundary>
      </StrictMode>,
    ),
  );
}
