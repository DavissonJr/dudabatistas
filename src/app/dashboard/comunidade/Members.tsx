"use client";

import { useState } from "react";
import { adjustPoints, setBlocked } from "@/app/actions/admin";
import Dialog from "@/components/Dialog";
import { fmt, fmtWhen } from "@/components/api";
import { useAct } from "@/components/useAct";

/* eslint-disable @next/next/no-img-element */

export interface MemberRow {
  twitch_id: string;
  login: string;
  display_name: string;
  profile_image: string | null;
  points: number;
  watch_minutes: number;
  sub_tier: string | null;
  blocked: boolean;
  registered: boolean;
  last_seen_at: Date;
  mons: number;
}

export default function Members({ members, pointsName }: { members: MemberRow[]; pointsName: string }) {
  const { run, busy, toast } = useAct();
  const [edit, setEdit] = useState<MemberRow | null>(null);
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");

  if (!members.length) return <section className="card empty"><p>Ninguém encontrado.</p></section>;
  return (
    <>
      <div className="table-wrap card">
        <table className="table">
          <thead>
            <tr><th>Treinador</th><th className="num">{pointsName}</th><th className="num">Assistiu</th><th className="num">Pokémon</th><th>Visto em</th><th /></tr>
          </thead>
          <tbody>
            {members.map((m) => (
              <tr key={m.twitch_id} className={m.blocked ? "off" : undefined}>
                <td>
                  <span className="who">
                    {m.profile_image ? <img src={m.profile_image} alt="" width={30} height={30} /> : <span className="avatar-fallback">{m.display_name[0]}</span>}
                    <a href={`https://www.twitch.tv/${m.login}`} target="_blank" rel="noreferrer">{m.display_name}</a>
                    {m.sub_tier && <span className="chip chip-sub">Sub T{m.sub_tier[0]}</span>}
                    {m.blocked && <span className="chip">Bloqueado</span>}
                    {!m.registered && <span className="chip" title="Junta pontos e captura pelo chat, mas ainda não entrou no site">Só chat</span>}
                  </span>
                </td>
                <td className="num">{fmt(m.points)}</td>
                <td className="num">{fmt(Math.floor(m.watch_minutes / 60))} h</td>
                <td className="num">{fmt(m.mons)}</td>
                <td>{fmtWhen(m.last_seen_at)}</td>
                <td className="row-actions">
                  <button className="btn btn-ghost btn-sm" onClick={() => { setAmount(""); setReason(""); setEdit(m); }}>Pontos</button>
                  <button className="btn btn-ghost btn-sm btn-danger-text" disabled={busy} onClick={() => run(() => setBlocked(m.twitch_id, !m.blocked))}>
                    {m.blocked ? "Desbloquear" : "Bloquear"}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {edit && (
        <Dialog title={`Pontos de ${edit.display_name}`} onClose={() => setEdit(null)}>
          <form
            className="form"
            onSubmit={async (e) => {
              e.preventDefault();
              if ((await run(() => adjustPoints(edit.twitch_id, Number(amount), reason))).ok) setEdit(null);
            }}
          >
            <p>Saldo atual: <b>{fmt(edit.points)} {pointsName}</b></p>
            <label className="field">
              <span>Quanto somar (use negativo para tirar)</span>
              <input className="input" type="number" required value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="500 ou -500" />
            </label>
            <label className="field">
              <span>Motivo (aparece no extrato da pessoa)</span>
              <input className="input" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={80} placeholder="Ganhou a brincadeira da live" />
            </label>
            <div className="modal-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setEdit(null)}>Cancelar</button>
              <button className="btn btn-primary" disabled={busy}>Salvar</button>
            </div>
          </form>
        </Dialog>
      )}
      {toast}
    </>
  );
}
