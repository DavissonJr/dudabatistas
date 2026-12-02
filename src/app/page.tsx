import { redirect } from "next/navigation";
import Pokeball from "@/components/Pokeball";
import TwitchIcon from "@/components/TwitchIcon";
import { getCurrentUser } from "@/lib/auth";

const ERRORS: Record<string, string> = {
  not_allowed: "Essa conta da Twitch não tem acesso a este painel.",
  denied: "Login cancelado na Twitch.",
  state: "A sessão de login expirou. Tente de novo.",
  oauth: "Não foi possível entrar com a Twitch. Confira as variáveis TWITCH_CLIENT_ID / SECRET e a Redirect URL.",
};

export default async function Home({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  let setupError: string | null = null;
  let loggedIn = false;
  try {
    loggedIn = !!(await getCurrentUser());
  } catch (err) {
    setupError = err instanceof Error ? err.message : "Erro de configuração";
  }
  if (loggedIn) redirect("/dashboard");
  const { error } = await searchParams;
  const message = setupError ? `Configuração: ${setupError}` : error ? (ERRORS[error] ?? "Algo deu errado.") : null;

  return (
    <main className="landing">
      <section className="hero">
        <div className="hero-ball">
          <Pokeball size={150} className="float" />
          <span className="hero-glow" />
        </div>
        <p className="eyebrow">twitch.tv/dudabatistas · PokeXGames</p>
        <h1>
          Sorteios da <span className="grad-text">Duda</span>
        </h1>
        <p className="lead">
          Os subs participam <b>automaticamente</b>, mesmo fora da live 💜
          <br />
          Quem não é sub digita o comando no chat e concorre também!
        </p>

        {message && <div className="alert alert-error">{message}</div>}

        <a className="btn btn-twitch btn-lg" href="/api/auth/login">
          <TwitchIcon size={22} /> Entrar com a Twitch
        </a>

        <div className="features">
          <div className="feature">
            <span className="feature-icon">💜</span>
            <h3>Subs garantidos</h3>
            <p>Puxa a lista de subs direto da Twitch. Ninguém precisa estar na live.</p>
          </div>
          <div className="feature">
            <span className="feature-icon">🎟️</span>
            <h3>Chances configuráveis</h3>
            <p>Defina quantos bilhetes cada Tier ganha a mais que um não-sub.</p>
          </div>
          <div className="feature">
            <span className="feature-icon">⏰</span>
            <h3>Tempo pra responder</h3>
            <p>Não-sub sorteado responde no chat dentro do prazo. Re-roll quando você quiser.</p>
          </div>
        </div>
      </section>
      <footer className="foot">feito com 💜 pra Duda</footer>
    </main>
  );
}
