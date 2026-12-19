import Link from "next/link";
import Flame from "./Flame";
import Pokeball from "./Pokeball";
import SiteNav from "./SiteNav";
import ThemeToggle from "./ThemeToggle";
import TwitchIcon from "./TwitchIcon";
import { fmt } from "./api";
import type { PlayerRow } from "@/lib/player";

/* eslint-disable @next/next/no-img-element */

export function UserBox({ player, pointsName, isAdmin, streak = 0 }: {
  player: PlayerRow | null;
  pointsName: string;
  isAdmin: boolean;
  streak?: number;
}) {
  if (!player) {
    return (
      <div className="header-user">
        <ThemeToggle />
        <a className="btn btn-twitch btn-sm" href="/api/auth/login?como=viewer">
          <TwitchIcon size={16} /> Entrar com a Twitch
        </a>
      </div>
    );
  }
  return (
    <div className="header-user">
      <ThemeToggle />
      {isAdmin && <Link className="btn btn-ghost btn-sm" href="/dashboard">Painel</Link>}
      <Link className="user-chip" href="/jogar" title="Meu perfil">
        {player.profile_image ? (
          <img src={player.profile_image} alt="" width={30} height={30} />
        ) : (
          <span className="avatar-fallback">{player.display_name[0]}</span>
        )}
        {streak > 0 && (
          <span className="streak-chip" title={`${streak} ${streak === 1 ? "dia" : "dias"} de live seguidos`}>
            <Flame size={15} /> {streak}
          </span>
        )}
        <span className="user-points">{fmt(player.points)} <small>{pointsName}</small></span>
      </Link>
      <form action="/api/auth/logout" method="post">
        <button className="btn btn-ghost btn-sm" type="submit">Sair</button>
      </form>
    </div>
  );
}

export default function SiteHeader(props: { player: PlayerRow | null; pointsName: string; isAdmin: boolean; streak: number; arena: number }) {
  return (
    <header className="app-header with-nav">
      <Link href="/" className="brand">
        <Pokeball size={32} className="brand-ball" />
        <span>Duda Batista</span>
      </Link>
      <SiteNav
        label="Plataforma"
        links={[
          ["/jogar", "Perfil"],
          ["/pokemon", "Pokémon"],
          ["/mercado", "Mercado"],
          ["/arena", "Arena", props.arena > 0 && <span key="n" className="nav-count" title="Desafios e batalhas novas">{props.arena}</span>],
          ["/loja", "Loja"],
          ["/clipes", "Clipes"],
          ["/ranking", "Ranking"],
        ]}
      />
      <UserBox {...props} />
    </header>
  );
}
