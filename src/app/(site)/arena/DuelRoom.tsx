"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { playTurn, quitDuel } from "@/app/actions/player";
import Gains from "@/components/Gains";
import { api } from "@/components/api";
import { useAct } from "@/components/useAct";
import type { DuelView } from "@/lib/arena";
import {
  ENERGY_MAX, FURY_TURN, GRACE_MS, ROLES, eventMs, monOf, monPick, phaseSeconds,
  type DuelEvent, type Fighter, type Move, type Pick, type Role, type SideIx,
} from "@/lib/pokemon/duel";
import { SPECIALS, TYPES, spriteUrl } from "@/lib/pokemon/meta";

/* eslint-disable @next/next/no-img-element */

export const MOVES: { id: Move; icon: string; label: string; hint: string }[] = [
  { id: "attack", icon: "⚔️", label: "Atacar", hint: "Interrompe quem carrega" },
  { id: "defend", icon: "🛡️", label: "Defender", hint: "Bloqueia o ataque e revida" },
  { id: "charge", icon: "💥", label: "Carregar", hint: "Quebra a defesa" },
  { id: "special", icon: "✨", label: "Especial", hint: "Golpe do seu tipo" },
];
const moveOf = (p: Pick) => MOVES.find((m) => m.id === p) ?? { icon: "🔄", label: "Trocar" };

/** Como a cena está depois dos primeiros `n` acontecimentos do turno. */
function sceneAt(v: DuelView, n: number) {
  const active: [number, number] = [...v.before.active];
  const hp = v.before.hp.map((t) => [...t]);
  let picks: [Pick, Pick] | null = null;
  for (const e of v.events.slice(0, n)) {
    if (e.k === "reveal") picks = e.picks;
    if (e.k === "enter") {
      active[e.side] = e.to;
      if (e.side === 1) hp[1][e.to] = Math.max(hp[1][e.to], 1);
    }
    if (e.k === "hit") hp[1 - e.side][active[1 - e.side]] = e.hp;
  }
  // acabou a animação: vale o que o servidor disse
  if (n >= v.events.length) {
    return {
      active: [v.me.active, v.foe.active], picks,
      hp: [v.me.team.map((f) => f.hp), v.foe.team.map((f) => f.mon?.hp ?? 1)],
    };
  }
  return { active, hp, picks };
}

function describe(e: DuelEvent | null, v: DuelView, name: (s: SideIx) => string): string {
  if (!e) return "";
  switch (e.k) {
    case "auto": return e.side === 0 ? "Seu tempo acabou: jogada automática." : `O tempo de ${v.foe.name} acabou: jogada automática.`;
    case "reveal": return `Você: ${moveOf(e.picks[0]).label}. ${v.foe.name}: ${moveOf(e.picks[1]).label}.`;
    case "enter": return `${name(e.side)} entrou em campo!`;
    case "stop": return `${name(e.side)} foi interrompido e perdeu o golpe!`;
    case "faint": return `${name(e.side)} caiu!`;
    case "calm": return "Ninguém atacou.";
    case "hit": {
      const eff = e.eff > 1 ? " Foi super efetivo!" : e.eff < 1 ? " Não foi muito efetivo." : "";
      const who = name(e.side);
      if (e.move === "counter") return `${who} defendeu e revidou!${eff}`;
      if (e.move === "special") return `${who} usou ${SPECIALS[e.type]}!${e.blocked ? " A defesa segurou metade." : ""}${eff}`;
      if (e.blocked) return `${who} atacou, mas a defesa segurou.`;
      return `${who} ${e.move === "charge" ? "soltou o golpe carregado" : "atacou"}!${eff}`;
    }
  }
}

export function Bar({ hp, max }: { hp: number; max: number }) {
  const pct = (hp / max) * 100;
  return <div className="hp"><span className={pct < 25 ? "low" : pct < 55 ? "mid" : ""} style={{ width: `${pct}%` }} /></div>;
}

export function Hud({ side, name, mon, hp, energy, alive }: {
  side: SideIx; name: string; mon: { name: string; shiny: boolean; max: number; level: number; role?: Role } | null; hp: number;
  /** só no duelo por turnos */
  energy?: number;
  alive: boolean[];
}) {
  return (
    <div className={`hud hud-${side}`}>
      <small className="hud-name">{name}</small>
      {mon ? (
        <>
          <b>{mon.shiny && "✨ "}{mon.name}</b>
          <Bar hp={hp} max={mon.max} />
          <small>{hp} / {mon.max} · {mon.role ? <span title={ROLES[mon.role].hint}>{ROLES[mon.role].label}</span> : `nv. ${mon.level}`}</small>
        </>
      ) : <b>Escolhendo...</b>}
      <div className="hud-foot">
        <span className="duel-dots" role="img" aria-label={`${alive.filter(Boolean).length} pokémon de pé`}>
          {alive.map((a, k) => <i key={k} className={a ? "alive" : ""} />)}
        </span>
        {energy !== undefined && <span className={`energy${energy >= ENERGY_MAX ? " full" : ""}`} role="img" aria-label={`Especial: ${energy} de ${ENERGY_MAX}`}>
          {Array.from({ length: ENERGY_MAX }, (_, k) => <i key={k} className={k < energy ? "on" : ""} />)}
        </span>}
      </div>
    </div>
  );
}

const REASONS = {
  ko: "",
  time: "O duelo passou do limite de turnos: venceu quem tinha mais vida.",
  afk: "Alguém ficou 3 jogadas seguidas sem escolher.",
  quit: "Houve desistência.",
};

export default function DuelRoom({ id, onClose }: { id: number; onClose: () => void }) {
  const { run, busy, toast } = useAct();
  const [view, setView] = useState<DuelView | null>(null);
  const [step, setStep] = useState(0);
  const [gone, setGone] = useState("");
  const [, tick] = useState(0);
  const [quitting, setQuitting] = useState(false);
  const last = useRef<DuelView | null>(null);
  const ends = useRef(0);
  const asking = useRef(false);

  const apply = useCallback((v: DuelView) => {
    const old = last.current;
    if (old && v.version < old.version) return; // resposta atrasada
    last.current = v;
    ends.current = Date.now() + v.left;
    // quem abre a página no meio do duelo não revê o turno que já passou
    if (!old) setStep(v.events.length);
    else if (v.version !== old.version) setStep(0);
    setView(v);
  }, []);

  const ask = useCallback(async () => {
    if (asking.current) return;
    asking.current = true;
    try {
      apply(await api<DuelView>(`/api/arena?duelo=${id}`));
    } catch (err) {
      // sem nenhuma resposta até agora não há o que mostrar; no meio do duelo, tenta de novo sozinho
      if (!last.current) setGone(err instanceof Error ? err.message : "Sem conexão com o servidor.");
    } finally {
      asking.current = false;
    }
  }, [apply, id]);

  const version = view?.version;
  const total = view?.events.length ?? 0;
  const playing = step < total;
  const over = !!view?.result;

  useEffect(() => { ask(); }, [ask]);

  // depende só da duração: uma resposta nova do mesmo turno não pode reiniciar a animação
  const wait = playing ? eventMs(view!.events[step]) : 0;
  useEffect(() => {
    if (!wait) return;
    const t = setTimeout(() => setStep((s) => s + 1), wait);
    return () => clearTimeout(t);
  }, [version, step, wait]);

  // contra uma pessoa, pergunta sempre; no treino, só quando o tempo acaba. Durante a animação, não precisa
  useEffect(() => {
    if (over || playing) return;
    const t = setInterval(() => {
      tick((n) => n + 1);
      const v = last.current;
      if (v && (!v.training || Date.now() > ends.current + GRACE_MS)) ask();
    }, 1000);
    return () => clearInterval(t);
  }, [ask, over, playing]);

  const canPick = !!view?.mustPick && !playing && !busy;
  const play = useCallback(async (p: Pick) => {
    const v = last.current;
    if (!v) return;
    const r = await run(() => playTurn(v.id, v.version, p));
    if (r.ok && r.data) apply(r.data);
    else ask();
  }, [apply, ask, run]);

  const canMove = (m: Move) => canPick && view!.phase === "turn" && (m !== "special" || view!.me.energy >= ENERGY_MAX);
  const canEnter = (k: number) =>
    canPick && view!.me.team[k].hp > 0 && k !== view!.me.active && (view!.phase !== "turn" || view!.me.cooldown === 0);

  if (gone) {
    return (
      <div className="card empty">
        <p>{gone}</p>
        <button className="btn btn-primary" onClick={onClose}>Voltar para a arena</button>
      </div>
    );
  }
  if (!view) return <div className="card empty"><p>Entrando no duelo...</p></div>;

  const now = playing && step > 0 ? view.events[step - 1] : null;
  const scene = sceneAt(view, step);
  const mons: [Fighter | null, Fighter | null] = [view.me.team[scene.active[0]] ?? null, view.foe.team[scene.active[1]]?.mon ?? null];
  const nameOf = (s: SideIx) => mons[s]?.name ?? "O pokémon";
  const secs = Math.max(0, Math.min(phaseSeconds(view.phase), Math.ceil((ends.current - Date.now()) / 1000)));
  const upset = view.phase === "turn" && view.turn > FURY_TURN;

  const status = playing
    ? describe(now, view, nameOf)
    : view.mustPick
      ? view.phase === "lead" ? "Quem começa? O adversário não vê sua escolha."
        : view.phase === "replace" ? "Escolha quem entra agora."
          : "Escolha sua jogada."
      : view.picked ? `Você escolheu ${monOf(view.picked) === null ? moveOf(view.picked).label : view.me.team[monOf(view.picked)!].name}. Esperando ${view.foe.name}...`
        : `${view.foe.name} está escolhendo quem entra...`;

  return (
    <section className="duel-room">
      <div className="field-2d">
        <Hud side={0} name={view.me.name} mon={mons[0]} hp={scene.hp[0][scene.active[0]] ?? 0} energy={view.me.energy} alive={scene.hp[0].map((h) => h > 0)} />
        <div className="clock">
          <b className={!playing && !over && secs <= 3 ? "hurry" : ""}>{playing || over ? "–" : secs}</b>
          <small>{view.phase === "lead" ? "Início" : `Turno ${view.turn}`}</small>
        </div>
        <Hud side={1} name={view.foe.name} mon={mons[1]} hp={scene.hp[1][scene.active[1]] ?? 0} energy={view.foe.energy} alive={scene.hp[1].map((h) => h > 0)} />

        {([0, 1] as const).map((s) => {
          const m = mons[s];
          const hit = now?.k === "hit" ? now : null;
          const cls = hit ? (hit.side === s ? " attack" : " hurt") : now?.k === "enter" && now.side === s ? " enter" : "";
          const down = m && (scene.hp[s][scene.active[s]] ?? 0) === 0;
          return (
            <div key={s} className={`spot spot-${s}`}>
              {scene.picks && playing && <span className="spot-pick">{moveOf(scene.picks[s]).icon} {moveOf(scene.picks[s]).label}</span>}
              {m && (
                <div key={`${view.version}-${step}`} className={`duel-mon${cls}${down ? " fainted" : ""}`}>
                  <img src={spriteUrl(m.speciesId, m.shiny)} alt={m.name} width={96} height={96} />
                  {hit && hit.side !== s && (
                    <em className={hit.eff > 1 ? "strong" : ""} style={{ "--fx": TYPES[hit.type]?.color } as React.CSSProperties}>-{hit.dmg}</em>
                  )}
                </div>
              )}
            </div>
          );
        })}

        {over && !playing && (
          <div className="duel-over" role="status">
            <h3>{view.result!.won === null ? "Duelo encerrado" : view.result!.won ? "Você venceu!" : `${view.foe.name} venceu`}</h3>
            {view.result!.reason && REASONS[view.result!.reason] && <p>{REASONS[view.result!.reason]}</p>}
            <p>
              {view.training ? "Treino: não vale ranking nem experiência."
                : view.result!.won === null ? "Ninguém ganhou nem perdeu ranking."
                  : view.result!.unranked === "streamer" ? "Duelo com a streamer: vale experiência, mas não ranking."
                  : view.result!.unranked ? "Amistoso: vocês já fizeram 3 duelos valendo ranking hoje."
                  : `Ranking: ${view.result!.delta >= 0 ? "+" : ""}${view.result!.delta}.`}
            </p>
            <Gains gains={view.result!.gains} />
            <button className="btn btn-primary" onClick={onClose}>Continuar</button>
          </div>
        )}
      </div>

      {!over && (
        <>
          <p className="duel-status" role="status" aria-live="polite">
            {status}
            {!playing && !view.training && view.mustPick && view.foePicked && view.phase !== "replace" && <small> {view.foe.name} já escolheu.</small>}
            {upset && !playing && <small> Os golpes estão ficando mais fortes!</small>}
          </p>
          <div className="moves">
            {MOVES.map((m) => (
              <button key={m.id} className={`move move-${m.id}`} disabled={!canMove(m.id)} aria-pressed={view.picked === m.id} onClick={() => play(m.id)}>
                <b><span aria-hidden="true">{m.icon}</span> {m.label}</b>
                <small>{m.id === "special" && view.me.energy < ENERGY_MAX ? `Barra: ${view.me.energy} de ${ENERGY_MAX}` : m.hint}</small>
              </button>
            ))}
          </div>
          <div className="bench">
            {view.me.team.map((f, k) => {
              const inField = k === scene.active[0];
              const vs = view.matchup[k];
              const note = scene.hp[0][k] === 0 ? "Caiu"
                : inField ? "Em campo"
                  : view.phase === "turn" && view.me.cooldown > 0 ? `Troca em ${view.me.cooldown} ${view.me.cooldown === 1 ? "turno" : "turnos"}`
                    : vs.out > 1 && vs.in <= 1 ? "Vantagem de tipo"
                      : vs.in > 1 && vs.out <= 1 ? "Desvantagem de tipo"
                        : ROLES[f.role].label;
              return (
                <button key={k} className={`bench-mon${inField ? " on" : ""}`} disabled={!canEnter(k)} title={ROLES[f.role].hint} onClick={() => play(monPick(k))}>
                  <img src={spriteUrl(f.speciesId, f.shiny)} alt="" width={56} height={56} />
                  <span>
                    <b>{f.name}</b>
                    <Bar hp={scene.hp[0][k]} max={f.max} />
                    <small>{note}</small>
                  </span>
                </button>
              );
            })}
          </div>
          <div className="duel-quit">
            {quitting ? (
              <>
                <span className="small muted">{view.training ? "Sair do treino?" : "Desistir conta como derrota."}</span>
                <button className="btn btn-ghost btn-sm" disabled={busy} onClick={async () => {
                  const r = await run(() => quitDuel(view.id));
                  if (r.ok && r.data) apply(r.data);
                }}>{view.training ? "Sair" : "Desistir"}</button>
                <button className="btn btn-ghost btn-sm" onClick={() => setQuitting(false)}>Continuar jogando</button>
              </>
            ) : (
              <button className="btn btn-ghost btn-sm" onClick={() => setQuitting(true)}>{view.training ? "Sair do treino" : "Desistir"}</button>
            )}
          </div>
        </>
      )}
      {toast}
    </section>
  );
}
