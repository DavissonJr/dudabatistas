import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { db } from "@/lib/db";
import { baseUrl, isLoginAllowed } from "@/lib/env";
import { SESSION_COOKIE, STATE_COOKIE, sessionCookieOptions, signSession } from "@/lib/session";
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
    if (!isLoginAllowed(me.login)) return fail("not_allowed");

    const sql = await db();
    const expiresAt = new Date(Date.now() + tokens.expires_in * 1000).toISOString();
    await sql`
      INSERT INTO users (twitch_id, login, display_name, profile_image, access_token, refresh_token, expires_at, scopes)
      VALUES (${me.id}, ${me.login}, ${me.display_name}, ${me.profile_image_url}, ${tokens.access_token},
              ${tokens.refresh_token}, ${expiresAt}, ${(tokens.scope ?? []).join(" ")})
      ON CONFLICT (twitch_id) DO UPDATE SET
        login = EXCLUDED.login, display_name = EXCLUDED.display_name, profile_image = EXCLUDED.profile_image,
        access_token = EXCLUDED.access_token, refresh_token = EXCLUDED.refresh_token,
        expires_at = EXCLUDED.expires_at, scopes = EXCLUDED.scopes, updated_at = now()`;

    const token = await signSession({ uid: me.id, login: me.login });
    const res = NextResponse.redirect(`${base}/dashboard`);
    res.cookies.set(SESSION_COOKIE, token, sessionCookieOptions);
    res.cookies.delete(STATE_COOKIE);
    return res;
  } catch (err) {
    console.error("[auth/callback]", err);
    return fail("oauth");
  }
}
