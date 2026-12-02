import { NextResponse } from "next/server";
import { baseUrl } from "@/lib/env";
import { SESSION_COOKIE } from "@/lib/session";

export async function POST(req: Request) {
  const res = NextResponse.redirect(`${baseUrl(req)}/`, 303);
  res.cookies.delete(SESSION_COOKIE);
  return res;
}
