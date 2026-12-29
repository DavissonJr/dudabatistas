"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { acceptChallenge, challenge, closeChallenge, searchBattle, trainWithBot } from "@/app/actions/player";
import { Sprite } from "@/components/Mon";
import { api, fmtWhen } from "@/components/api";
import { useAct } from "@/components/useAct";
import type { Lobby, Rival } from "@/lib/arena";
import type { MonDTO } from "@/lib/pokemon/meta";
import DuelRoom from "./DuelRoom";

/* eslint-disable @next/next/no-img-element */

export interface PastBattle {
  id: number;
  won: boolean;
  delta: number;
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
      <summary>Como funciona o duelo</summary>
      <p>Os dois escolhem uma jogada em segredo, em 10 segundos, e elas são reveladas juntas. Ganha quem derrubar os 3 pokémon do outro.</p>
      <ul>
        <li>⚔️ <b>Atacar</b> interrompe quem está carregando.</li>
        <li>💥 <b>Carregar</b> quebra a defesa e causa muito dano.</li>
        <li>🛡️ <b>Defender</b> segura o ataque e revida.</li>
        <li>🔄 <b>Trocar</b> põe outro pokémon em campo, mas ele recebe o golpe do turno. Depois, espere 2 turnos para trocar de novo.</li>
        <li>✨ <b>Especial</b> sai antes de tudo. A barra enche quando você acerta a jogada do outro ou perde um pokémon.</li>
      </ul>
      <p>O nível quase não conta (no máximo 10% de dano a mais): o que decide é adivinhar o que o outro vai fazer. Quem não escolher a tempo defende sozinho, e 3 vezes seguidas é derrota.</p>
      <p>Não há limite de duelos. Contra a mesma pessoa, os 3 primeiros do dia valem ranking e experiência. Depois disso, são amistosos.</p>
    </details>
  );
}

const REFRESH = 3000;

export default function Arena({ me, team, past, initial }: {
  me: { rating: number; wins: number; losses: number };
  team: MonDTO[];
  past: PastBattle[];
  initial: Lobby;
}) {
  const { run, busy, toast } = useAct();
  const router = useRouter();
  const [lobby, setLobby] = useState(initial);
  const [duel, setDuel] = useState<number | null>(initial.duel);
  const [missed, setMissed] = useState("");
  const closed = useRef<number | null>(null);
  const sent = useRef(initial.sent);

  const ask = useCallback(async () => {
    const l = await api<Lobby>("/api/arena?completo=1").catch(() => null);
    if (!l) return;
    if (l.duel && l.duel !== closed.current) setDuel(l.duel);
    else if (sent.current && !l.sent) setMissed("Seu desafio foi recusado ou ninguém respondeu.");
    if (l.sent) setMissed("");
    sent.current = l.sent;
    setLobby(l);
  }, []);

  const waiting = lobby.queued || !!lobby.sent;
  useEffect(() => {
    if (duel) return;
    // com a aba escondida, só continua perguntando se a pessoa está esperando alguém
    const t = setInterval(() => { if (!document.hidden || waiting) ask(); }, REFRESH);
    return () => clearInterval(t);
  }, [ask, duel, waiting]);

  const act = async (fn: Parameters<typeof run>[0]) => {
    setMissed("");
    await run(fn);
    await ask();
  };
  const enter = async (fn: () => ReturnType<typeof trainWithBot>) => {
    const r = await run(fn);
    if (r.ok && r.data) setDuel(r.data);
    else await ask();
  };

  if (duel) {
    return (
      <DuelRoom
        key={duel}
        id={duel}
        onClose={() => {
          closed.current = duel;
          sent.current = null;
          setMissed("");
          setDuel(null);
          ask();
          router.refresh();
        }}
      />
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
          {team.length === 0 ? "Seu time está vazio." : "O duelo contra outras pessoas é 3 contra 3, e seu time está incompleto."}{" "}
          <Link className="link-btn" href="/pokemon">Escolher meus pokémon</Link>
        </div>
      )}

      {lobby.incoming.length > 0 && (
        <section className="block" role="alert">
          <h2>Desafiaram você</h2>
          <div className="foes">
            {lobby.incoming.map((c) => (
              <Trainer key={c.challenge} f={c}>
                <div className="btn-row foe-act">
                  <button className="btn btn-primary grow" disabled={blocked} onClick={() => enter(() => acceptChallenge(c.challenge))}>Aceitar</button>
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
          <h2 className="card-title">Duelo ao vivo</h2>
          <p className="muted">
            {lobby.queued ? "Procurando alguém na fila. Pode deixar esta página aberta." : "Entre na fila e enfrente o próximo treinador que aparecer."}
          </p>
          {lobby.queued ? (
            <button className="btn btn-ghost" disabled={busy} onClick={() => act(() => searchBattle(false))}>Sair da fila</button>
          ) : (
            <button className="btn btn-primary" disabled={blocked} onClick={() => act(() => searchBattle(true))}>Procurar batalha</button>
          )}
        </section>
        <section className="card">
          <h2 className="card-title">Treino contra o robô</h2>
          <p className="muted">Para aprender as jogadas. Não dá experiência nem muda o ranking.</p>
          <button className="btn btn-secondary" disabled={busy || team.length === 0} onClick={() => enter(trainWithBot)}>Treinar</button>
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
        <h2>Treinadores online</h2>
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
                  <button className="btn btn-primary btn-block foe-act" disabled={blocked || f.busy || !!lobby.sent} onClick={() => act(() => challenge(f.id))}>
                    {f.busy ? "Em duelo" : "Desafiar"}
                  </button>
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
                <span className="muted">Ranking {b.delta >= 0 ? "+" : ""}{b.delta}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {toast}
    </>
  );
}
