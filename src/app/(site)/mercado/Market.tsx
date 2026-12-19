"use client";

import { useState } from "react";
import { answerOffer, buyMon, offerTrade, unlistMon } from "@/app/actions/player";
import Dialog from "@/components/Dialog";
import { MonCard, Sprite } from "@/components/Mon";
import { fmt } from "@/components/api";
import { useAct } from "@/components/useAct";
import { RARITIES, TYPES, type MonDTO } from "@/lib/pokemon/meta";

export interface ListingDTO {
  id: number;
  price: number | null;
  wants: string;
  sellerId: string;
  seller: string;
  mon: MonDTO;
}
export interface OfferDTO {
  id: number;
  /** true: proposta que eu fiz; false: proposta que recebi */
  mine: boolean;
  who: string;
  seller: string;
  mon: MonDTO;
  target: MonDTO;
}

function Side({ label, mon }: { label: string; mon: MonDTO }) {
  return (
    <span className="trade-side">
      <small>{label}</small>
      <Sprite id={mon.speciesId} shiny={mon.shiny} name="" size={64} />
      <b>{mon.shiny && "✨ "}{mon.name}</b>
      <small>nv. {mon.level}, poder {mon.power}</small>
    </span>
  );
}

export default function Market({ me, listings, offers, mons, pointsName }: {
  me: { id: string; points: number } | null;
  listings: ListingDTO[];
  offers: OfferDTO[];
  mons: MonDTO[];
  pointsName: string;
}) {
  const { run, busy, toast } = useAct();
  const [q, setQ] = useState("");
  const [type, setType] = useState("");
  const [rarity, setRarity] = useState("");
  const [buying, setBuying] = useState<ListingDTO | null>(null);
  const [trading, setTrading] = useState<ListingDTO | null>(null);

  const list = listings.filter(
    (l) =>
      l.mon.name.toLowerCase().includes(q.trim().toLowerCase()) &&
      (!type || l.mon.types.includes(type)) &&
      (!rarity || l.mon.rarity === Number(rarity)),
  );

  return (
    <>
      {offers.length > 0 && (
        <section className="card mb">
          <h2 className="card-title">Propostas de troca</h2>
          <ul className="rows">
            {offers.map((o) => (
              <li key={o.id} className="trade">
                <div className="trade-mons">
                  <Side label="Você recebe" mon={o.mine ? o.target : o.mon} />
                  <Side label="Você dá" mon={o.mine ? o.mon : o.target} />
                </div>
                <p className="grow">{o.mine ? `Esperando ${o.seller} responder.` : `Proposta de ${o.who}.`}</p>
                <div className="btn-row">
                  {!o.mine && <button className="btn btn-success btn-sm" disabled={busy} onClick={() => run(() => answerOffer(o.id, true))}>Aceitar troca</button>}
                  <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => run(() => answerOffer(o.id, false))}>{o.mine ? "Cancelar proposta" : "Recusar"}</button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="toolbar">
        <input className="input search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar pokémon" aria-label="Buscar pokémon" />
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
        <section className="card empty"><p>{listings.length ? "Nenhum anúncio com esses filtros." : "Ninguém está vendendo agora. Seja o primeiro!"}</p></section>
      ) : (
        <div className="mon-grid">
          {list.map((l) => {
            const own = l.sellerId === me?.id;
            return (
              <MonCard key={l.id} mon={l.mon} badge={own ? "Seu anúncio" : null}>
                <p className="mon-line">de {l.seller}</p>
                {l.price !== null && <p className="price">{fmt(l.price)} <small>{pointsName}</small></p>}
                {l.wants && <p className="wants">Aceita: {l.wants}</p>}
                <div className="mon-actions">
                  {!me ? (
                    <a className="btn btn-twitch btn-sm" href="/api/auth/login?como=viewer">Entrar para negociar</a>
                  ) : own ? (
                    <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => run(() => unlistMon(l.id))}>Tirar do mercado</button>
                  ) : (
                    <div className="btn-row">
                      {l.price !== null && (
                        <button className="btn btn-primary btn-sm" disabled={me.points < l.price} onClick={() => setBuying(l)}>
                          {me.points < l.price ? `Faltam ${fmt(l.price - me.points)}` : "Comprar"}
                        </button>
                      )}
                      <button className="btn btn-secondary btn-sm" onClick={() => setTrading(l)}>Propor troca</button>
                    </div>
                  )}
                </div>
              </MonCard>
            );
          })}
        </div>
      )}

      {buying && me && (
        <Dialog title={`Comprar ${buying.mon.name}?`} onClose={() => setBuying(null)}>
          <p>
            Você paga <b>{fmt(buying.price!)} {pointsName}</b> para {buying.seller} e fica com {fmt(me.points - buying.price!)}.
          </p>
          <div className="modal-actions">
            <button className="btn btn-ghost" onClick={() => setBuying(null)}>Cancelar</button>
            <button
              className="btn btn-primary"
              disabled={busy}
              onClick={async () => {
                if ((await run(() => buyMon(buying.id, buying.price!))).ok) setBuying(null);
              }}
            >
              Comprar
            </button>
          </div>
        </Dialog>
      )}

      {trading && (
        <Dialog title={`Oferecer por ${trading.mon.name}`} onClose={() => setTrading(null)} wide>
          <p className="muted">
            {trading.wants ? `${trading.seller} aceita: ${trading.wants}. ` : ""}Toque no pokémon que você dá. A troca só acontece se {trading.seller} aceitar.
          </p>
          {mons.length === 0 ? (
            <p>Você não tem pokémon livre para trocar.</p>
          ) : (
            <div className="starter-grid">
              {mons.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className="starter"
                  disabled={busy}
                  onClick={async () => {
                    if ((await run(() => offerTrade(trading.id, m.id))).ok) setTrading(null);
                  }}
                >
                  <Sprite id={m.speciesId} shiny={m.shiny} name="" size={64} />
                  {m.shiny && "✨ "}{m.name}
                  <small>nv. {m.level}</small>
                </button>
              ))}
            </div>
          )}
        </Dialog>
      )}
      {toast}
    </>
  );
}
