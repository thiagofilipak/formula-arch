import { useState, type FormEvent } from "react";
import type { AuthError } from "@supabase/supabase-js";
import { Link, Navigate, useNavigate } from "react-router-dom";
import DitherBand from "../components/DitherBand";
import SitePage from "../components/SitePage";
import { supabase, INSTITUTION_DOMAIN } from "../lib/supabase";
import { useAuth } from "../lib/auth";

/** Erros do Supabase vêm em inglês; aqui viram instruções claras para o aluno. */
function sendCodeMessage(error: AuthError): string {
  // O trigger de domínio no banco aparece como erro genérico do Supabase.
  if (error.message.includes("Database error")) return `use seu e-mail institucional (${INSTITUTION_DOMAIN}).`;
  // "you can only request this after 59 seconds": um código por minuto para cada e-mail.
  const seconds = /after (\d+) seconds?/i.exec(error.message)?.[1];
  if (seconds) return `espere ${seconds} segundos para pedir outro código. o primeiro ainda deve chegar.`;
  if (isTooManyRequests(error)) return "muitos pedidos de código agora. espere alguns minutos e tente de novo.";
  console.error(error);
  return "não foi possível enviar o código agora. tente de novo em instantes.";
}

function isTooManyRequests(error: AuthError): boolean {
  return error.status === 429 || error.code === "over_request_rate_limit" || error.code === "over_email_send_rate_limit";
}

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
      setError(sendCodeMessage(error));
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
      setError(
        isTooManyRequests(error)
          ? "muitas tentativas. espere alguns minutos e tente de novo."
          : "código inválido ou expirado. o código vale 15 minutos; para pedir outro, use o link abaixo.",
      );
      return;
    }
    navigate("/jogar", { replace: true });
  }

  return (
    <SitePage className="entry" action={<Link to="/">ranking</Link>}>
      <main className="entry-main">
        <section className="entry-intro">
          <div className="soft">quiz ao vivo</div>
          <h1>entrar</h1>
          <p className="soft">
            {step === "email"
              ? `use seu e-mail institucional (${INSTITUTION_DOMAIN}). enviamos um código para você entrar.`
              : `enviamos um código para ${email}. ele pode levar um minuto para chegar e vale por 15 minutos.`}
          </p>
        </section>

        <section className="entry-form">
          {step === "email" ? (
            <form onSubmit={sendCode} className="site-form">
              <label className="site-field">
                e-mail institucional
                <input
                  type="email"
                  required
                  autoComplete="email"
                  placeholder={`nome${INSTITUTION_DOMAIN}`}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>
              <button className="site-button" disabled={busy}>
                [ {busy ? "enviando…" : "receber código →"} ]
              </button>
            </form>
          ) : (
            <form onSubmit={verify} className="site-form">
              <label className="site-field">
                código
                <input
                  className="code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  required
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                />
              </label>
              <button className="site-button" disabled={busy}>
                [ {busy ? "entrando…" : "entrar →"} ]
              </button>
              <button type="button" className="site-link" onClick={() => setStep("email")}>
                pedir outro código ou trocar e-mail
              </button>
            </form>
          )}
          {error && <p className="site-error">! {error}</p>}
        </section>
      </main>
      <DitherBand pixel={3} className="site-dither" />
    </SitePage>
  );
}
