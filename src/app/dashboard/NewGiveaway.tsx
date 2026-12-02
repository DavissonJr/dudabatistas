"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import SettingsForm from "@/components/SettingsForm";
import type { SettingsValues } from "@/lib/types";

export default function NewGiveaway({ defaults }: { defaults: SettingsValues }) {
  const router = useRouter();
  const [value, setValue] = useState<SettingsValues>(defaults);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function create() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/giveaways", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(value),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Erro ao criar sorteio");
      const q = data.warning ? `?warning=${encodeURIComponent(data.warning)}` : "";
      router.push(`/giveaway/${data.id}${q}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao criar sorteio");
      setBusy(false);
    }
  }

  return (
    <section className="card card-glow">
      <h2 className="card-title">✨ Novo sorteio</h2>
      <SettingsForm value={value} onChange={setValue} />
      {error && <div className="alert alert-error">{error}</div>}
      <button className="btn btn-primary btn-lg btn-block" onClick={create} disabled={busy}>
        {busy ? "Buscando subs na Twitch…" : "Criar e abrir inscrições 🎉"}
      </button>
    </section>
  );
}
