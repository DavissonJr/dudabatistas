"use client";

import { useMemo, useState } from "react";
import { evolve, listMon, setTeam, unlistMon } from "@/app/actions/player";
import Dialog from "@/components/Dialog";
import { MonCard, Sprite } from "@/components/Mon";
import ShareMon from "@/components/ShareMon";
import { fmt } from "@/components/api";
import { useAct } from "@/components/useAct";
import { MAX_LEVEL, RARITIES, TYPES, xpToNext, type MonDTO } from "@/lib/pokemon/meta";

const SORT = {
  recent: ["Mais recentes", (a: MonDTO, b: MonDTO) => b.id - a.id],
  power: ["Mais fortes", (a: MonDTO, b: MonDTO) => b.power - a.power],
  rarity: ["Mais raros", (a: MonDTO, b: MonDTO) => b.rarity - a.rarity || b.power - a.power],
  dex: ["Número da Pokédex", (a: MonDTO, b: MonDTO) => a.speciesId - b.speciesId],
} as const;

export default function Collection({ mons, pointsName, fee, market }: { mons: MonDTO[]; pointsName: string; fee: number; market: boolean }) {
  const { run, busy, toast } = useAct();
  const [sort, setSort] = useState<keyof typeof SORT>("recent");
  const [type, setType] = useState("");
  const [rarity, setRarity] = useState("");
  const [selling, setSelling] = useState<MonDTO | null>(null);
  const [price, setPrice] = useState("");
  const [wants, setWants] = useState("");

  const team = useMemo(() => mons.filter((m) => m.teamSlot !== null).sort((a, b) => a.teamSlot! - b.teamSlot!), [mons]);
  const list = useMemo(
    () => mons
      .filter((m) => (!type || m.types.includes(type)) && (!rarity || m.rarity === Number(rarity)))
      .sort(SORT[sort][1]),
    [mons, type, rarity, sort],
  );
  const toggle = (m: MonDTO) => {
    const ids = team.map((t) => t.id);
    run(() => setTeam(m.teamSlot !== null ? ids.filter((i) => i !== m.id) : [...ids, m.id]));
  };
  const net = Number(price) - Math.floor((Number(price) * fee) / 100);

  return (
    <>
      <section className="team" aria-label="Meu time">
        {[0, 1, 2].map((i) => {
          const m = team[i];
          return m ? (
            <div key={i} className="team-slot">
              <Sprite id={m.speciesId} shiny={m.shiny} name={m.name} size={72} />
              <div><b>{m.name}</b><small>nv. {m.level}</small></div>
              {i > 0 && (
                <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => run(() => setTeam([m.id, ...team.filter((t) => t !== m).map((t) => t.id)]))}>
                  Pôr na frente
                </button>
              )}
            </div>
          ) : (
            <div key={i} className="team-slot empty-slot">Vaga livre</div>
          );
        })}
      </section>
      <p className="hint">O primeiro do time entra primeiro na arena, e o nível dele aumenta sua chance de captura.</p>

      <div className="toolbar">
        <select className="input input-sm" aria-label="Ordenar" value={sort} onChange={(e) => setSort(e.target.value as keyof typeof SORT)}>
          {Object.entries(SORT).map(([k, [label]]) => <option key={k} value={k}>{label}</option>)}
        </select>
        <select className="input input-sm" aria-label="Tipo" value={type} onChange={(e) => setType(e.target.value)}>
          <option value="">Todos os tipos</option>
          {Object.entries(TYPES).map(([k, t]) => <option key={k} value={k}>{t.label}</option>)}
        </select>
        <select className="input input-sm" aria-label="Raridade" value={rarity} onChange={(e) => setRarity(e.target.value)}>
          <option value="">Todas as raridades</option>
          {RARITIES.map((r, i) => <option key={r.label} value={i}>{r.label}</option>)}
        </select>
      </div>

      {list.length === 0 ? (
        <section className="card empty"><p>Nenhum pokémon com esses filtros.</p></section>
      ) : (
        <div className="mon-grid">
          {list.map((m) => (
            <MonCard key={m.id} mon={m} badge={m.teamSlot !== null ? "No time" : m.listingId ? "À venda" : null}>
              <ShareMon id={m.id} name={m.name} icon />
              <div className="xp" title={m.level >= MAX_LEVEL ? "Nível máximo" : `${m.xp} de ${xpToNext(m.level)} de experiência`}>
                <span style={{ width: `${m.level >= MAX_LEVEL ? 100 : (m.xp / xpToNext(m.level)) * 100}%` }} />
              </div>
              <div className="mon-actions">
                {m.evolutions.map((e) =>
                  m.level >= e.level ? (
                    <button key={e.id} className="btn btn-primary btn-sm" disabled={busy || !!m.listingId} onClick={() => run(() => evolve(m.id, e.id))}>
                      Evoluir para {e.name}
                    </button>
                  ) : (
                    <small key={e.id} className="muted">Vira {e.name} no nível {e.level}</small>
                  ),
                )}
                {m.listingId ? (
                  <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => run(() => unlistMon(m.listingId!))}>Tirar do mercado</button>
                ) : (
                  <div className="btn-row">
                    <button className="btn btn-secondary btn-sm" disabled={busy || (m.teamSlot === null && team.length >= 3)} onClick={() => toggle(m)}>
                      {m.teamSlot !== null ? "Tirar do time" : "Pôr no time"}
                    </button>
                    {market && (
                      <button className="btn btn-ghost btn-sm" onClick={() => { setPrice(""); setWants(""); setSelling(m); }}>Negociar</button>
                    )}
                  </div>
                )}
              </div>
            </MonCard>
          ))}
        </div>
      )}

      {selling && (
        <Dialog title={`Anunciar ${selling.name}`} onClose={() => setSelling(null)}>
          <form
            className="form"
            onSubmit={async (e) => {
              e.preventDefault();
              if ((await run(() => listMon(selling.id, price ? Number(price) : null, wants))).ok) setSelling(null);
            }}
          >
            <p className="muted">Venda por pontos, aceite trocas ou os dois. Enquanto estiver anunciado, ele sai do seu time.</p>
            <label className="field">
              <span>Preço em {pointsName} (vazio: só troca)</span>
              <input className="input" type="number" min={1} value={price} onChange={(e) => setPrice(e.target.value)} />
              {Number(price) > 0 && fee > 0 && <small className="muted">Você recebe {fmt(net)}, com a taxa de {fee}%.</small>}
            </label>
            <label className="field">
              <span>O que aceita em troca (opcional)</span>
              <input className="input" value={wants} onChange={(e) => setWants(e.target.value)} maxLength={80} placeholder="Gengar ou qualquer shiny" />
            </label>
            <div className="modal-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setSelling(null)}>Cancelar</button>
              <button className="btn btn-primary" disabled={busy || (!price && !wants.trim())}>Anunciar</button>
            </div>
          </form>
        </Dialog>
      )}
      {toast}
    </>
  );
}
