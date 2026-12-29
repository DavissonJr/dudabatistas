"use client";

import { useEffect, useState } from "react";
import Gains from "@/components/Gains";
import { api } from "@/components/api";
import type { BattleView } from "@/lib/arena";
import { spriteUrl } from "@/lib/pokemon/meta";
import { Hud } from "./DuelRoom";

/* eslint-disable @next/next/no-img-element */

/** Mostra a batalha automática golpe a golpe, a partir do registro que o servidor calculou. */
export default function AutoBattle({ id, me, again, onClose }: {
  id: number;
  me: string;
  /** botão para emendar outra batalha rápida */
  again?: React.ReactNode;
  onClose: () => void;
}) {
  const [battle, setBattle] = useState<BattleView | null>(null);
  const [error, setError] = useState("");
  const [step, setStep] = useState(0);

  useEffect(() => {
    let on = true;
    api<BattleView>(`/api/arena?batalha=${id}`).then(
      (b) => on && setBattle(b),
      (err) => on && setError(err instanceof Error ? err.message : "Sem conexão com o servidor."),
    );
    return () => { on = false; };
  }, [id]);

  const total = battle?.log.hits.length ?? 0;
  const done = !!battle && step > total;
  useEffect(() => {
    if (!battle || done) return;
    // batalha longa anda mais rápido: nunca passa de uns 20 segundos
    const t = setTimeout(() => setStep((s) => s + 1), step === 0 ? 1000 : Math.min(800, 20_000 / total));
    return () => clearTimeout(t);
  }, [battle, step, total, done]);

  if (error) {
    return (
      <div className="card empty">
        <p>{error}</p>
        <button className="btn btn-primary" onClick={onClose}>Voltar para a arena</button>
      </div>
    );
  }
  if (!battle) return <div className="card empty"><p>Preparando a batalha...</p></div>;

  const { log } = battle;
  const names = [me, battle.foe];
  const hp = log.teams.map((t) => t.map((m) => m.hp));
  for (const h of log.hits.slice(0, step)) hp[1 - h.side][h.to] = h.hp;
  const hit = step > 0 ? log.hits[Math.min(step, total) - 1] : null;
  // quem acabou de cair fica em cena até o próximo golpe
  const active = [0, 1].map((i) => (hit ? (i === hit.side ? hit.from : hit.to) : 0));

  return (
    <section className="duel-room">
      <div className="field-2d">
        {([0, 1] as const).map((s) => {
          const m = log.teams[s][active[s]];
          return <Hud key={s} side={s} name={names[s]} mon={{ ...m, max: m.hp }} hp={hp[s][active[s]]} alive={hp[s].map((h) => h > 0)} />;
        })}
        {([0, 1] as const).map((s) => {
          const m = log.teams[s][active[s]];
          const cls = hit && !done ? (hit.side === s ? " attack" : " hurt") : "";
          return (
            <div key={s} className={`spot spot-${s}`}>
              <div key={step} className={`duel-mon${cls}${hp[s][active[s]] === 0 ? " fainted" : ""}`}>
                <img src={spriteUrl(m.speciesId, m.shiny)} alt={m.name} width={96} height={96} />
                {hit && !done && hit.side !== s && <em className={hit.eff > 1 ? "strong" : ""}>-{hit.dmg}</em>}
              </div>
            </div>
          );
        })}
      </div>
      {done ? (
        <div className="card battle-end" role="status">
          <h2>{battle.won ? "Você venceu!" : `${battle.foe} venceu`}</h2>
          <Gains gains={battle.gains} />
          {/* as "turn" que chegam aqui são do tempo em que toda batalha era automática e valia ranking */}
          {battle.kind !== "turn" && (
            <p className="muted">
              {battle.gains.length ? "Batalha automática não muda o ranking." : "Você já fez as batalhas automáticas que dão experiência hoje. Os duelos por turnos ainda dão!"}
            </p>
          )}
          <div className="btn-row">
            {battle.kind === "quick" && again}
            <button className="btn btn-ghost" onClick={onClose}>Voltar para a arena</button>
          </div>
        </div>
      ) : (
        <>
          <p className="duel-status">
            {!hit ? "A batalha vai começar!"
              : `${log.teams[hit.side][hit.from].name} atacou!${hit.eff > 1 ? " Foi super efetivo!" : hit.eff < 1 ? " Não foi muito efetivo." : ""}`}
          </p>
          <div className="duel-quit"><button className="btn btn-ghost btn-sm" onClick={() => setStep(total + 1)}>Pular para o resultado</button></div>
        </>
      )}
    </section>
  );
}
