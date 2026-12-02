import { NextResponse } from "next/server";
import { baseUrl } from "@/lib/env";
import { STATE_COOKIE } from "@/lib/session";
import { authorizeUrl } from "@/lib/twitch";

export async function GET(req: Request) {
  const state = crypto.randomUUID();
  const redirectUri = `${baseUrl(req)}/api/auth/callback`;
  const res = NextResponse.redirect(authorizeUrl(redirectUri, state));
  res.cookies.set(STATE_COOKIE, state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 600,
  });
  return res;
}
