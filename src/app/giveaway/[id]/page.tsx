import { notFound, redirect } from "next/navigation";
import AppHeader from "@/components/AppHeader";
import GiveawayRoom from "./GiveawayRoom";
import { getCurrentUser, getOwnedGiveaway } from "@/lib/auth";

export default async function GiveawayPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ warning?: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/");
  const { id } = await params;
  const g = await getOwnedGiveaway(user, Number(id));
  if (!g) notFound();
  const { warning } = await searchParams;

  return (
    <>
      <AppHeader user={user} />
      <GiveawayRoom id={g.id} channel={user.login} ownerId={user.twitch_id} initialWarning={warning ?? null} />
    </>
  );
}
