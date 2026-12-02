import Link from "next/link";
import Pokeball from "./Pokeball";
import type { UserRow } from "@/lib/twitch";

export default function AppHeader({ user }: { user: Pick<UserRow, "display_name" | "login" | "profile_image"> }) {
  return (
    <header className="app-header">
      <Link href="/dashboard" className="brand">
        <Pokeball size={34} className="brand-ball" />
        <span>
          Sorteios da <b className="grad-text">Duda</b>
        </span>
      </Link>
      <div className="header-user">
        <a
          className="user-chip"
          href={`https://www.twitch.tv/${user.login}`}
          target="_blank"
          rel="noreferrer"
          title="Abrir canal na Twitch"
        >
          {user.profile_image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={user.profile_image} alt="" width={30} height={30} />
          ) : (
            <span className="avatar-fallback">{user.display_name[0]}</span>
          )}
          <span>{user.display_name}</span>
        </a>
        <form action="/api/auth/logout" method="post">
          <button className="btn btn-ghost btn-sm" type="submit">
            Sair
          </button>
        </form>
      </div>
    </header>
  );
}
