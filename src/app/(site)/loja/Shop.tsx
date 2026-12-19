"use client";

import { useState } from "react";
import { redeem } from "@/app/actions/player";
import Dialog from "@/components/Dialog";
import { fmt } from "@/components/api";
import { useAct } from "@/components/useAct";

/* eslint-disable @next/next/no-img-element */

export interface ShopItem {
  id: number;
  title: string;
  description: string;
  emoji: string;
  image_url: string | null;
  cost: number;
  stock: number | null;
  per_user: number | null;
  question: string | null;
  subs_only: boolean;
  mine: number;
}

export default function Shop({ items, pointsName, points, isSub }: { items: ShopItem[]; pointsName: string; points: number | null; isSub: boolean }) {
  const { run, busy, toast } = useAct();
  const [item, setItem] = useState<ShopItem | null>(null);
  const [answer, setAnswer] = useState("");

  if (!items.length) {
    return <section className="card empty"><p>A loja ainda está sendo montada. Vai juntando seus pontos!</p></section>;
  }

  const blocked = (i: ShopItem): string | null =>
    i.stock === 0 ? "Esgotado"
    : i.per_user !== null && i.mine >= i.per_user ? "Você já resgatou"
    : i.subs_only && !isSub ? "Só para subs"
    : points !== null && points < i.cost ? `Faltam ${fmt(i.cost - points)}`
    : null;

  return (
    <>
      <div className="shop-grid">
        {items.map((i) => {
          const why = blocked(i);
          return (
            <article key={i.id} className={`shop-item${i.stock === 0 ? " off" : ""}`}>
              <div className="shop-art">{i.image_url ? <img src={i.image_url} alt="" loading="lazy" /> : <span>{i.emoji}</span>}</div>
              <h3>{i.title}</h3>
              <p className="shop-desc">{i.description}</p>
              <div className="shop-tags">
                {i.subs_only && <span className="chip chip-sub">Só subs</span>}
                {i.stock !== null && i.stock > 0 && <span className="chip">Restam {i.stock}</span>}
              </div>
              <p className="price">{fmt(i.cost)} <small>{pointsName}</small></p>
              {points === null ? (
                <a className="btn btn-twitch btn-block" href="/api/auth/login?como=viewer">Entrar para resgatar</a>
              ) : (
                <button className="btn btn-primary btn-block" disabled={!!why} onClick={() => { setAnswer(""); setItem(i); }}>
                  {why ?? "Resgatar"}
                </button>
              )}
            </article>
          );
        })}
      </div>

      {item && points !== null && (
        <Dialog title={`${item.emoji} ${item.title}`} onClose={() => setItem(null)}>
          <form
            className="form"
            onSubmit={async (e) => {
              e.preventDefault();
              if ((await run(() => redeem(item.id, item.cost, answer))).ok) setItem(null);
            }}
          >
            {item.question && (
              <label className="field">
                <span>{item.question}</span>
                <input className="input" required autoFocus value={answer} onChange={(e) => setAnswer(e.target.value)} maxLength={200} />
              </label>
            )}
            <p>
              Você gasta <b>{fmt(item.cost)} {pointsName}</b> e fica com {fmt(points - item.cost)}. O pedido entra na fila da Duda.
            </p>
            <div className="modal-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setItem(null)}>Cancelar</button>
              <button className="btn btn-primary" disabled={busy}>Confirmar resgate</button>
            </div>
          </form>
        </Dialog>
      )}
      {toast}
    </>
  );
}
