import Members, { type MemberRow } from "./Members";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { getChannel } from "@/lib/player";
import { fmt } from "@/components/api";

export default async function CommunityPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  await requireAdmin();
  const q = ((await searchParams).q ?? "").trim().replace(/^@/, "").slice(0, 40);
  const like = `%${q.toLowerCase().replace(/[\\%_]/g, "\\$&")}%`;
  const sql = await db();
  const [{ settings }, members, [t]] = await Promise.all([
    getChannel(sql),
    sql`
      SELECT p.twitch_id, p.login, p.display_name, p.profile_image, p.points, p.watch_minutes, p.sub_tier, p.blocked, p.streamer,
        p.registered_at IS NOT NULL AS registered, p.last_seen_at,
        (SELECT count(*)::int FROM pokemon m WHERE m.owner_id = p.twitch_id) AS mons
      FROM players p WHERE ${q} = '' OR p.login LIKE ${like} OR lower(p.display_name) LIKE ${like}
      ORDER BY p.points DESC, p.twitch_id LIMIT 100`,
    sql`
      SELECT count(*) FILTER (WHERE registered_at IS NOT NULL)::int AS registered,
        count(*) FILTER (WHERE last_seen_at > now() - interval '7 days')::int AS week,
        coalesce(sum(points) FILTER (WHERE NOT streamer), 0)::bigint AS points,
        (SELECT count(*)::int FROM pokemon) AS mons
      FROM players`,
  ]);
  return (
    <main className="container">
      <div className="page-title">
        <h1>Comunidade</h1>
        <p className="muted">Quem já assistiu, jogou pelo chat ou entrou no site.</p>
      </div>
      <div className="stats">
        <div className="stat stat-sub"><span className="stat-num">{fmt(t.registered)}</span><span className="stat-label">contas no site</span></div>
        <div className="stat stat-chat"><span className="stat-num">{fmt(t.week)}</span><span className="stat-label">ativos em 7 dias</span></div>
        <div className="stat stat-tickets"><span className="stat-num">{fmt(Number(t.points))}</span><span className="stat-label">{settings.points_name} em circulação</span></div>
        <div className="stat stat-win"><span className="stat-num">{fmt(t.mons)}</span><span className="stat-label">pokémon capturados</span></div>
      </div>
      <form className="toolbar" action="/dashboard/comunidade">
        <input className="input search" name="q" defaultValue={q} placeholder="Buscar pelo nick" aria-label="Buscar pelo nick" />
        <button className="btn btn-secondary">Buscar</button>
      </form>
      <Members members={members.map((m) => (m.streamer ? { ...m, points: Infinity } : m)) as MemberRow[]} pointsName={settings.points_name} />
    </main>
  );
}
