import { HashRouter, Navigate, Route, Routes } from "react-router-dom";
import type { ReactNode } from "react";
import { useAuth, useIsAdmin } from "./lib/auth";
import Ranking from "./pages/Ranking";
import Login from "./pages/Login";
import Play from "./pages/Play";
import Host from "./pages/Host";
import Admin from "./pages/Admin";
import Hall from "./pages/Hall";
import { SiteLoading, SiteMessage } from "./components/SitePage";

// HashRouter porque o GitHub Pages não sabe redirecionar rotas para o index.html.
export default function App() {
  return (
    <HashRouter>
      <Routes>
        <Route path="/" element={<Ranking />} />
        <Route path="/hall" element={<Hall />} />
        <Route path="/entrar" element={<Login />} />
        <Route path="/jogar" element={<RequireLogin><Play /></RequireLogin>} />
        <Route path="/telao" element={<RequireAdmin><Host /></RequireAdmin>} />
        <Route path="/admin" element={<RequireAdmin><Admin /></RequireAdmin>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </HashRouter>
  );
}

function RequireLogin({ children }: { children: ReactNode }) {
  const session = useAuth();
  if (session === undefined) return <SiteLoading />;
  if (session === null) return <Navigate to="/entrar" replace />;
  return <>{children}</>;
}

function RequireAdmin({ children }: { children: ReactNode }) {
  const session = useAuth();
  const isAdmin = useIsAdmin(session);
  if (session === undefined || isAdmin === undefined) return <SiteLoading />;
  if (session === null) return <Navigate to="/entrar" replace />;
  if (!isAdmin) return <SiteMessage>esta área é só do professor.</SiteMessage>;
  return <>{children}</>;
}
