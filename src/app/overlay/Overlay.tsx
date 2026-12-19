"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { useEngine } from "@/components/LiveEngine";
import { api } from "@/components/api";
import type { OverlayMon, OverlayState } from "@/lib/overlay";
import { LEGENDARY, RARITIES, artUrl } from "@/lib/pokemon/meta";

/* eslint-disable @next/next/no-img-element */

const POLL = 4000;
const INTRO = 6000; // igual à duração de ov-band em overlay.css
const RESULT = 12_000; // igual à duração de ov-leave

/** Espera a arte carregar para ela não surgir no meio da animação. */
const preload = (src: string) =>
  new Promise<void>((done) => {
    const img = new Image();
    img.onload = img.onerror = () => done();
    img.src = src;
    setTimeout(done, 3000);
  });

const paint = (rarity: number) =>
  ({ "--c": RARITIES[rarity].color, "--glow": `${RARITIES[rarity].color}88` }) as CSSProperties;
/** Nomes compridos diminuem para caber numa linha. */
const fit = (name: string, max: number, width: number) => Math.min(max, Math.floor(width / (name.length * 0.58)));

export default function Overlay({ channel, overlayKey }: { channel: string; overlayKey: string }) {
  useEngine(channel, overlayKey);
  const [state, setState] = useState<(OverlayState & { endsAt: number }) | null>(null);
  const [intro, setIntro] = useState<number | null>(null);
  const [done, setDone] = useState<number | null>(null);
  const [now, setNow] = useState(0);
  const [scale, setScale] = useState(1);

  // a cena é montada em 1920×1080 e se ajusta ao tamanho que a fonte tiver no OBS
  useEffect(() => {
    const resize = () => setScale(Math.min(innerWidth / 1920, innerHeight / 1080));
    resize();
    addEventListener("resize", resize);
    return () => removeEventListener("resize", resize);
  }, []);

  useEffect(() => {
    let stopped = false;
    let seen: number | null = null;
    let ended: number | null = null;
    let timer: ReturnType<typeof setTimeout>;
    const later = new Set<ReturnType<typeof setTimeout>>();
    const after = (ms: number, fn: () => void) => later.add(setTimeout(fn, ms));

    async function load() {
      let wait = POLL;
      try {
        const s = await api<OverlayState>("/api/overlay", undefined, { "x-overlay-key": overlayKey });
        const at = performance.now();
        const m = s.mon;
        if (m && m.id !== seen) await preload(artUrl(m.speciesId, m.shiny));
        if (stopped) return;
        if (m) {
          // aberta no meio de uma captura, a overlay vai direto para o cartão
          if (m.id !== seen && m.rarity === LEGENDARY && m.left > 0 && m.age < 15) {
            setIntro(m.id);
            after(INTRO, () => setIntro(null));
          }
          seen = m.id;
          if (m.left <= 0 && m.id !== ended) {
            ended = m.id;
            after(RESULT, () => setDone(m.id));
          }
          // busca o resultado assim que o tempo acaba
          if (m.left > 0) wait = Math.min(POLL, m.left * 1000 + 300);
        }
        setNow(performance.now());
        setState({ ...s, endsAt: at + (m?.left ?? 0) * 1000 });
      } catch {
        // sem conexão: mantém o que está na tela e tenta de novo
      }
      if (!stopped) timer = setTimeout(load, wait);
    }
    load();
    return () => {
      stopped = true;
      clearTimeout(timer);
      later.forEach(clearTimeout);
    };
  }, [overlayKey]);

  const mon = state?.mon ?? null;
  const open = !!mon && mon.left > 0;
  useEffect(() => {
    if (!open) return;
    const t = setInterval(() => setNow(performance.now()), 250);
    return () => clearInterval(t);
  }, [open]);

  const left = state && open ? (state.endsAt - now) / 1000 : 0;
  // sem conexão na hora do resultado: não deixa um cartão vencido preso na tela
  const visible = state && mon && mon.id !== done && left > -10;
  return (
    <div className="ov" style={{ transform: `scale(${scale})` }}>
      {visible &&
        (mon.id === intro ? (
          <Intro key={mon.id} mon={mon} command={state.command} />
        ) : (
          <div className="ov-place" style={{ right: state.right, top: state.top, transform: `scale(${state.size / 100})` }}>
            <Card key={mon.id} mon={mon} command={state.command} left={left} />
          </div>
        ))}
    </div>
  );
}

function Intro({ mon, command }: { mon: OverlayMon; command: string }) {
  return (
    <div className="ov-intro" style={paint(mon.rarity)}>
      <div className="ov-dim" />
      <div className="ov-band">
        <div className="ov-rays" />
      </div>
      <img className="ov-hero" src={artUrl(mon.speciesId, mon.shiny)} alt="" />
      <div className="ov-copy">
        <span className="ov-tag">{mon.shiny ? "Lendário shiny no chat!" : "Lendário no chat!"}</span>
        <h1 style={{ fontSize: fit(mon.name, 138, 640) }}>{mon.name}</h1>
        <p>
          Digite <kbd>{command}</kbd> para tentar
        </p>
      </div>
    </div>
  );
}

function Card({ mon, command, left }: { mon: OverlayMon; command: string; left: number }) {
  const over = mon.left <= 0;
  const tries = mon.attempts;
  const won = mon.winners.length;
  const label = `${RARITIES[mon.rarity].label}${mon.shiny ? " shiny" : ""} · nível ${mon.level}`;
  return (
    <div className={`ov-card${over ? " is-over" : ""}`} style={paint(mon.rarity)}>
      <img src={artUrl(mon.speciesId, mon.shiny)} alt="" />
      <div className="ov-info">
        <p className="ov-kicker">
          <span>{!over ? label : won ? "Capturado!" : "Fugiu!"}</span>
          {!over && <span>{Math.max(0, Math.ceil(left))}s</span>}
        </p>
        <h2 style={{ fontSize: fit(mon.name, 58, 365) }}>{mon.name}</h2>
        {!over ? (
          <>
            <p className="ov-call">
              Digite <kbd>{command}</kbd> no chat
            </p>
            <div className="ov-bar">
              <i style={{ width: `${Math.max(0, Math.min(100, (left / mon.total) * 100))}%` }} />
            </div>
            <p className="ov-small">
              {tries === 0 ? "Ninguém tentou ainda" : tries === 1 ? "1 pessoa já tentou" : `${tries} pessoas já tentaram`}
            </p>
          </>
        ) : won ? (
          <>
            <p className="ov-small">
              {won} de {tries} {won === 1 ? "conseguiu" : "conseguiram"}
            </p>
            <p className="ov-names">
              {mon.winners.slice(0, won > 3 ? 2 : 3).map((w, i) => (
                <span key={i}>@{w}</span>
              ))}
              {won > 3 && <span>e mais {won - 2}</span>}
            </p>
          </>
        ) : (
          <p className="ov-call">
            {tries === 0 ? "Ninguém tentou capturar" : tries === 1 ? "Escapou de 1 pessoa" : `Escapou de ${tries} pessoas`}
          </p>
        )}
      </div>
    </div>
  );
}
