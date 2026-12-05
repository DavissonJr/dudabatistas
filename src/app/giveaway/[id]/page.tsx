import { notFound, redirect } from "next/navigation";
import AppHeader from "@/components/AppHeader";
import GiveawayRoom from "./GiveawayRoom";
import { getCurrentUser, getOwnedGiveaway } from "@/lib/auth";
import { CHATTERS_SCOPE, hasScope } from "@/lib/twitch";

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
      <GiveawayRoom
        id={g.id}
        channel={user.login}
        ownerId={user.twitch_id}
        canReadViewers={hasScope(user, CHATTERS_SCOPE)}
        initialWarning={warning ?? null}
      />
    </>
  );
}
