import { RARITIES, TYPES, artUrl, spriteUrl } from "@/lib/pokemon/meta";

/* eslint-disable @next/next/no-img-element */

export function Sprite({ id, shiny, name, big = false, size }: { id: number; shiny?: boolean; name: string; big?: boolean; size?: number }) {
  const px = size ?? (big ? 200 : 80);
  return (
    <img
      className={big ? "mon-art" : "mon-sprite"}
      src={big ? artUrl(id, shiny) : spriteUrl(id, shiny)}
      alt={name}
      width={px}
      height={px}
      loading={big ? "eager" : "lazy"}
    />
  );
}

export function Types({ types }: { types: string[] }) {
  return (
    <span className="types">
      {types.map((t) => (
        <span key={t} className="type" style={{ background: TYPES[t]?.color }}>{TYPES[t]?.label ?? t}</span>
      ))}
    </span>
  );
}

export function Rarity({ value }: { value: number }) {
  return <span className="rarity rar" style={{ "--rar": RARITIES[value].color } as React.CSSProperties}>{RARITIES[value].label}</span>;
}

interface CardMon {
  speciesId: number;
  name: string;
  types: string[];
  rarity: number;
  level: number;
  shiny: boolean;
  power: number;
}

export function MonCard({ mon, children, badge }: { mon: CardMon; children?: React.ReactNode; badge?: React.ReactNode }) {
  return (
    <article className={`mon${mon.shiny ? " is-shiny" : ""}`} style={{ "--rar": RARITIES[mon.rarity].color } as React.CSSProperties}>
      {badge && <span className="mon-badge">{badge}</span>}
      <Sprite id={mon.speciesId} shiny={mon.shiny} name={mon.name} size={96} />
      <h3>{mon.shiny && <span title="Shiny">✨ </span>}{mon.name}</h3>
      <p className="mon-line">Nível {mon.level} · Poder {mon.power}</p>
      <p className="mon-line"><Types types={mon.types} /> <Rarity value={mon.rarity} /></p>
      {children}
    </article>
  );
}
