import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { cache } from "react";
import ShareMon from "@/components/ShareMon";
import { Rarity, Sprite, Types } from "@/components/Mon";
import { getShare, shareTitle, shareVersion } from "@/lib/card";
import { db } from "@/lib/db";
import { channelLogin } from "@/lib/env";
import { getChannel, getPlayer } from "@/lib/player";
import { species } from "@/lib/pokemon/dex";

type Props = { params: Promise<{ id: string }> };

const load = cache(async (id: string) => getShare(Number(id)));

async function siteUrl(): Promise<string> {
  const fromEnv = process.env.APP_URL?.trim().replace(/\/+$/, "");
  if (fromEnv) return fromEnv;
  const h = await headers();
  return `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const d = await load((await params).id);
  if (!d) return { title: "Captura" };
  const base = await siteUrl();
  const title = shareTitle(d);
  const description = `@${d.owner} joga na live da Duda Batista. Assista na Twitch, capture pokémon no chat e monte o seu time.`;
  const image = { url: `${base}/api/card/${d.id}?f=og&v=${shareVersion(d)}`, width: 1200, height: 630, alt: title };
  return {
    title,
    description,
    openGraph: { title, description, url: `${base}/captura/${d.id}`, images: [image], type: "website", locale: "pt_BR" },
    twitter: { card: "summary_large_image", title, description, images: [image.url] },
  };
}

/** Página pública de quem recebe o link: mostra a captura e chama para a live. */
export default async function CapturePage({ params }: Props) {
  const d = await load((await params).id);
  if (!d) notFound();
  const [player, { settings, live }] = await Promise.all([getPlayer(), getChannel(await db())]);
  return (
    <section className="card capture">
      <Sprite id={d.speciesId} shiny={d.shiny} name={d.name} big size={340} />
      <div>
        <p className="clip-kicker">@{d.owner}</p>
        <h1>{shareTitle(d)}</h1>
        <p><Types types={species(d.speciesId).types} /> <Rarity value={d.rarity} /> · nível {d.level}</p>
        <p>
          Os pokémon aparecem no chat durante a live. Mande <b>{settings.spawn_command}</b> quando um surgir e monte o seu time.
        </p>
        <div className="btn-row">
          <a className="btn btn-twitch" href={`https://www.twitch.tv/${channelLogin()}`} target="_blank" rel="noopener">
            {live ? "Assistir à live agora" : "Ver o canal na Twitch"}
          </a>
          {player ? <Link className="btn btn-secondary" href="/pokemon">Meus pokémon</Link> : <a className="btn btn-secondary" href="/api/auth/login?como=viewer">Começar a jogar</a>}
          <ShareMon id={d.id} name={d.name} />
        </div>
      </div>
    </section>
  );
}
