"use client";

import { useEffect, useState } from "react";
import { catchSpawn } from "@/app/actions/player";
import { catchReward, type Ball, type SpawnDTO } from "@/lib/pokemon/meta";
import { Rarity, Sprite, Types } from "./Mon";
import ShareMon from "./ShareMon";
import { api, fmt } from "./api";
import { useAct } from "./useAct";

export function useCountdown(endsAt: string | null): number {
  const [left, setLeft] = useState(0);
  useEffect(() => {
    if (!endsAt) return;
    const tick = () => setLeft(Math.max(0, Math.ceil((new Date(endsAt).getTime() - Date.now()) / 1000)));
    tick();
    const t = setInterval(tick, 500);
    return () => clearInterval(t);
  }, [endsAt]);
  return endsAt ? left : 0;
}

/** Aviso em todas as páginas da plataforma quando tem pokémon solto no chat. */
export default function SpawnBanner({
  loggedIn, initial, great, ultra, pointsName, rewards,
}: {
  loggedIn: boolean;
  initial: SpawnDTO | null;
  great: number;
  ultra: number;
  pointsName: string;
  rewards: number[];
}) {
  const [spawn, setSpawn] = useState(initial);
  const [tried, setTried] = useState<{ id: number; text: string; monId?: number | null } | null>(null);
  const { run, busy, toast } = useAct();
  const left = useCountdown(spawn?.endsAt ?? null);

  useEffect(() => {
    const load = () => {
      if (!document.hidden) api<{ spawn: SpawnDTO | null }>("/api/public/state").then((d) => setSpawn(d.spawn)).catch(() => {});
    };
    const t = setInterval(load, 10_000);
    return () => clearInterval(t);
  }, []);

  async function go(ball: Ball) {
    if (!spawn) return;
    const r = await run(() => catchSpawn(spawn.id, ball));
    if (r.ok) setTried({ id: spawn.id, text: r.message ?? "", monId: r.data?.monId });
    else if (r.error.includes("já tentou")) setTried({ id: spawn.id, text: r.error });
  }

  if (!spawn || left <= 0) return toast;
  const reward = catchReward(rewards, spawn.rarity, spawn.shiny);
  return (
    <section className="spawn-banner" aria-label="Pokémon solto no chat">
      <Sprite id={spawn.speciesId} shiny={spawn.shiny} name={spawn.name} big size={110} />
      <div className="spawn-text">
        <p className="spawn-kicker">Apareceu no chat · foge em {left}s</p>
        <h2>{spawn.shiny && "✨ "}{spawn.name} <small>nível {spawn.level}</small></h2>
        <p><Types types={spawn.types} /> <Rarity value={spawn.rarity} /></p>
        {reward > 0 && <p className="spawn-prize">Capturar vale +{fmt(reward)} {pointsName}</p>}
      </div>
      {tried?.id === spawn.id ? (
        <div>
          <p className="spawn-result">{tried.text}</p>
          {tried.monId && <ShareMon id={tried.monId} name={spawn.name} />}
        </div>
      ) : loggedIn ? (
        <div className="spawn-actions">
          <button className="btn btn-primary" disabled={busy} onClick={() => go("poke")}>Jogar Poké Ball</button>
          <button className="btn btn-secondary" disabled={busy} onClick={() => go("great")}>Great Ball · {fmt(great)}</button>
          <button className="btn btn-secondary" disabled={busy} onClick={() => go("ultra")}>Ultra Ball · {fmt(ultra)}</button>
          <small>Uma tentativa por pokémon. As bolas melhores custam {pointsName}.</small>
        </div>
      ) : (
        <a className="btn btn-twitch" href="/api/auth/login?como=viewer">Entrar para capturar</a>
      )}
      {toast}
    </section>
  );
}
