import "server-only";
import { MAX_LEVEL, xpToNext } from "./meta";

export function gainXp(m: { id: number; level: number; xp: number }, amount: number) {
  let { level } = m;
  let xp = m.xp + amount;
  while (level < MAX_LEVEL && xp >= xpToNext(level)) {
    xp -= xpToNext(level);
    level++;
  }
  return { id: m.id, level, xp: level >= MAX_LEVEL ? 0 : xp };
}
