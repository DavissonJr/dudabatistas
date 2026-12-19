import LivePanel from "./LivePanel";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { getChannel } from "@/lib/player";
import { species } from "@/lib/pokemon/dex";
import { Sprite } from "@/components/Mon";
import { fmtWhen } from "@/components/api";

export default async function LivePage() {
  await requireAdmin();
  const sql = await db();
  const [{ settings }, history] = await Promise.all([
    getChannel(sql),
    sql`
      SELECT s.id, s.species_id, s.level, s.shiny, s.started_at, count(c.user_id)::int AS tries,
        string_agg(p.display_name, ', ' ORDER BY c.created_at) FILTER (WHERE c.success) AS winners
      FROM spawns s LEFT JOIN catches c ON c.spawn_id = s.id LEFT JOIN players p ON p.twitch_id = c.user_id
      WHERE s.closed GROUP BY s.id ORDER BY s.id DESC LIMIT 12`,
  ]);

  return (
    <main className="container">
      <div className="page-title">
        <h1>Ao vivo</h1>
        <p className="muted">
          Deixe esta ou qualquer página do painel aberta durante a live: é ela que dá os pontos, solta os pokémon e lê os
          comandos do chat.
        </p>
      </div>
      <LivePanel command={settings.spawn_command} auto={settings.spawn_auto} captures={settings.captures_enabled} />
      <section className="card mt">
        <h2 className="card-title">Últimos pokémon</h2>
        {history.length === 0 ? (
          <p className="muted">Quando um pokémon for embora, ele aparece aqui com quem capturou.</p>
        ) : (
          <ul className="rows">
            {history.map((h) => {
              const name = species(h.species_id).name;
              return (
                <li key={h.id}>
                  <Sprite id={h.species_id} shiny={h.shiny} name={name} size={48} />
                  <div className="grow">
                    <b>{h.shiny && "✨ "}{name}</b> <span className="muted small">nv. {h.level} · {fmtWhen(h.started_at)}</span>
                    <div className="small muted">
                      {h.winners ? `Capturado por ${h.winners}` : h.tries ? `Fugiu de ${h.tries} ${h.tries === 1 ? "tentativa" : "tentativas"}` : "Ninguém tentou"}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </main>
  );
}
