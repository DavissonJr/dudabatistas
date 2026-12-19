"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { battle, type BattleResult } from "@/app/actions/player";
import Dialog from "@/components/Dialog";
import { Sprite } from "@/components/Mon";
import { fmtWhen } from "@/components/api";
import { useAct } from "@/components/useAct";
import type { BattleLog, MonDTO } from "@/lib/pokemon/meta";

/* eslint-disable @next/next/no-img-element */

export interface Opponent {
  id: string;
  name: string;
  image: string | null;
  rating: number;
  team: MonDTO[];
}
export interface PastBattle {
  id: number;
  won: boolean;
  log: BattleLog;
  created_at: Date;
  attacked: boolean;
  foe: string;
}

const power = (t: MonDTO[]) => t.reduce((a, m) => a + m.power, 0);

/** Mostra a batalha golpe a golpe a partir do registro que o servidor calculou. */
function Replay({ log, names, end }: { log: BattleLog; names: [string, string]; end: React.ReactNode }) {
  const [step, setStep] = useState(0);
  const total = log.hits.length;
  const done = step >= total;
  useEffect(() => {
    if (done) return;
    // batalha longa anda mais rápido: nunca passa de uns 20 segundos
    const t = setTimeout(() => setStep((s) => s + 1), step === 0 ? 900 : Math.min(750, 20_000 / total));
    return () => clearTimeout(t);
  }, [step, done, total]);

  const hp = log.teams.map((t) => t.map((m) => m.hp));
  for (const h of log.hits.slice(0, step)) hp[1 - h.side][h.to] = h.hp;
  const hit = step > 0 ? log.hits[step - 1] : null;
  // quem acabou de cair fica em cena até o próximo golpe
  const active = [0, 1].map((i) => (hit ? (i === hit.side ? hit.from : hit.to) : 0));

  return (
    <>
      <div className="duel">
        {([1, 0] as const).map((i) => {
          const m = log.teams[i][active[i]];
          const now = hp[i][active[i]];
          const pct = (now / m.hp) * 100;
          return (
            <div key={i} className={`duel-side side-${i}`}>
              <div className="duel-info">
                <small>{names[i]}</small>
                <b>{m.shiny && "✨ "}{m.name} <span>nv. {m.level}</span></b>
                <div className="hp"><span className={pct < 25 ? "low" : pct < 55 ? "mid" : ""} style={{ width: `${pct}%` }} /></div>
                <small>{now} / {m.hp}</small>
                <div className="duel-dots" aria-hidden="true">
                  {log.teams[i].map((_, k) => <i key={k} className={hp[i][k] > 0 ? "alive" : ""} />)}
                </div>
              </div>
              <div key={step} className={`duel-mon${hit ? (hit.side === i ? " attack" : " hurt") : ""}${now === 0 ? " fainted" : ""}`}>
                <Sprite id={m.speciesId} shiny={m.shiny} name={m.name} big size={150} />
                {hit && hit.side !== i && <em className={hit.eff > 1 ? "strong" : ""}>-{hit.dmg}</em>}
              </div>
            </div>
          );
        })}
      </div>
      {done ? (
        end
      ) : (
        <div className="duel-end">
          <p className="duel-text">
            {!hit
              ? "A batalha vai começar!"
              : `${log.teams[hit.side][hit.from].name} atacou!${hit.eff > 1 ? " Foi super efetivo!" : hit.eff < 1 ? " Não foi muito efetivo." : ""}`}
          </p>
          <button className="btn btn-ghost btn-sm" onClick={() => setStep(total)}>Pular para o resultado</button>
        </div>
      )}
    </>
  );
}

export default function Arena({ me, left, daily, team, foes, past }: {
  me: { name: string; rating: number; wins: number; losses: number };
  left: number;
  daily: number;
  team: MonDTO[];
  foes: Opponent[];
  past: PastBattle[];
}) {
  const { run, busy, toast } = useAct();
  const [result, setResult] = useState<BattleResult | null>(null);
  const [replay, setReplay] = useState<PastBattle | null>(null);

  const router = useRouter();
  const closeResult = () => {
    setResult(null);
    router.refresh();
  };

  async function fight(id: string) {
    const r = await run(() => battle(id));
    if (r.ok && r.data) setResult(r.data);
  }

  return (
    <>
      <div className="stats">
        <div className="stat stat-sub"><span className="stat-num">{me.rating}</span><span className="stat-label">seu ranking</span></div>
        <div className="stat stat-chat"><span className="stat-num">{me.wins} / {me.losses}</span><span className="stat-label">vitórias / derrotas</span></div>
        <div className="stat stat-tickets"><span className="stat-num">{left}</span><span className="stat-label">de {daily} batalhas restando hoje</span></div>
        <div className="stat stat-win"><span className="stat-num">{power(team)}</span><span className="stat-label">poder do seu time</span></div>
      </div>

      {team.length === 0 && (
        <div className="info-banner">Seu time está vazio. <Link className="link-btn" href="/pokemon">Escolher meus pokémon</Link></div>
      )}

      <section className="block">
        <h2>Desafiar</h2>
        {foes.length === 0 ? (
          <div className="card empty"><p>Ainda não há outros treinadores com time montado. Chame a galera do chat!</p></div>
        ) : (
          <div className="foes">
            {foes.map((f) => (
              <article key={f.id} className="card foe">
                <div className="who">
                  {f.image ? <img src={f.image} alt="" width={38} height={38} /> : <span className="avatar-fallback">{f.name[0]}</span>}
                  <div><b>{f.name}</b><small>Ranking {f.rating} · poder {power(f.team)}</small></div>
                </div>
                <div className="foe-team">
                  {f.team.map((m) => (
                    <span key={m.id}><Sprite id={m.speciesId} shiny={m.shiny} name={m.name} size={64} /><small>nv. {m.level}</small></span>
                  ))}
                </div>
                <button className="btn btn-primary btn-block" disabled={busy || left === 0 || team.length === 0} onClick={() => fight(f.id)}>Batalhar</button>
              </article>
            ))}
          </div>
        )}
      </section>

      {past.length > 0 && (
        <section className="card">
          <h2 className="card-title">Últimas batalhas</h2>
          <ul className="rows">
            {past.map((b) => {
              const won = b.won === b.attacked;
              return (
                <li key={b.id}>
                  <span className={`pill ${won ? "pill-open" : "pill-finished"}`}>{won ? "Vitória" : "Derrota"}</span>
                  <div className="grow">
                    {b.attacked ? `Você desafiou ${b.foe}` : `${b.foe} desafiou você`}
                    <div className="small muted">{fmtWhen(b.created_at)}</div>
                  </div>
                  <button className="btn btn-ghost btn-sm" onClick={() => setReplay(b)}>Assistir</button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {result && (
        <Dialog title={`${me.name} contra ${result.opponent}`} onClose={closeResult} wide>
          <Replay
            log={result.log}
            names={[me.name, result.opponent]}
            end={
              <div className="duel-end">
                <h3 className={result.won ? "up" : ""}>{result.won ? "Você venceu!" : `${result.opponent} venceu`}</h3>
                <p>Ranking {result.delta >= 0 ? "+" : ""}{result.delta}. Seu time ganhou experiência.</p>
                <button className="btn btn-primary" onClick={closeResult}>Continuar</button>
              </div>
            }
          />
        </Dialog>
      )}
      {replay && (
        <Dialog title={`Batalha contra ${replay.foe}`} onClose={() => setReplay(null)} wide>
          <Replay
            log={replay.log}
            names={replay.attacked ? [me.name, replay.foe] : [replay.foe, me.name]}
            end={<div className="duel-end"><h3>{replay.won === replay.attacked ? "Você venceu" : `${replay.foe} venceu`}</h3></div>}
          />
        </Dialog>
      )}
      {toast}
    </>
  );
}
