"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { acceptChallenge, challenge, closeChallenge, startQuickBattle, trainWithBot } from "@/app/actions/player";
import { Sprite } from "@/components/Mon";
import { api, fmtWhen } from "@/components/api";
import { useAct } from "@/components/useAct";
import type { Lobby, Rival } from "@/lib/arena";
import { AUTO_MAX_LEVEL, type MonDTO } from "@/lib/pokemon/meta";
import AutoBattle from "./AutoBattle";
import DuelRoom from "./DuelRoom";

/* eslint-disable @next/next/no-img-element */

export interface PastBattle {
  id: number;
  won: boolean;
  delta: number;
  kind: "turn" | "auto" | "quick";
  /** ainda tem os golpes guardados */
  watch: boolean;
  created_at: Date;
  foe: string;
}

function Trainer({ f, children }: { f: Rival; children: React.ReactNode }) {
  return (
    <article className="card foe">
      <div className="who">
        {f.image ? <img src={f.image} alt="" width={38} height={38} /> : <span className="avatar-fallback">{f.name[0]}</span>}
        <div><b>{f.name}</b><small>Ranking {f.rating}</small></div>
      </div>
      {children}
    </article>
  );
}

function Rules() {
  return (
    <details className="card duel-rules">
      <summary>Como funciona o duelo por turnos</summary>
      <p>Os dois escolhem uma jogada em segredo, em 10 segundos, e elas são reveladas juntas. Ganha quem derrubar os 3 pokémon do outro.</p>
      <ul>
        <li>⚔️ <b>Atacar</b> interrompe quem está carregando.</li>
        <li>💥 <b>Carregar</b> quebra a defesa e causa muito dano.</li>
        <li>🛡️ <b>Defender</b> segura o ataque e revida.</li>
        <li>🔄 <b>Trocar</b> põe outro pokémon em campo, mas ele recebe o golpe do turno. Depois, espere 2 turnos para trocar de novo.</li>
        <li>✨ <b>Especial</b> sai antes de tudo. A barra enche quando você acerta a jogada do outro ou perde um pokémon.</li>
      </ul>
      <p>O nível quase não conta (no máximo 10% de dano a mais): o que decide é adivinhar o que o outro vai fazer. Quem não escolher a tempo defende sozinho, e 3 vezes seguidas é derrota.</p>
      <p>É o que mais dá experiência, e o único jeito de passar do nível {AUTO_MAX_LEVEL}. Não há limite de duelos. Contra a mesma pessoa, os 3 primeiros do dia valem ranking e experiência. Depois disso, são amistosos.</p>
    </details>
  );
}

const REFRESH = 3000;

export default function Arena({ me, team, past, initial, watch }: {
  me: { name: string; rating: number; wins: number; losses: number };
  team: MonDTO[];
  past: PastBattle[];
  initial: Lobby;
  /** batalha aceita em outra página, para já abrir */
  watch: number | null;
}) {
  const { run, busy, toast } = useAct();
  const router = useRouter();
  const [lobby, setLobby] = useState(initial);
  const [duel, setDuel] = useState<number | null>(initial.duel);
  const [battle, setBattle] = useState<number | null>(watch ?? initial.battle);
  const [missed, setMissed] = useState("");
  const closed = useRef<number | null>(null);
  const sent = useRef(initial.sent);

  const ask = useCallback(async () => {
    const l = await api<Lobby>("/api/arena?completo=1").catch(() => null);
    if (!l) return;
    if (l.duel && l.duel !== closed.current) setDuel(l.duel);
    else if (l.battle && l.battle !== closed.current) setBattle(l.battle);
    else if (sent.current && !l.sent) setMissed("Seu desafio foi recusado ou ninguém respondeu.");
    if (l.sent) setMissed("");
    sent.current = l.sent;
    setLobby(l);
  }, []);

  const waiting = !!lobby.sent;
  useEffect(() => {
    if (duel || battle) return;
    // com a aba escondida, só continua perguntando se a pessoa está esperando alguém
    const t = setInterval(() => { if (!document.hidden || waiting) ask(); }, REFRESH);
    return () => clearInterval(t);
  }, [ask, duel, battle, waiting]);

  const act = async (fn: Parameters<typeof run>[0]) => {
    setMissed("");
    await run(fn);
    await ask();
  };
  const accept = async (id: number) => {
    const r = await run(() => acceptChallenge(id));
    if (r.ok && r.data?.duel) setDuel(r.data.duel);
    else if (r.ok && r.data?.battle) setBattle(r.data.battle);
    else await ask();
  };
  const train = async () => {
    const r = await run(trainWithBot);
    if (r.ok && r.data) setDuel(r.data);
  };
  const quick = async () => {
    const r = await run(startQuickBattle);
    if (r.ok && r.data) setBattle(r.data);
  };
  const back = (id: number) => {
    closed.current = id;
    sent.current = null;
    setMissed("");
    setDuel(null);
    setBattle(null);
    ask();
    // tira o ?batalha= do endereço e atualiza ranking e histórico
    if (location.search) router.replace("/arena");
    router.refresh();
  };

  if (duel) {
    return (
      <DuelRoom
        key={duel}
        id={duel}
        onClose={() => back(duel)}
      />
    );
  }
  if (battle) {
    return (
      <>
        <AutoBattle
          key={battle}
          id={battle}
          me={me.name}
          again={<button className="btn btn-primary" disabled={busy} onClick={quick}>Batalhar de novo</button>}
          onClose={() => back(battle)}
        />
        {toast}
      </>
    );
  }

  const full = team.length === 3;
  const blocked = busy || !full;
  return (
    <>
      <div className="stats">
        <div className="stat stat-sub"><span className="stat-num">{me.rating}</span><span className="stat-label">seu ranking</span></div>
        <div className="stat stat-chat"><span className="stat-num">{me.wins} / {me.losses}</span><span className="stat-label">vitórias / derrotas</span></div>
      </div>

      {!full && (
        <div className="info-banner">
          {team.length === 0 ? "Seu time está vazio." : "Os desafios são 3 contra 3, e seu time está incompleto."}{" "}
          <Link className="link-btn" href="/pokemon">Escolher meus pokémon</Link>
        </div>
      )}

      {lobby.incoming.length > 0 && (
        <section className="block" role="alert">
          <h2>Desafiaram você</h2>
          <div className="foes">
            {lobby.incoming.map((c) => (
              <Trainer key={c.challenge} f={c}>
                <p className="foe-note"><b>{c.mode === "auto" ? "Batalha sem turnos" : "Duelo por turnos, vale ranking"}</b></p>
                <div className="btn-row foe-act">
                  <button className="btn btn-primary grow" disabled={blocked} onClick={() => accept(c.challenge)}>Aceitar</button>
                  <button className="btn btn-ghost" disabled={busy} onClick={() => act(() => closeChallenge(c.challenge))}>Recusar</button>
                </div>
                <p className="small muted foe-note">Vale por mais {Math.max(1, c.left)} s. Recusar não muda seu ranking.</p>
              </Trainer>
            ))}
          </div>
        </section>
      )}

      <div className="arena-start">
        <section className="card">
          <h2 className="card-title">Batalha rápida</h2>
          <p className="muted">
            Luta automática contra um treinador de ranking parecido, mesmo que ele esteja offline. Não vale ranking, mas
            dá experiência para pokémon até o nível {AUTO_MAX_LEVEL}. Jogue quantas vezes quiser.
          </p>
          <button className="btn btn-primary" disabled={busy || team.length === 0} onClick={quick}>Batalhar agora</button>
        </section>
        <section className="card">
          <h2 className="card-title">Treino contra o robô</h2>
          <p className="muted">Para aprender as jogadas. Não dá experiência nem muda o ranking.</p>
          <button className="btn btn-secondary" disabled={busy || team.length === 0} onClick={() => train()}>Treinar</button>
        </section>
        <section className="card">
          <h2 className="card-title">Seu time</h2>
          <div className="foe-team">
            {team.map((m) => <span key={m.id}><Sprite id={m.speciesId} shiny={m.shiny} name={m.name} size={64} /><small>{m.name}</small></span>)}
          </div>
          <Link className="link-btn" href="/pokemon">Mudar o time</Link>
        </section>
      </div>

      <Rules />

      <section className="block">
        <h2>Desafiar quem está online</h2>
        <p className="muted">O duelo por turnos vale ranking e dá 3 vezes mais experiência. Sem turnos, a luta é automática, não vale ranking e só dá experiência até o nível {AUTO_MAX_LEVEL}.</p>
        {missed && <p className="muted" role="status">{missed}</p>}
        {lobby.online.length === 0 ? (
          <div className="card empty"><p>Nenhum outro treinador com time completo está no site agora. Chame a galera do chat ou treine contra o robô!</p></div>
        ) : (
          <div className="foes">
            {lobby.online.map((f) => (
              <Trainer key={f.id} f={f}>
                {lobby.sent?.to === f.id ? (
                  <div className="btn-row foe-wait foe-act">
                    <span className="grow">Esperando resposta ({Math.max(0, lobby.sent.left)} s)</span>
                    <button className="btn btn-ghost" disabled={busy} onClick={() => {
                      sent.current = null;
                      act(() => closeChallenge(lobby.sent!.challenge));
                    }}>Cancelar</button>
                  </div>
                ) : (
                  <div className="btn-row foe-act">
                    <button className="btn btn-primary grow" disabled={blocked || f.busy || !!lobby.sent} onClick={() => act(() => challenge(f.id, "turn"))}>
                      {f.busy ? "Em duelo" : "Por turnos"}
                    </button>
                    <button className="btn btn-ghost" disabled={blocked || f.busy || !!lobby.sent} onClick={() => act(() => challenge(f.id, "auto"))}>Sem turnos</button>
                  </div>
                )}
              </Trainer>
            ))}
          </div>
        )}
      </section>

      {past.length > 0 && (
        <section className="card">
          <h2 className="card-title">Últimas batalhas</h2>
          <ul className="rows">
            {past.map((b) => (
              <li key={b.id}>
                <span className={`pill ${b.won ? "pill-open" : "pill-finished"}`}>{b.won ? "Vitória" : "Derrota"}</span>
                <div className="grow">Contra {b.foe}<div className="small muted">{fmtWhen(b.created_at)}</div></div>
                <span className="muted">{b.kind === "turn" ? `Ranking ${b.delta >= 0 ? "+" : ""}${b.delta}` : b.kind === "quick" ? "Batalha rápida" : "Sem turnos"}</span>
                {b.watch && <button className="btn btn-ghost btn-sm" onClick={() => setBattle(b.id)}>Assistir</button>}
              </li>
            ))}
          </ul>
        </section>
      )}
      {toast}
    </>
  );
}
