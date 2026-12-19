import Link from "next/link";
import Pokeball from "./Pokeball";
import SiteNav from "./SiteNav";
import ThemeToggle from "./ThemeToggle";
import LiveEngine, { PendingCount } from "./LiveEngine";
import { channelLogin } from "@/lib/env";
import type { UserRow } from "@/lib/twitch";

/** Cabeçalho do painel. Traz junto o motor da live: com qualquer página do painel aberta, ele roda. */
export default function AppHeader({ user }: { user: Pick<UserRow, "display_name" | "login" | "profile_image"> }) {
  return (
    <header className="app-header with-nav">
      <Link href="/" className="brand" title="Ver o site">
        <Pokeball size={34} className="brand-ball" />
        <span>Painel da Duda</span>
      </Link>
      <SiteNav
        label="Painel"
        links={[
          ["/dashboard", "Sorteios"],
          ["/dashboard/live", "Ao vivo"],
          ["/dashboard/resgates", "Resgates", <PendingCount key="n" />],
          ["/dashboard/loja", "Loja"],
          ["/dashboard/clipes", "Clipes"],
          ["/dashboard/comunidade", "Comunidade"],
          ["/dashboard/ajustes", "Ajustes"],
        ]}
      />
      <div className="header-user">
        <LiveEngine channel={channelLogin()} />
        <ThemeToggle />
        <Link className="user-chip" href="/jogar" title="Meu perfil de treinador">
          {user.profile_image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={user.profile_image} alt="" width={30} height={30} />
          ) : (
            <span className="avatar-fallback">{user.display_name[0]}</span>
          )}
          <span>{user.display_name}</span>
        </Link>
        <form action="/api/auth/logout" method="post">
          <button className="btn btn-ghost btn-sm" type="submit">
            Sair
          </button>
        </form>
      </div>
    </header>
  );
}
