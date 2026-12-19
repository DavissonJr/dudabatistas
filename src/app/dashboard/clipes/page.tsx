import ClipsAdmin from "./ClipsAdmin";
import { requireAdmin } from "@/lib/auth";
import { clipWinners, closeClipWeeks, weekClips } from "@/lib/clips";
import { db } from "@/lib/db";
import { getChannel } from "@/lib/player";

export default async function ClipsAdminPage() {
  await requireAdmin();
  const sql = await db();
  const { settings } = await getChannel(sql);
  await closeClipWeeks(sql, settings);
  const [clips, winners] = await Promise.all([weekClips(sql, null, true), clipWinners(sql, 12, true)]);
  return (
    <main className="container">
      <div className="page-title">
        <h1>Clipes</h1>
        <p className="muted">O mais votado de cada semana, pronto para você levar ao TikTok. A semana fecha sozinha no domingo, às 23h59.</p>
      </div>
      <ClipsAdmin clips={clips} winners={winners} />
    </main>
  );
}
