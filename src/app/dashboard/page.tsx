import Link from "next/link";
import { redirect } from "next/navigation";
import AppHeader from "@/components/AppHeader";
import NewGiveaway from "./NewGiveaway";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { DEFAULT_SETTINGS } from "@/lib/defaults";
import type { GiveawayDTO, SettingsValues } from "@/lib/types";

type Row = GiveawayDTO & { entries_count: string | number; winners: string | null };

const STATUS: Record<string, { label: string; cls: string }> = {
  open: { label: "Inscrições abertas", cls: "pill-open" },
  closed: { label: "Inscrições fechadas", cls: "pill-closed" },
  finished: { label: "Encerrado", cls: "pill-finished" },
};

export default async function Dashboard() {
  const user = await getCurrentUser();
  if (!user) redirect("/");

  const sql = await db();
  const rows = (await sql`
    SELECT g.*,
      (SELECT count(*) FROM entries e WHERE e.giveaway_id = g.id AND NOT e.removed
         AND (g.entry_mode <> 'viewers' OR e.present
              OR (g.subs_auto_entry AND e.tier IS NOT NULL AND (g.include_gifted OR NOT e.is_gift)))) AS entries_count,
      (SELECT string_agg(d.display_name, ', ' ORDER BY d.drawn_at)
         FROM draws d WHERE d.giveaway_id = g.id AND d.status <> 'rerolled') AS winners
    FROM giveaways g
    WHERE g.owner_id = ${user.twitch_id}
    ORDER BY g.created_at DESC
    LIMIT 60`) as Row[];

  // o próximo sorteio já vem com as configurações do último
  const last = rows[0];
  const defaults: SettingsValues = last
    ? {
        title: DEFAULT_SETTINGS.title,
        entry_mode: last.entry_mode,
        keyword: last.keyword,
        subs_auto_entry: last.subs_auto_entry,
        include_gifted: last.include_gifted,
        weight_non_sub: last.weight_non_sub,
        weight_t1: last.weight_t1,
        weight_t2: last.weight_t2,
        weight_t3: last.weight_t3,
        response_seconds: last.response_seconds,
        announce_in_chat: last.announce_in_chat,
        ignored_users: last.ignored_users,
      }
    : DEFAULT_SETTINGS;

  return (
    <>
      <AppHeader user={user} />
      <main className="container">
        <div className="page-title">
          <div>
            <h1>
              Oi, <span className="grad-text">{user.display_name}</span>! 👋
            </h1>
            <p className="muted">Crie um sorteio, deixe a página aberta durante a live e solte o comando no chat.</p>
          </div>
        </div>

        <div className="dash-grid">
          <NewGiveaway defaults={defaults} />

          <section className="card">
            <h2 className="card-title">📜 Meus sorteios</h2>
            {rows.length === 0 ? (
              <div className="empty">
                <p>Nenhum sorteio ainda.</p>
                <p className="muted small">Crie o primeiro ao lado ✨</p>
              </div>
            ) : (
              <ul className="g-list">
                {rows.map((g) => (
                  <li key={g.id}>
                    <Link href={`/giveaway/${g.id}`} className="g-item">
                      <div className="g-item-main">
                        <span className="g-title">{g.title}</span>
                        <span className={`pill ${STATUS[g.status]?.cls}`}>{STATUS[g.status]?.label}</span>
                      </div>
                      <div className="g-item-meta">
                        {g.entry_mode === "viewers" ? (
                          <span className="chip chip-viewers">👀 Quem está na live</span>
                        ) : (
                          <span className="chip chip-key">{g.keyword}</span>
                        )}
                        <span>👥 {Number(g.entries_count)}</span>
                        <span>📅 {new Date(g.created_at).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}</span>
                      </div>
                      {g.winners && <div className="g-winners">🏆 {g.winners}</div>}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </main>
    </>
  );
}
