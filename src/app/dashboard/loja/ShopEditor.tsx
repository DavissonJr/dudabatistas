"use client";

import { useState } from "react";
import { addExampleItems, removeItem, saveItem, type ItemInput } from "@/app/actions/admin";
import Dialog from "@/components/Dialog";
import Toggle from "@/components/Toggle";
import { fmt } from "@/components/api";
import { useAct } from "@/components/useAct";

/* eslint-disable @next/next/no-img-element */

export interface ItemRow {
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
  active: boolean;
  sold: number;
}

/** No formulário tudo é texto; vazio quer dizer "sem limite". */
interface Form {
  id?: number;
  title: string;
  description: string;
  emoji: string;
  image_url: string;
  cost: string;
  stock: string;
  per_user: string;
  question: string;
  subs_only: boolean;
  active: boolean;
}

const BLANK: Form = {
  title: "", description: "", emoji: "🎁", image_url: "", cost: "1000", stock: "", per_user: "", question: "", subs_only: false, active: true,
};
const long = (h: number) => `${h < 10 ? h.toFixed(1).replace(".", ",") : fmt(Math.round(h))} horas`;
const str = (n: number | null) => (n === null ? "" : String(n));
const toForm = (i: ItemRow): Form => ({
  id: i.id, title: i.title, description: i.description, emoji: i.emoji, image_url: i.image_url ?? "", cost: String(i.cost),
  stock: str(i.stock), per_user: str(i.per_user), question: i.question ?? "", subs_only: i.subs_only, active: i.active,
});
const toInput = (f: Form): ItemInput => ({
  ...f,
  cost: f.cost.trim() ? Number(f.cost) : NaN,
  stock: f.stock.trim() ? Number(f.stock) : null,
  per_user: f.per_user.trim() ? Number(f.per_user) : null,
});

export default function ShopEditor({ items, pointsName, amount, minutes, subMult }: {
  items: ItemRow[];
  pointsName: string;
  amount: number;
  minutes: number;
  subMult: number;
}) {
  const { run, busy, toast } = useAct();
  const [form, setForm] = useState<Form | null>(null);
  const [removing, setRemoving] = useState<ItemRow | null>(null);
  const set = (patch: Partial<Form>) => setForm((f) => f && { ...f, ...patch });

  const hours = form && amount > 0 && Number(form.cost) > 0 ? (Number(form.cost) / amount) * (minutes / 60) : 0;

  return (
    <>
      <div className="page-title title-row">
        <div>
          <h1>Loja</h1>
          <p className="muted">Crie os cards que a galera troca por {pointsName}.</p>
        </div>
        <button className="btn btn-primary" onClick={() => setForm(BLANK)}>Novo item</button>
      </div>

      {items.length === 0 ? (
        <section className="card empty">
          <p>Sua loja está vazia.</p>
          <p className="muted">Comece do zero ou use os exemplos: VIP na PXG, VIP no PStory e Projeto de 1h de shiny 50%.</p>
          <button className="btn btn-secondary" disabled={busy} onClick={() => run(addExampleItems)}>Criar os exemplos</button>
        </section>
      ) : (
        <div className="shop-grid">
          {items.map((i) => (
            <article key={i.id} className={`shop-item${i.active ? "" : " off"}`}>
              <div className="shop-art">{i.image_url ? <img src={i.image_url} alt="" loading="lazy" /> : <span>{i.emoji}</span>}</div>
              <h3>{i.title}</h3>
              <p className="shop-desc">{i.description}</p>
              {i.question && <p className="small muted">Pergunta: {i.question}</p>}
              <div className="shop-tags">
                {!i.active && <span className="chip">Escondido</span>}
                {i.subs_only && <span className="chip chip-sub">Só subs</span>}
                {i.stock !== null && <span className="chip">{i.stock} em estoque</span>}
                {i.per_user !== null && <span className="chip">{i.per_user} por pessoa</span>}
                <span className="chip">{i.sold} resgate{i.sold === 1 ? "" : "s"}</span>
              </div>
              <p className="price">{fmt(i.cost)} <small>{pointsName}</small></p>
              <div className="btn-row">
                <button className="btn btn-secondary btn-sm" onClick={() => setForm(toForm(i))}>Editar</button>
                <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => run(() => saveItem(toInput({ ...toForm(i), active: !i.active })))}>
                  {i.active ? "Esconder" : "Mostrar na loja"}
                </button>
                <button className="btn btn-ghost btn-sm btn-danger-text" onClick={() => setRemoving(i)}>Remover</button>
              </div>
            </article>
          ))}
        </div>
      )}

      {form && (
        <Dialog title={form.id ? "Editar item" : "Novo item"} onClose={() => setForm(null)}>
          <form
            className="form"
            onSubmit={async (e) => {
              e.preventDefault();
              if ((await run(() => saveItem(toInput(form)))).ok) setForm(null);
            }}
          >
            <div className="field-row">
              <label className="field emoji-field">
                <span>Emoji</span>
                <input className="input" value={form.emoji} onChange={(e) => set({ emoji: e.target.value })} maxLength={12} />
              </label>
              <label className="field grow">
                <span>Nome</span>
                <input className="input" required value={form.title} onChange={(e) => set({ title: e.target.value })} maxLength={60} placeholder="VIP na PXG" />
              </label>
            </div>
            <label className="field">
              <span>Descrição</span>
              <textarea className="input" rows={2} value={form.description} onChange={(e) => set({ description: e.target.value })} maxLength={300} />
            </label>
            <label className="field">
              <span>Pergunta para quem resgata</span>
              <input className="input" value={form.question} onChange={(e) => set({ question: e.target.value })} maxLength={120} placeholder="Qual shiny você quer?" />
              <small className="muted">A resposta é obrigatória e aparece na sua fila. Deixe vazio para não perguntar.</small>
            </label>
            <div className="field-row">
              <label className="field">
                <span>Preço em {pointsName}</span>
                <input className="input" type="number" min={0} required value={form.cost} onChange={(e) => set({ cost: e.target.value })} />
              </label>
              <label className="field">
                <span>Estoque</span>
                <input className="input" type="number" min={0} value={form.stock} onChange={(e) => set({ stock: e.target.value })} placeholder="Sem limite" />
              </label>
              <label className="field">
                <span>Limite por pessoa</span>
                <input className="input" type="number" min={1} value={form.per_user} onChange={(e) => set({ per_user: e.target.value })} placeholder="Sem limite" />
              </label>
            </div>
            {hours > 0 && (
              <p className="hint">
                Para juntar isso só assistindo: {long(hours)} sem sub e {long(hours / subMult)} com Tier 1.
              </p>
            )}
            <label className="field">
              <span>Link de uma imagem (opcional, no lugar do emoji)</span>
              <input className="input" type="url" value={form.image_url} onChange={(e) => set({ image_url: e.target.value })} placeholder="https://" maxLength={500} />
            </label>
            <Toggle checked={form.subs_only} onChange={(v) => set({ subs_only: v })} label="Só para subs" />
            <Toggle checked={form.active} onChange={(v) => set({ active: v })} label="Aparecer na loja" />
            <div className="modal-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setForm(null)}>Cancelar</button>
              <button className="btn btn-primary" disabled={busy}>Salvar item</button>
            </div>
          </form>
        </Dialog>
      )}

      {removing && (
        <Dialog title={`Remover "${removing.title}"?`} onClose={() => setRemoving(null)}>
          <p>O item sai da loja. Os resgates que já foram feitos continuam na fila e no histórico.</p>
          <div className="modal-actions">
            <button className="btn btn-ghost" onClick={() => setRemoving(null)}>Cancelar</button>
            <button
              className="btn btn-primary"
              disabled={busy}
              onClick={async () => {
                if ((await run(() => removeItem(removing.id))).ok) setRemoving(null);
              }}
            >
              Remover item
            </button>
          </div>
        </Dialog>
      )}
      {toast}
    </>
  );
}
