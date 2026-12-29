import Link from "next/link";
import { MAX_LEVEL, spriteUrl, xpToNext, type Gain } from "@/lib/pokemon/meta";

/* eslint-disable @next/next/no-img-element */

/** O que cada pokémon ganhou na batalha. */
export default function Gains({ gains }: { gains: Gain[] }) {
  if (!gains.length) return null;
  return (
    <>
      <ul className="gains">
        {gains.map((g) => {
          const need = xpToNext(g.level);
          return (
            <li key={g.id} className={g.level > g.before ? "up" : ""}>
              <img src={spriteUrl(g.speciesId, g.shiny)} alt="" width={48} height={48} />
              <div>
                <b>{g.name}</b>
                <span>{g.level > g.before ? `Nível ${g.before} → ${g.level}!` : `Nível ${g.level}`}</span>
                <div className="xp"><span style={{ width: g.level >= MAX_LEVEL ? "100%" : `${(g.xp / need) * 100}%` }} /></div>
                <small>{g.level >= MAX_LEVEL ? "Nível máximo" : g.amount === 0 ? "Agora só ganha XP no duelo por turnos" : `+${g.amount} XP · faltam ${need - g.xp}`}</small>
              </div>
            </li>
          );
        })}
      </ul>
      {gains.some((g) => g.evolves) && <p><Link href="/pokemon">Pronto para evoluir: {gains.filter((g) => g.evolves).map((g) => g.name).join(", ")}</Link></p>}
    </>
  );
}
