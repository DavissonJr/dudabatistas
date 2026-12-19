import Link from "next/link";
import { HomeHeadline, HomePills, type PublicState } from "./HomeLive";
import { UserBox } from "@/components/SiteHeader";
import { db } from "@/lib/db";
import { isLoginAllowed } from "@/lib/env";
import { getChannel, getPlayer, type PlayerRow } from "@/lib/player";
import { PLATFORM_DEFAULTS } from "@/lib/platform-settings";
import "./home.css";

/* eslint-disable @next/next/no-img-element */

const TWITCH = "https://www.twitch.tv/dudabatistas";
const DISCORD = "https://discord.gg/xVf7nec7D";
const CURSE = "https://curse.com.br/?ref=dudabatistas";

const ERRORS: Record<string, string> = {
  denied: "Login cancelado na Twitch.",
  state: "A sessão de login expirou. Tente de novo.",
  oauth: "Não foi possível entrar com a Twitch. Tente de novo em instantes.",
};

const FAQ = [
  ["Como posso participar das partidas?", "Depende do jogo. Em vários você pode entrar pelo chat."],
  ["Vocês aceitam sugestões de jogos?", "Sim! Mande no chat da Twitch, no Discord ou por e-mail."],
  ["Como posso ajudar o canal?", "Seguindo, assinando, doando (sempre opcional) ou participando das lives."],
  ["Tem Discord?", "Tem sim! Entre pelo botão no topo da página."],
];

const RULES = [
  ["Respeito acima de tudo", "Nada de ofensas, preconceito ou ataques pessoais."],
  ["Sem spam ou flood", "Não repita mensagens nem poste links sem permissão."],
  ["Sem autopromoção", "Não divulgue canais ou redes sem autorização."],
  ["Siga as regras da Twitch", "Nada de conteúdo impróprio ou ilegal."],
  ["Respeite a streamer e os mods", "A palavra dos moderadores é final."],
];

export default async function Home({ searchParams }: { searchParams: Promise<{ error?: string; entrar?: string }> }) {
  const { error, entrar } = await searchParams;
  let player: PlayerRow | null = null;
  let settings = PLATFORM_DEFAULTS;
  let state: PublicState = { live: false, viewers: null, sub: null, follower: null, donate: null, donateInfo: null };
  try {
    const sql = await db();
    const [p, ch] = await Promise.all([getPlayer(), getChannel(sql)]);
    player = p;
    settings = ch.settings;
    state = {
      live: ch.live, viewers: ch.live_viewers, sub: ch.last_sub, follower: ch.last_follower,
      donate: ch.last_donate, donateInfo: ch.last_donate_info,
    };
  } catch (err) {
    // a página inicial continua no ar mesmo se o banco falhar
    console.error("[home]", err);
  }
  const message = error ? (ERRORS[error] ?? "Algo deu errado. Tente de novo.") : entrar && !player ? "Entre com a Twitch para abrir essa página." : null;

  return (
    <div className="home">
      <header className="h-top">
        <a className="h-brand" href="#topo">Duda Batista</a>
        <nav aria-label="Principal">
          <a href="#plataforma">Pokémon e loja</a>
          <a href="#comunidade">Comunidade</a>
          <a href="#lives">Lives</a>
          <a href="#jogos">Jogos</a>
          <a href="#curse">Curse</a>
          <a href="#faq">FAQ</a>
          <a href="#regras">Regras</a>
        </nav>
        <UserBox player={player} pointsName={settings.points_name} isAdmin={!!player && isLoginAllowed(player.login)} />
      </header>

      <main id="topo">
        {message && <div className="alert alert-error" role="alert">{message}</div>}
        <div className="h-hero">
          <div>
            <HomeHeadline initial={state} />
            <h1>Bora jogar PXG comigo?</h1>
            <p>Eu sou a Duda. Aqui na live a gente joga, ri e faz amizades de verdade.</p>
            <div className="h-btns">
              <a className="h-btn tw" href={TWITCH} target="_blank" rel="noopener">Assistir na Twitch</a>
              <a className="h-btn dc" href={DISCORD} target="_blank" rel="noopener">Entrar no Discord</a>
              <a className="h-btn cs" href={CURSE} target="_blank" rel="noopener">Curse Diamonds</a>
            </div>
          </div>
          <div className="h-pic">
            <img src="/home/duda.jpg" alt="Ilustração da Duda de fone rosa, moletom PXG e pelúcias, em seu quarto gamer" />
          </div>
        </div>

        <section id="ao-vivo">
          <h2>Ao vivo</h2>
          <p className="dex-sub">A live pode estar rolando agora. Toque no Rotom Dex para abrir.</p>
          <a className="dex" href={TWITCH} target="_blank" rel="noopener" aria-label="Clique aqui para a live: abrir a Twitch da Duda">
            <span className="dex-float">
              <img src="/home/rotom.webp" alt="" width={466} height={429} />
              <span className="dex-screen" aria-hidden="true">
                <span className="dex-track">
                  {[0, 1, 2, 3].map((i) => <span key={i}>Clique aqui para a live ♥</span>)}
                </span>
              </span>
            </span>
          </a>
        </section>

        <section id="plataforma">
          <h2>Jogue com a live</h2>
          <div className="h-grid">
            <Link className="h-box" href="/jogar">
              <h3>Assista e ganhe</h3>
              <p>Cada {settings.points_minutes} minutos de live valem {settings.points_amount} {settings.points_name}. Entre com a Twitch para ver e gastar os seus.</p>
            </Link>
            <Link className="h-box" href="/pokemon">
              <h3>Capture pokémon</h3>
              <p>Quando um aparecer no chat, mande {settings.spawn_command}. Tem de Pidgey até Arceus.</p>
            </Link>
            <Link className="h-box" href="/mercado">
              <h3>Troque e batalhe</h3>
              <p>Negocie no mercado e enfrente outros treinadores na arena.</p>
            </Link>
            <Link className="h-box" href="/loja">
              <h3>Resgate na loja</h3>
              <p>Use seus {settings.points_name} nos prêmios que a Duda preparou.</p>
            </Link>
            <Link className="h-box" href="/jogar">
              <h3>Mantenha a sequência</h3>
              <p>Venha em dias de live seguidos e ganhe um bônus cada vez maior.</p>
            </Link>
            <Link className="h-box" href="/clipes">
              <h3>Clipe da semana</h3>
              <p>Envie seu clipe favorito e vote. O mais votado vira TikTok.</p>
            </Link>
          </div>
        </section>

        <section id="comunidade">
          <h2>Comunidade</h2>
          <HomePills initial={state} />
        </section>

        <section id="lives">
          <h2>Quando tem live</h2>
          <div className="h-grid">
            <div className="h-box"><div className="h-hour">15h – 17h</div><h3>Live da tarde</h3><p>Geralmente a gente começa por aqui, no horário de Brasília.</p></div>
            <div className="h-box"><div className="h-hour">22h30</div><h3>Live fixa</h3><p>Todos os dias. É a que você não pode perder.</p></div>
            <div className="h-box"><h3>Entre nas partidas</h3><p>Dependendo do jogo, você joga junto. Peça no chat.</p></div>
          </div>
        </section>

        <section id="jogos">
          <h2>O que eu jogo</h2>
          <div className="h-grid">
            <div className="h-box"><h3>PXG</h3><p>O jogo principal do canal. Quests, dicas e muita bagunça.</p></div>
            <div className="h-box"><h3>Stardew Valley</h3><p>Para relaxar na fazenda.</p></div>
            <div className="h-box"><h3>The Sims</h3><p>Famílias, casas e confusões.</p></div>
            <div className="h-box"><h3>Fortnite</h3><p>E outros jogos que você sugerir no chat.</p></div>
          </div>
        </section>

        <section id="curse">
          <div className="h-curse">
            <img src="/home/curse.png" alt="Logo Curse Diamonds" loading="lazy" />
            <div>
              <h2>Curse Diamonds</h2>
              <p>Parceria do canal. Conheça a Curse e apoie a live.</p>
              <a className="h-btn cs" href={CURSE} target="_blank" rel="noopener">Ir para a Curse</a>
            </div>
          </div>
        </section>

        <section id="faq">
          <h2>Perguntas frequentes</h2>
          {FAQ.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}
        </section>

        <section id="regras">
          <h2>Regras do chat</h2>
          <ul className="h-rules">
            {RULES.map(([t, d]) => <li key={t}><b>{t}</b><span>{d}</span></li>)}
          </ul>
        </section>
      </main>

      <footer className="h-foot">
        <span>Parcerias e contato: <a href="mailto:dudabatistacontato@gmail.com">dudabatistacontato@gmail.com</a></span>
        <span>
          <a href={TWITCH} target="_blank" rel="noopener">Twitch</a> · <a href={DISCORD} target="_blank" rel="noopener">Discord</a>
        </span>
      </footer>
    </div>
  );
}
