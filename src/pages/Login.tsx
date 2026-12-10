import { useState, type FormEvent } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { supabase, INSTITUTION_DOMAIN } from "../lib/supabase";
import { useAuth } from "../lib/auth";

export default function Login() {
  const session = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"email" | "code">("email");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (session) return <Navigate to="/jogar" replace />;

  async function sendCode(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.signInWithOtp({ email: email.trim().toLowerCase() });
    setBusy(false);
    if (error) {
      // O trigger de domínio no banco aparece aqui como erro genérico do Supabase.
      setError(
        error.message.includes("Database error")
          ? `Use seu e-mail institucional (${INSTITUTION_DOMAIN}).`
          : error.message,
      );
      return;
    }
    setStep("code");
  }

  async function verify(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.verifyOtp({
      email: email.trim().toLowerCase(),
      token: code.trim(),
      type: "email",
    });
    setBusy(false);
    if (error) {
      setError("Código inválido ou expirado.");
      return;
    }
    navigate("/jogar", { replace: true });
  }

  return (
    <main className="narrow">
      <h1>Entrar</h1>
      {step === "email" ? (
        <form onSubmit={sendCode} className="stack">
          <label>
            E-mail institucional
            <input
              type="email"
              required
              autoComplete="email"
              placeholder={`nome${INSTITUTION_DOMAIN}`}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <button disabled={busy}>Receber código</button>
        </form>
      ) : (
        <form onSubmit={verify} className="stack">
          <p className="muted">Enviamos um código para {email}.</p>
          <label>
            Código
            <input
              inputMode="numeric"
              autoComplete="one-time-code"
              required
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
          </label>
          <button disabled={busy}>Entrar</button>
          <button type="button" className="link" onClick={() => setStep("email")}>
            Trocar e-mail
          </button>
        </form>
      )}
      {error && <p className="error">{error}</p>}
    </main>
  );
}
