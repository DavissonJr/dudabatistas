import { NextResponse } from "next/server";
import { withGiveaway } from "@/lib/auth";
import { db } from "@/lib/db";
import { syncSubs } from "@/lib/giveaway";

export function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  return withGiveaway(params, async (user, g) => {
    const sql = await db();
    const count = await syncSubs(sql, user, g);
    return NextResponse.json({ count });
  });
}
