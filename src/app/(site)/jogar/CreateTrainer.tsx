"use client";

import { useState } from "react";
import { createTrainer } from "@/app/actions/player";
import { Sprite, Types } from "@/components/Mon";
import { useAct } from "@/components/useAct";
import { TYPES } from "@/lib/pokemon/meta";

/* eslint-disable @next/next/no-img-element */

export default function CreateTrainer({ name, image, starters }: {
  name: string;
  image: string | null;
  starters: { id: number; name: string; types: string[] }[];
}) {
  const { run, busy, toast } = useAct();
  const [type, setType] = useState<string | null>(null);
  const [starter, setStarter] = useState<number | null>(null);
  const mon = starters.find((s) => s.id === starter);

  return (
    <>
      <div className="page-title">
        <h1>Crie seu treinador</h1>
        <p className="muted">Escolha sua especialidade e seu primeiro pokémon. Essa escolha é definitiva.</p>
      </div>
      <div className="create">
        <div className="create-steps">
          <fieldset className="card">
            <legend className="sr-only">Especialidade</legend>
            <h2 className="card-title">Especialidade</h2>
            <p className="muted">Você tem 25% mais chance de capturar pokémon desse tipo.</p>
            <div className="type-grid">
              {Object.entries(TYPES).map(([id, t]) => (
                <button key={id} type="button" aria-pressed={type === id} className="type-btn" style={{ "--type": t.color } as React.CSSProperties} onClick={() => setType(id)}>
                  {t.label}
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset className="card">
            <legend className="sr-only">Pokémon inicial</legend>
            <h2 className="card-title">Pokémon inicial</h2>
            <div className="starter-grid">
              {starters.map((s) => (
                <button key={s.id} type="button" aria-pressed={starter === s.id} className="starter" onClick={() => setStarter(s.id)}>
                  <Sprite id={s.id} name="" size={72} />
                  {s.name}
                </button>
              ))}
            </div>
          </fieldset>
        </div>

        <aside className="card trainer-card" style={{ "--type": type ? TYPES[type].color : undefined } as React.CSSProperties}>
          {image ? <img src={image} alt="" width={110} height={110} /> : <span className="avatar-fallback">{name[0]}</span>}
          <h2>{name}</h2>
          <p className="trainer-title">{type ? TYPES[type].title : "Treinador sem título"}</p>
          {mon ? (
            <>
              <Sprite id={mon.id} name={mon.name} big size={150} />
              <p><b>{mon.name}</b> <Types types={mon.types} /></p>
            </>
          ) : (
            <p className="muted">Seu pokémon aparece aqui.</p>
          )}
          <button className="btn btn-primary btn-lg btn-block" disabled={busy || !type || !starter} onClick={() => run(() => createTrainer(type!, starter!))}>
            Começar a jogar
          </button>
        </aside>
      </div>
      {toast}
    </>
  );
}
