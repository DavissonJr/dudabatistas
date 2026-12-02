import "server-only";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { env } from "./env";

export const SESSION_COOKIE = "sd_session";
export const STATE_COOKIE = "sd_oauth_state";
const MAX_AGE = 60 * 60 * 24 * 30; // 30 dias

export interface Session {
  uid: string;
  login: string;
}

function key() {
  return new TextEncoder().encode(env("SESSION_SECRET"));
}

export const sessionCookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
  maxAge: MAX_AGE,
};

export async function signSession(s: Session): Promise<string> {
  return new SignJWT({ login: s.login })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(s.uid)
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE}s`)
    .sign(key());
}

export async function readSession(): Promise<Session | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key());
    if (!payload.sub) return null;
    return { uid: payload.sub, login: String(payload.login ?? "") };
  } catch {
    return null;
  }
}
