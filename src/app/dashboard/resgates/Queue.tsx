"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { resolveRedemption } from "@/app/actions/admin";
import Dialog from "@/components/Dialog";
import { useLive } from "@/components/LiveEngine";
import { fmt, fmtWhen } from "@/components/api";
import { useAct } from "@/components/useAct";

/* eslint-disable @next/next/no-img-element */

export interface QueueRow {
  id: number;
  item_id: number;
  title: string;
  emoji: string;
  cost: number;
  question: string | null;
  answer: string | null;
  status: string;
  note: string | null;
  created_at: Date;
  resolved_at: Date | null;
  display_name: string;
  login: string;
  profile_image: string | null;
  sub_tier: string | null;
}

export default function Queue({ pending, history, pointsName }: { pending: QueueRow[]; history: QueueRow[]; pointsName: string }) {
  const router = useRouter();
  const { pulse } = useLive();
  const { run, busy, toast } = useAct();
  const [tab, setTab] = useState<"pending" | "history">("pending");
  const [item, setItem] = useState("");
  const [refund, setRefund] = useState<QueueRow | null>(null);
  const [note, setNote] = useState("");

  // chegou resgate novo enquanto a página estava aberta
  const count = pulse?.pending;
  useEffect(() => {
    if (count !== undefined && count !== pending.length) router.refresh();
  }, [count, pending.length, router]);

  const titles = [...new Set(pending.map((r) => r.title))];
  const list = tab === "history" ? history : pending.filter((r) => !item || r.title === item);

  return (
    <>
      <div className="toolbar">
        <div className="tabs" role="tablist">
          <button role="tab" aria-selected={tab === "pending"} className={`tab${tab === "pending" ? " active" : ""}`} onClick={() => setTab("pending")}>
            Fila <span>{pending.length}</span>
          </button>
          <button role="tab" aria-selected={tab === "history"} className={`tab${tab === "history" ? " active" : ""}`} onClick={() => setTab("history")}>
            Histórico
          </button>
        </div>
        {tab === "pending" && titles.length > 1 && (
          <select className="input input-sm" aria-label="Filtrar por item" value={item} onChange={(e) => setItem(e.target.value)}>
            <option value="">Todos os itens</option>
            {titles.map((t) => <option key={t}>{t}</option>)}
          </select>
        )}
      </div>

      {list.length === 0 ? (
        <section className="card empty">
          <p>{tab === "pending" ? "Nenhum resgate esperando." : "Nada entregue ainda."}</p>
        </section>
      ) : (
        <ol className="queue">
          {list.map((r) => (
            <li key={r.id} className="queue-item">
              {tab === "pending" && <span className="queue-pos">{pending.indexOf(r) + 1}º</span>}
              {r.profile_image ? <img src={r.profile_image} alt="" width={46} height={46} /> : <span className="avatar-fallback">{r.display_name[0]}</span>}
              <div className="grow">
                <div className="queue-who">
                  <a href={`https://www.twitch.tv/${r.login}`} target="_blank" rel="noreferrer">{r.display_name}</a>
                  {r.sub_tier && <span className="chip chip-sub">Sub T{r.sub_tier[0]}</span>}
                </div>
                <div className="queue-what">{r.emoji} {r.title} <small className="muted">{fmt(r.cost)} {pointsName}</small></div>
                {r.answer && <div className="queue-answer"><small>{r.question}</small>{r.answer}</div>}
                <small className="muted">
                  {fmtWhen(r.created_at)}
                  {r.status === "done" && " · Entregue"}
                  {r.status === "refunded" && " · Pontos devolvidos"}
                  {r.resolved_at && ` em ${fmtWhen(r.resolved_at)}`}
                  {r.note && ` · ${r.note}`}
                </small>
              </div>
              {tab === "pending" && (
                <div className="queue-actions">
                  <button className="btn btn-success" disabled={busy} onClick={() => run(() => resolveRedemption(r.id, false, ""))}>Entregue</button>
                  <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => { setNote(""); setRefund(r); }}>Devolver pontos</button>
                </div>
              )}
            </li>
          ))}
        </ol>
      )}

      {refund && (
        <Dialog title="Devolver os pontos?" onClose={() => setRefund(null)}>
          <p>
            {refund.display_name} recebe {fmt(refund.cost)} {pointsName} de volta e &quot;{refund.title}&quot; sai da fila.
          </p>
          <label className="field">
            <span>Motivo (a pessoa vê no perfil dela, opcional)</span>
            <input className="input" value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} />
          </label>
          <div className="modal-actions">
            <button className="btn btn-ghost" onClick={() => setRefund(null)}>Cancelar</button>
            <button
              className="btn btn-primary"
              disabled={busy}
              onClick={async () => {
                if ((await run(() => resolveRedemption(refund.id, true, note))).ok) setRefund(null);
              }}
            >
              Devolver pontos
            </button>
          </div>
        </Dialog>
      )}
      {toast}
    </>
  );
}
