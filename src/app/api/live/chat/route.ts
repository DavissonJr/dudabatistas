import { NextResponse } from "next/server";
import { canRunEngine, handleError, jsonError } from "@/lib/auth";
import { db } from "@/lib/db";
import { handleCommands, type ChatCommand } from "@/lib/live";
import type { ChatEvent } from "@/lib/chat";

const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

/** Comandos e avisos (sub, bits) que o painel ou a overlay leu no chat da Twitch. */
export async function POST(req: Request) {
  try {
    if (!(await canRunEngine(req))) return jsonError("Não autenticado", 401);
    const body = (await req.json().catch(() => ({}))) as { commands?: ChatCommand[]; events?: ChatEvent[] };

    const commands = (Array.isArray(body.commands) ? body.commands : [])
      .slice(0, 100)
      .map((c) => ({
        id: str(c.id, 80),
        userId: str(c.userId, 30),
        login: str(c.login, 40),
        displayName: str(c.displayName, 40),
        text: str(c.text, 200),
      }))
      .filter((c) => c.id && /^\d+$/.test(c.userId) && c.login);

    const sql = await db();
    for (const e of (Array.isArray(body.events) ? body.events : []).slice(0, 20)) {
      const name = str(e.name, 40);
      if (!name) continue;
      if (e.type === "sub") await sql`UPDATE channel_state SET last_sub = ${name} WHERE id = 1`;
      if (e.type === "bits") {
        await sql`UPDATE channel_state SET last_donate = ${name}, last_donate_info = ${`${Number(e.bits) || 0} bits`} WHERE id = 1`;
      }
    }
    return NextResponse.json({ log: commands.length ? await handleCommands(commands) : [] });
  } catch (err) {
    return handleError(err);
  }
}
