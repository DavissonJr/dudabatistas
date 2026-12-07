"use client";

import type { EntryMode, SettingsValues } from "@/lib/types";

const MODES: { value: EntryMode; icon: string; title: string; hint: string }[] = [
  {
    value: "keyword",
    icon: "💬",
    title: "Comando no chat",
    hint: "Não-subs digitam o comando para entrar. Subs entram sozinhos, mesmo fora da live.",
  },
  {
    value: "viewers",
    icon: "👀",
    title: "Todos que estão assistindo",
    hint: "Quem está na live já concorre, sem digitar nada. Quem sair da live sai do sorteio (subs podem continuar).",
  },
];

function Toggle({
  checked,
  onChange,
  label,
  hint,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  hint?: string;
}) {
  return (
    <label className="toggle">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="toggle-track">
        <span className="toggle-thumb" />
      </span>
      <span className="toggle-text">
        <span>{label}</span>
        {hint && <small>{hint}</small>}
      </span>
    </label>
  );
}

function WeightInput({
  label,
  value,
  onChange,
  className,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  className: string;
}) {
  return (
    <label className={`weight ${className}`}>
      <span className="weight-label">{label}</span>
      <input
        type="number"
        min={0}
        max={1000}
        step={0.5}
        value={Number.isFinite(value) ? value : 0}
        onChange={(e) => onChange(e.target.value === "" ? 0 : Number(e.target.value))}
      />
      <span className="weight-unit">bilhete{value === 1 ? "" : "s"}</span>
    </label>
  );
}

function ratio(a: number, b: number): string {
  if (b <= 0) return a > 0 ? "∞" : "—";
  const r = a / b;
  return Number.isInteger(r) ? `${r}x` : `${r.toFixed(1).replace(".", ",")}x`;
}

export default function SettingsForm({
  value,
  onChange,
}: {
  value: SettingsValues;
  onChange: (v: SettingsValues) => void;
}) {
  const set = <K extends keyof SettingsValues>(k: K, v: SettingsValues[K]) => onChange({ ...value, [k]: v });
  const minutes = Math.round((value.response_seconds / 60) * 100) / 100;
  const viewers = value.entry_mode === "viewers";

  return (
    <div className="settings">
      <div className="mode-picker" role="radiogroup" aria-label="Quem participa">
        {MODES.map((m) => (
          <label key={m.value} className={`mode-option ${value.entry_mode === m.value ? "active" : ""}`}>
            <input
              type="radio"
              name="entry_mode"
              value={m.value}
              checked={value.entry_mode === m.value}
              onChange={() => set("entry_mode", m.value)}
            />
            <span className="mode-icon">{m.icon}</span>
            <span className="mode-text">
              <b>{m.title}</b>
              <small>{m.hint}</small>
            </span>
          </label>
        ))}
      </div>

      <div className="field-row">
        <label className="field grow">
          <span>Nome do sorteio</span>
          <input
            className="input"
            value={value.title}
            maxLength={80}
            onChange={(e) => set("title", e.target.value)}
            placeholder="Ex: Sorteio de Shiny 🌟"
          />
        </label>
        {!viewers && (
          <label className="field">
            <span>Comando no chat</span>
            <input
              className="input input-key"
              value={value.keyword}
              maxLength={30}
              onChange={(e) => set("keyword", e.target.value.replace(/\s/g, ""))}
              placeholder="!vip"
            />
          </label>
        )}
      </div>

      <div className="settings-block">
        <h4>🎟️ Bilhetes por pessoa</h4>
        <p className="muted small">
          Cada participante recebe essa quantidade de bilhetes. Quanto mais bilhetes, mais chance.
        </p>
        <div className="weights">
          <WeightInput
            label="Não-sub"
            className="w-nonsub"
            value={value.weight_non_sub}
            onChange={(v) => set("weight_non_sub", v)}
          />
          <WeightInput label="Sub Tier 1" className="w-t1" value={value.weight_t1} onChange={(v) => set("weight_t1", v)} />
          <WeightInput label="Sub Tier 2" className="w-t2" value={value.weight_t2} onChange={(v) => set("weight_t2", v)} />
          <WeightInput label="Sub Tier 3" className="w-t3" value={value.weight_t3} onChange={(v) => set("weight_t3", v)} />
        </div>
        <p className="ratio-hint">
          Um sub T1 tem <b>{ratio(value.weight_t1, value.weight_non_sub)}</b> a chance de um não-sub · T2{" "}
          <b>{ratio(value.weight_t2, value.weight_non_sub)}</b> · T3 <b>{ratio(value.weight_t3, value.weight_non_sub)}</b>
        </p>
      </div>

      <div className="settings-block">
        <h4>💜 Regras</h4>
        <Toggle
          checked={value.subs_auto_entry}
          onChange={(v) => set("subs_auto_entry", v)}
          label="Subs participam automaticamente"
          hint={
            viewers
              ? "Subs concorrem mesmo sem estar assistindo a live. Desligado: sub também precisa estar na live"
              : `Concorrem mesmo sem estar na live e sem digitar ${value.keyword || "o comando"}`
          }
        />
        <Toggle
          checked={value.include_gifted}
          onChange={(v) => set("include_gifted", v)}
          label="Sub de presente conta como sub"
          hint={
            viewers
              ? "Desligado: quem ganhou sub de presente concorre com os bilhetes de não-sub"
              : "Desligado: quem ganhou sub de presente participa como não-sub (precisa digitar o comando)"
          }
        />
        <Toggle
          checked={value.announce_in_chat}
          onChange={(v) => set("announce_in_chat", v)}
          label="Anunciar ganhador no chat"
          hint="Manda a mensagem no chat usando a sua conta"
        />
      </div>

      <div className="field-row">
        <label className="field">
          <span>⏰ Tempo para o não-sub responder</span>
          <div className="input-suffix">
            <input
              className="input"
              type="number"
              min={0.25}
              max={60}
              step={0.5}
              value={minutes}
              onChange={(e) => set("response_seconds", Math.round(Number(e.target.value || 0) * 60))}
            />
            <span>min</span>
          </div>
        </label>
        <label className="field grow">
          <span>🤖 Ignorar estes usuários (bots)</span>
          <textarea
            className="input"
            rows={2}
            value={value.ignored_users}
            onChange={(e) => set("ignored_users", e.target.value)}
            placeholder="nightbot, streamelements…"
          />
        </label>
      </div>
    </div>
  );
}
