import { NextResponse } from "next/server";
import { baseUrl } from "@/lib/env";
import { STATE_COOKIE } from "@/lib/session";
import { TWITCH_SCOPES, authorizeUrl } from "@/lib/twitch";

/**
 * /api/auth/login             → painel (pede as permissões do canal)
 * /api/auth/login?como=viewer → viewer (só confirma quem é, sem permissão nenhuma)
 */
export async function GET(req: Request) {
  const viewer = new URL(req.url).searchParams.get("como") === "viewer";
  const state = `${crypto.randomUUID()}.${viewer ? "viewer" : "painel"}`;
  const redirectUri = `${baseUrl(req)}/api/auth/callback`;
  const res = NextResponse.redirect(authorizeUrl(redirectUri, state, viewer ? [] : TWITCH_SCOPES));
  res.cookies.set(STATE_COOKIE, state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 600,
  });
  return res;
}
