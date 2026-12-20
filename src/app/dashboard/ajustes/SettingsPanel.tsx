"use client";

import { useState } from "react";
import { createBridge, removeBridge, renewOverlayKey, saveDonate, saveSettings, testOverlay } from "@/app/actions/admin";
import Toggle from "@/components/Toggle";
import ObsGuide from "./ObsGuide";
import { fmt } from "@/components/api";
import { useAct } from "@/components/useAct";
import type { PlatformSettings } from "@/lib/platform-settings";
import { RARITIES } from "@/lib/pokemon/meta";

type NumKey = { [K in keyof PlatformSettings]: PlatformSettings[K] extends number ? K : never }[keyof PlatformSettings];

export default function SettingsPanel({ initial, overlayKey, donate, canBridge }: {
  initial: PlatformSettings;
  overlayKey: string;
  donate: { name: string; info: string };
  canBridge: boolean;
}) {
  const { run, busy, toast } = useAct();
  const [s, setS] = useState(initial);
  // campos numéricos ficam como texto enquanto se digita; o servidor valida e limita
  const [raw, setRaw] = useState<Record<string, string>>({});
  const [last, setLast] = useState(donate);
  const [bridge, setBridge] = useState({ cost: "1000", points: String(initial.bridge_points) });
  const set = (patch: Partial<PlatformSettings>) => setS((v) => ({ ...v, ...patch }));

  const num = (key: NumKey, label: string, suffix?: string, step = "1") => (
    <label className="field">
      <span>{label}</span>
      <span className="input-suffix">
        <input
          className="input"
          type="number"
          step={step}
          min={0}
          value={raw[key] ?? String(s[key])}
          onChange={(e) => {
            setRaw((r) => ({ ...r, [key]: e.target.value }));
            if (e.target.value !== "") set({ [key]: Number(e.target.value) } as Partial<PlatformSettings>);
          }}
        />
        {suffix && <span>{suffix}</span>}
      </span>
    </label>
  );
  const setAt = (key: "rarity_weights" | "catch_rates" | "catch_rewards", i: number, v: string) =>
    set({ [key]: s[key].map((x, k) => (k === i ? Number(v) : x)) } as Partial<PlatformSettings>);
  const copyOverlay = async () => {
    try {
      await navigator.clipboard.writeText(`${location.origin}/overlay?k=${overlayKey}`);
      return { ok: true as const, message: "Link copiado. Cole no OBS." };
    } catch {
      return { ok: false as const, error: "O navegador não deixou copiar. Tente pelo Chrome ou pelo Edge." };
    }
  };
  const total = s.rarity_weights.reduce((a, b) => a + b, 0);

  return (
    <div className="settings-page">
      <form
        className="settings-col"
        onSubmit={(e) => {
          e.preventDefault();
          run(() => saveSettings(s));
        }}
      >
        <section className="card form">
          <h2 className="card-title">Pontos</h2>
          <label className="field">
            <span>Nome dos pontos</span>
            <input className="input" value={s.points_name} onChange={(e) => set({ points_name: e.target.value })} maxLength={24} />
          </label>
          <div className="field-row">
            {num("points_amount", "Cada pessoa ganha", "pontos")}
            {num("points_minutes", "a cada", "min assistidos")}
          </div>
          <div className="field-row">
            {num("mult_t1", "Sub Tier 1 ganha", "vezes", "0.1")}
            {num("mult_t2", "Sub Tier 2 ganha", "vezes", "0.1")}
            {num("mult_t3", "Sub Tier 3 ganha", "vezes", "0.1")}
          </div>
          {num("min_account_days", "Idade mínima da conta na Twitch", "dias")}
          <label className="field">
            <span>Contas que não ganham pontos nem usam comandos (bots)</span>
            <textarea className="input" rows={2} value={s.ignored_users} onChange={(e) => set({ ignored_users: e.target.value })} />
          </label>
          <Toggle checked={s.announce_redemptions} onChange={(v) => set({ announce_redemptions: v })} label="Avisar no chat quando alguém resgatar" hint="A resposta da pessoa nunca vai para o chat, só para a sua fila." />
        </section>

        <section className="card form">
          <h2 className="card-title">Sequência e clipes</h2>
          <div className="field-row">
            {num("streak_minutes", "O dia conta depois de", "min de live")}
            {num("streak_bonus", "Cada dia seguido dá", "pontos")}
            {num("streak_cap", "O bônus cresce até o dia")}
          </div>
          <p className="muted">
            Com esses números, o 1º dia dá {fmt(s.streak_bonus)} e do {s.streak_cap}º em diante dá {fmt(s.streak_bonus * s.streak_cap)} por dia.
            Pode faltar 1 dia de live; quem falta 2 seguidos recomeça.
          </p>
          {num("clip_prize", "Quem enviou o clipe da semana ganha", "pontos")}
        </section>

        <section className="card form">
          <h2 className="card-title">Pokémon no chat</h2>
          <Toggle checked={s.spawn_auto} onChange={(v) => set({ spawn_auto: v })} label="Soltar pokémon sozinho durante a live" hint="Você sempre pode soltar na mão, em Ao vivo." />
          <div className="field-row">
            {num("spawn_min_minutes", "De", "min")}
            {num("spawn_max_minutes", "até", "min")}
            {num("spawn_seconds", "Fica no chat por", "seg")}
          </div>
          <div className="field-row">
            <label className="field">
              <span>Comando de captura</span>
              <input className="input input-key" value={s.spawn_command} onChange={(e) => set({ spawn_command: e.target.value })} maxLength={25} />
            </label>
            <label className="field">
              <span>Pokémon até a geração</span>
              <select className="input" value={s.max_generation} onChange={(e) => set({ max_generation: Number(e.target.value) })}>
                {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((g) => <option key={g} value={g}>{g}ª</option>)}
              </select>
            </label>
          </div>
          <div className="table-wrap">
            <table className="table compact">
              <thead><tr><th>Raridade</th><th>Peso</th><th>Aparece</th><th>Captura</th><th>Prêmio</th></tr></thead>
              <tbody>
                {RARITIES.map((r, i) => (
                  <tr key={r.label}>
                    <td className="rar" style={{ "--rar": r.color } as React.CSSProperties}><b>{r.label}</b></td>
                    <td><input className="input input-num" type="number" min={0} step="0.1" aria-label={`Peso ${r.label}`} value={s.rarity_weights[i]} onChange={(e) => setAt("rarity_weights", i, e.target.value)} /></td>
                    <td>{total > 0 ? ((s.rarity_weights[i] / total) * 100).toFixed(1).replace(".", ",") : 0}%</td>
                    <td><span className="input-suffix"><input className="input input-num" type="number" min={0} max={100} aria-label={`Chance de captura ${r.label}`} value={s.catch_rates[i]} onChange={(e) => setAt("catch_rates", i, e.target.value)} /><span>%</span></span></td>
                    <td><input className="input input-num" type="number" min={0} aria-label={`Prêmio ${r.label}`} value={s.catch_rewards[i]} onChange={(e) => setAt("catch_rewards", i, e.target.value)} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted">O prêmio é em {s.points_name} para quem captura, e shiny vale o dobro. Conta nova não ganha.</p>
          <div className="field-row">
            {num("shiny_odds", "Chance de shiny: 1 em")}
            {num("great_cost", "Great Ball custa", "pontos")}
            {num("ultra_cost", "Ultra Ball custa", "pontos")}
          </div>
          <div className="field-row">
            {num("epic_every", "Épico garantido após", "min sem vir")}
            {num("legendary_every", "Lendário garantido após", "min sem vir")}
          </div>
          <p className="muted">Conta só o tempo de live e continua de uma live para a outra. Coloque 0 para deixar só na sorte.</p>
        </section>

        <section className="card form">
          <h2 className="card-title">Overlay do OBS</h2>
          <p className="muted">
            Mostra na live quando aparece um pokémon épico ou lendário. Com ela aberta no OBS, os pontos, os pokémon e o
            comando {initial.spawn_command} funcionam mesmo com o painel fechado.
          </p>
          <ObsGuide busy={busy} onCopy={() => run(copyOverlay)} onTest={() => run(() => testOverlay(s))} />
          <h3>Posição na tela</h3>
          <p className="muted">Mude os números e use o botão de teste para ver no OBS. O teste já salva a posição.</p>
          <div className="field-row">
            {num("overlay_right", "Distância da direita", "px")}
            {num("overlay_top", "Distância do topo", "px")}
            {num("overlay_size", "Tamanho", "%")}
          </div>
          <Toggle checked={s.overlay_shiny} onChange={(v) => set({ overlay_shiny: v })} label="Mostrar também os shiny" hint="De qualquer raridade." />
          <h3>O link vazou?</h3>
          <p className="muted">Crie outro. O antigo para de funcionar na hora, e você cola o novo na fonte do OBS.</p>
          <div className="btn-row">
            <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => run(renewOverlayKey)}>Trocar o link</button>
          </div>
        </section>

        <section className="card form">
          <h2 className="card-title">Mercado e arena</h2>
          <Toggle checked={s.market_enabled} onChange={(v) => set({ market_enabled: v })} label="Mercado aberto" />
          {num("market_fee", "Taxa sobre cada venda", "%")}
          <Toggle checked={s.arena_enabled} onChange={(v) => set({ arena_enabled: v })} label="Arena aberta" />
          <div className="field-row">
            {num("arena_daily", "Batalhas por dia", "por pessoa")}
            {num("arena_reward", "Cada vitória dá", "pontos")}
          </div>
        </section>
        <div className="save-bar">
          <button className="btn btn-primary btn-lg" disabled={busy}>Salvar ajustes</button>
        </div>
      </form>

      <div className="settings-col">
        <section className="card form">
          <h2 className="card-title">Pontos do Canal da Twitch</h2>
          {s.bridge_reward_id || initial.bridge_reward_id ? (
            <>
              <p>Ligado. Cada resgate na Twitch vira <b>{fmt(initial.bridge_points)} {initial.points_name}</b> em até 1 minuto, com o painel ou a overlay abertos.</p>
              <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => run(removeBridge).then((r) => r.ok && set({ bridge_reward_id: "" }))}>
                Desligar e apagar a recompensa
              </button>
            </>
          ) : (
            <>
              <p className="muted">
                Cria no seu canal uma recompensa que troca Pontos do Canal por {initial.points_name}. As recompensas que você já tem na Twitch não mudam.
              </p>
              <div className="field-row">
                <label className="field">
                  <span>Custa na Twitch</span>
                  <input className="input" type="number" min={1} value={bridge.cost} onChange={(e) => setBridge({ ...bridge, cost: e.target.value })} />
                </label>
                <label className="field">
                  <span>Vira aqui</span>
                  <input className="input" type="number" min={1} value={bridge.points} onChange={(e) => setBridge({ ...bridge, points: e.target.value })} />
                </label>
              </div>
              {!canBridge && <p className="hint">Falta uma permissão. <a className="link-btn" href="/api/auth/login">Reconectar com a Twitch</a></p>}
              <button type="button" className="btn btn-twitch" disabled={busy || !canBridge} onClick={() => run(() => createBridge(Number(bridge.cost), Number(bridge.points)))}>
                Criar recompensa na Twitch
              </button>
            </>
          )}
        </section>

        <form
          className="card form"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => saveDonate(last.name, last.info));
          }}
        >
          <h2 className="card-title">Último donate na página inicial</h2>
          <p className="muted">Os bits entram sozinhos. Doações por fora da Twitch (LivePix e outras) você escreve aqui.</p>
          <div className="field-row">
            <label className="field grow">
              <span>Nome</span>
              <input className="input" value={last.name} onChange={(e) => setLast({ ...last, name: e.target.value })} maxLength={40} />
            </label>
            <label className="field">
              <span>Valor (opcional)</span>
              <input className="input" value={last.info} onChange={(e) => setLast({ ...last, info: e.target.value })} maxLength={40} placeholder="R$ 10" />
            </label>
          </div>
          <button className="btn btn-secondary" disabled={busy}>Atualizar</button>
        </form>
      </div>
      {toast}
    </div>
  );
}
