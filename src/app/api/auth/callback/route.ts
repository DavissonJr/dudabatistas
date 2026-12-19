import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { db } from "@/lib/db";
import { baseUrl, isLoginAllowed } from "@/lib/env";
import { SESSION_COOKIE, STATE_COOKIE, sessionCookieOptions, signSession } from "@/lib/session";
import { registerPlayer } from "@/lib/player";
import { exchangeCode, fetchMe } from "@/lib/twitch";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const base = baseUrl(req);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const expected = (await cookies()).get(STATE_COOKIE)?.value;

  const fail = (reason: string) => {
    const r = NextResponse.redirect(`${base}/?error=${reason}`);
    r.cookies.delete(STATE_COOKIE);
    return r;
  };

  if (url.searchParams.get("error")) return fail("denied");
  if (!code || !state || !expected || state !== expected) return fail("state");

  try {
    const tokens = await exchangeCode(code, `${base}/api/auth/callback`);
    const me = await fetchMe(tokens.access_token);
    const sql = await db();
    await registerPlayer(sql, me);

    const finish = async (path: string) => {
      const res = NextResponse.redirect(`${base}${path}`);
      res.cookies.set(SESSION_COOKIE, await signSession({ uid: me.id, login: me.login }), sessionCookieOptions);
      res.cookies.delete(STATE_COOKIE);
      return res;
    };

    // viewer: só a identidade interessa, o token da Twitch é descartado
    if (!isLoginAllowed(me.login)) return finish("/jogar");
    if (state.endsWith(".viewer")) {
      const known = await sql`SELECT 1 AS ok FROM users WHERE twitch_id = ${me.id}`;
      return finish(known.length ? "/dashboard" : "/api/auth/login");
    }

    const expiresAt = new Date(Date.now() + tokens.expires_in * 1000).toISOString();
    await sql`
      INSERT INTO users (twitch_id, login, display_name, profile_image, access_token, refresh_token, expires_at, scopes)
      VALUES (${me.id}, ${me.login}, ${me.display_name}, ${me.profile_image_url}, ${tokens.access_token},
              ${tokens.refresh_token}, ${expiresAt}, ${(tokens.scope ?? []).join(" ")})
      ON CONFLICT (twitch_id) DO UPDATE SET
        login = EXCLUDED.login, display_name = EXCLUDED.display_name, profile_image = EXCLUDED.profile_image,
        access_token = EXCLUDED.access_token, refresh_token = EXCLUDED.refresh_token,
        expires_at = EXCLUDED.expires_at, scopes = EXCLUDED.scopes, updated_at = now()`;

    return finish("/dashboard");
  } catch (err) {
    console.error("[auth/callback]", err);
    return fail("oauth");
  }
}
