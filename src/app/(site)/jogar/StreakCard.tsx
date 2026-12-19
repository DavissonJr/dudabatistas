import Flame from "@/components/Flame";
import Pokeball from "@/components/Pokeball";
import { streakHint, type Streak, type StreakDay } from "@/lib/streak";

const STATE: Record<StreakDay["state"], string> = { hit: "Presente", missed: "Faltou", now: "Hoje" };

export default function StreakCard({ streak: k, pointsName }: { streak: Streak; pointsName: string }) {
  return (
    <section className={`card streak${k.atRisk ? " at-risk" : ""}`} aria-label="Sequência de dias de live">
      <div className="streak-now">
        <Flame size={58} />
        <p>
          <b>{k.current}</b>
          <span>{k.current === 1 ? "dia de live" : "dias de live seguidos"}</span>
        </p>
      </div>
      <div className="streak-text">
        <p className="streak-hint">{streakHint(k, pointsName)}</p>
        <p className="muted">
          Pode faltar 1 dia de live. Se faltar 2 seguidos, recomeça do zero.{k.best > 0 && ` Seu recorde: ${k.best}.`}
        </p>
      </div>
      {k.days.length > 0 && (
        <ol className="streak-days">
          {k.days.map((d) => (
            <li key={d.id} className={`is-${d.state}`}>
              <Pokeball size={38} />
              <b>{d.day}</b>
              <small>{STATE[d.state]}</small>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
