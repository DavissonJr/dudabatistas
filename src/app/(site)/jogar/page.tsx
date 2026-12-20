import type { Metadata } from "next";
import Link from "next/link";
import CreateTrainer from "./CreateTrainer";
import StreakCard from "./StreakCard";
import { MonCard } from "@/components/Mon";
import { fmt, fmtWhen } from "@/components/api";
import { db } from "@/lib/db";
import { getChannel, getMons, requirePlayer } from "@/lib/player";
import { species } from "@/lib/pokemon/dex";
import { STARTERS, TYPES } from "@/lib/pokemon/meta";
import { getStreak } from "@/lib/streak";

/* eslint-disable @next/next/no-img-element */

export const metadata: Metadata = { title: "Meu perfil" };

const STATUS: Record<string, string> = { pending: "Na fila", done: "Entregue", refunded: "Pontos devolvidos" };

export default async function ProfilePage() {
  const p = await requirePlayer();
  const sql = await db();
  const { settings: s } = await getChannel(sql);

  if (!p.specialty) {
    const starters = STARTERS.map((id) => ({ id, name: species(id).name, types: species(id).types }));
    return <CreateTrainer name={p.display_name} image={p.profile_image} starters={starters} />;
  }

  const [streak, mons, redemptions, ledger] = await Promise.all([
    getStreak(sql, p, s),
    getMons(sql, p.twitch_id),
    sql`SELECT * FROM redemptions WHERE user_id = ${p.twitch_id} ORDER BY id DESC LIMIT 10`,
    sql`SELECT * FROM points_ledger WHERE user_id = ${p.twitch_id} ORDER BY id DESC LIMIT 12`,
  ]);
  const team = mons.filter((m) => m.teamSlot !== null);
  const mult = { "1000": s.mult_t1, "2000": s.mult_t2, "3000": s.mult_t3 }[p.sub_tier ?? ""] ?? 1;
  const type = TYPES[p.specialty];

  return (
    <>
      <section className="card trainer" style={{ "--type": type.color } as React.CSSProperties}>
        {p.profile_image ? <img src={p.profile_image} alt="" width={96} height={96} /> : <span className="avatar-fallback">{p.display_name[0]}</span>}
        <div className="grow">
          <h1>{p.display_name}</h1>
          <p className="trainer-title">{type.title}</p>
          {p.sub_tier && <span className="chip chip-sub">Sub Tier {p.sub_tier[0]}</span>}
        </div>
        <dl className="trainer-stats">
          <div><dt>{s.points_name}</dt><dd>{fmt(p.points)}</dd></div>
          <div><dt>Horas de live</dt><dd>{fmt(Math.floor(p.watch_minutes / 60))}</dd></div>
          <div><dt>Pokémon</dt><dd>{mons.length}</dd></div>
          <div><dt>Arena</dt><dd>{p.rating}</dd></div>
        </dl>
      </section>

      <StreakCard streak={streak} pointsName={s.points_name} />

      <p className="hint">
        Você ganha {fmt(Math.round(s.points_amount * mult))} {s.points_name} a cada {s.points_minutes} minutos com a live aberta
        {mult > 1 ? ", já contando o seu bônus de sub" : ". Subs ganham mais"}. No chat, <b>!pontos</b> mostra seu saldo, <b>!sequencia</b> mostra seus dias seguidos e{" "}
        <b>{s.spawn_command}</b> captura o pokémon da vez e dá {s.points_name}{s.captures_enabled ? "." : " (as capturas estão desligadas agora)."}
      </p>

      <section className="block">
        <div className="card-title-row">
          <h2>Meu time</h2>
          <Link className="btn btn-ghost btn-sm" href="/pokemon">Ver todos os pokémon</Link>
        </div>
        {team.length ? (
          <div className="mon-grid">{team.map((m) => <MonCard key={m.id} mon={m} />)}</div>
        ) : (
          <div className="card empty"><p>Seu time está vazio. Escolha até 3 pokémon na sua coleção.</p></div>
        )}
      </section>

      <div className="dash-grid even">
        <section className="card">
          <h2 className="card-title">Meus resgates</h2>
          {redemptions.length === 0 ? (
            <p className="muted">Você ainda não resgatou nada. <Link className="link-btn" href="/loja">Ver a loja</Link></p>
          ) : (
            <ul className="rows">
              {redemptions.map((r) => (
                <li key={r.id}>
                  <div className="grow">
                    <b>{r.emoji} {r.title}</b>
                    {r.answer && <div className="small">{r.answer}</div>}
                    <div className="small muted">{fmtWhen(r.created_at)}{r.note && ` · ${r.note}`}</div>
                  </div>
                  <span className={`pill ${r.status === "pending" ? "pill-closed" : r.status === "done" ? "pill-open" : "pill-finished"}`}>{STATUS[r.status]}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="card">
          <h2 className="card-title">Extrato</h2>
          {ledger.length === 0 ? (
            <p className="muted">Compras, vendas e prêmios aparecem aqui. Os pontos por assistir caem direto no saldo.</p>
          ) : (
            <ul className="rows">
              {ledger.map((l) => (
                <li key={l.id}>
                  <div className="grow">{l.reason}<div className="small muted">{fmtWhen(l.created_at)}</div></div>
                  <b className={l.delta > 0 ? "up" : "down"}>{l.delta > 0 ? "+" : ""}{fmt(l.delta)}</b>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
