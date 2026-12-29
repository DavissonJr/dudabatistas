"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { acceptChallenge, closeChallenge } from "@/app/actions/player";
import type { Lobby } from "@/lib/arena";
import { api } from "./api";
import { useAct } from "./useAct";

const EVERY = 20_000;

/** Nas outras páginas do site: avisa que alguém desafiou e deixa a pessoa visível para ser desafiada. */
export default function DuelInvite() {
  const away = usePathname() !== "/arena";
  const router = useRouter();
  const { run, busy, toast } = useAct();
  const [lobby, setLobby] = useState<Lobby | null>(null);

  useEffect(() => {
    if (!away) return;
    let on = true;
    const ask = () => {
      if (!document.hidden) api<Lobby>("/api/arena").then((l) => on && setLobby(l), () => {});
    };
    ask();
    const t = setInterval(ask, EVERY);
    document.addEventListener("visibilitychange", ask);
    return () => {
      on = false;
      clearInterval(t);
      document.removeEventListener("visibilitychange", ask);
      setLobby(null);
    };
  }, [away]);

  const c = lobby?.incoming[0];
  const drop = () => setLobby((l) => l && { ...l, incoming: l.incoming.slice(1) });
  return (
    <>
      {away && lobby?.duel ? (
        <div className="info-banner duel-invite">
          <span className="grow">Você tem um duelo em andamento.</span>
          <Link className="btn btn-primary btn-sm" href="/arena">Voltar para o duelo</Link>
        </div>
      ) : away && c ? (
        <div className="info-banner duel-invite" role="alert">
          <span className="grow"><b>{c.name}</b> desafiou você para {c.mode === "auto" ? "uma batalha sem turnos" : "um duelo por turnos"}!</span>
          <button className="btn btn-primary btn-sm" disabled={busy} onClick={async () => {
            const r = await run(() => acceptChallenge(c.challenge));
            if (r.ok) router.push(r.data?.battle ? `/arena?batalha=${r.data.battle}` : "/arena");
            else drop();
          }}>Aceitar</button>
          <button className="btn btn-ghost btn-sm" disabled={busy} onClick={async () => {
            await run(() => closeChallenge(c.challenge));
            drop();
          }}>Recusar</button>
        </div>
      ) : null}
      {toast}
    </>
  );
}
