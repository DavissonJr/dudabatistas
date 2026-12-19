import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { db } from "./db";
import { channelLogin } from "./env";
import { species } from "./pokemon/dex";
import { RARITIES, artUrl } from "./pokemon/meta";

/* eslint-disable @next/next/no-img-element */

// Card "Capturei um Rayquaza na live da Duda". O desenho segue a overlay da live.

export interface ShareData {
  id: number;
  speciesId: number;
  name: string;
  level: number;
  rarity: number;
  shiny: boolean;
  owner: string;
  /** falso quando a pessoa comprou, trocou ou é o inicial dela */
  caught: boolean;
}

export async function getShare(id: number): Promise<ShareData | null> {
  if (!Number.isInteger(id) || id < 1 || id > 2_000_000_000) return null;
  const sql = await db();
  const [r] = await sql`
    SELECT m.id, m.species_id, m.level, m.shiny, m.caught_by = m.owner_id AS caught, p.display_name
    FROM pokemon m JOIN players p ON p.twitch_id = m.owner_id WHERE m.id = ${id} AND NOT p.blocked`;
  if (!r) return null;
  const s = species(r.species_id);
  return {
    id: r.id, speciesId: s.id, name: s.name, level: r.level, rarity: s.rarity, shiny: r.shiny, owner: r.display_name, caught: r.caught === true,
  };
}

export const shareTitle = (d: Pick<ShareData, "caught" | "name" | "shiny">) =>
  `${d.caught ? "Capturei um" : "Meu"} ${d.name}${d.shiny ? " shiny" : ""} na live da Duda`;

/** Muda quando o pokémon evolui, sobe de nível ou troca de dono: a imagem antiga pode ficar guardada. */
export const shareVersion = (d: ShareData) => `${d.speciesId}-${d.level}-${d.caught ? 1 : 0}-${encodeURIComponent(d.owner)}`;

export const CARD_SIZES = { story: [1080, 1920], post: [1080, 1080], og: [1200, 630] } as const;
export type CardFormat = keyof typeof CARD_SIZES;

const root = process.cwd();
let assets: Promise<{ display: Buffer; body: Buffer; doodles: string }> | null = null;
const loadAssets = () =>
  (assets ??= Promise.all([
    readFile(join(root, "assets/fonts/Baloo2-ExtraBold.ttf")),
    readFile(join(root, "assets/fonts/Nunito-ExtraBold.ttf")),
    readFile(join(root, "public/home/doodles.svg")),
  ])
    .then(([display, body, svg]) => ({ display, body, doodles: `data:image/svg+xml;base64,${svg.toString("base64")}` }))
    .catch((err) => {
      assets = null;
      throw err;
    }));

async function loadArt(d: ShareData): Promise<string> {
  const res = await fetch(artUrl(d.speciesId, d.shiny), { cache: "force-cache", signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`Arte do pokémon indisponível (${res.status})`);
  return `data:image/png;base64,${Buffer.from(await res.arrayBuffer()).toString("base64")}`;
}

/** Raios atrás do pokémon, desenhados em SVG porque o gerador de imagem não tem gradiente cônico. */
function rays(color: string): string {
  const wedges = Array.from({ length: 20 }, (_, i) => {
    const a = (i * Math.PI) / 10;
    const b = a + Math.PI / 22;
    const pt = (t: number) => `${(500 + 500 * Math.cos(t)).toFixed(1)} ${(500 + 500 * Math.sin(t)).toFixed(1)}`;
    return `<path d="M500 500L${pt(a)}L${pt(b)}z"/>`;
  }).join("");
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000"><defs><radialGradient id="g" gradientUnits="userSpaceOnUse" cx="500" cy="500" r="500">` +
    `<stop offset="0" stop-color="${color}" stop-opacity=".75"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient></defs>` +
    `<g fill="url(#g)">${wedges}</g></svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}

/** Faixa inclinada, também em SVG: o gerador corta as pontas de um bloco girado. */
function band(width: number, height: number, top: number, h: number, color: string): string {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><defs><linearGradient id="g">` +
    `<stop offset="0" stop-color="#4b1d80"/><stop offset=".5" stop-color="#7a2bb0"/><stop offset="1" stop-color="#3a1763"/></linearGradient></defs>` +
    `<g transform="rotate(-3 ${width / 2} ${top + h / 2})"><rect x="-200" y="${top}" width="${width + 400}" height="${h}" fill="${color}"/>` +
    `<rect x="-200" y="${top + 12}" width="${width + 400}" height="${h - 24}" fill="url(#g)"/></g></svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}

const fit = (name: string, max: number, width: number) => Math.min(max, Math.floor(width / (name.length * 0.57)));

export async function renderCard(d: ShareData, format: CardFormat): Promise<ImageResponse> {
  const [{ display, body, doodles }, art] = await Promise.all([loadAssets(), loadArt(d)]);
  const [width, height] = CARD_SIZES[format];
  const color = RARITIES[d.rarity].color;
  const wide = format === "og";
  // posições de cada formato; no story, o topo e o rodapé ficam livres para os botões do Instagram
  const at = {
    story: { band: 660, bandH: 560, art: 900, artX: 90, artY: 500, text: 250, foot: 1480, name: 210, small: 76 },
    post: { band: 330, bandH: 400, art: 640, artX: 220, artY: 250, text: 44, foot: 922, name: 150, small: 48 },
    og: { band: 40, bandH: 550, art: 560, artX: 10, artY: 35, text: 130, foot: 0, name: 130, small: 46 },
  }[format];
  const glow = at.art * 1.5;
  const textWidth = wide ? 590 : 980;

  const tag = (
    <div style={{ display: "flex", background: color, color: "#23093c", borderRadius: 16, padding: "10px 26px 4px", fontFamily: "Baloo", fontSize: at.small * 0.66 }}>
      {`${RARITIES[d.rarity].label}${d.shiny ? " shiny" : ""} · nível ${d.level}`}
    </div>
  );
  const footer = (
    <div style={{ display: "flex", flexDirection: "column", alignItems: wide ? "flex-start" : "center" }}>
      <div style={{ display: "flex", fontFamily: "Baloo", fontSize: fit(`@${d.owner}`, at.small, textWidth), lineHeight: 1.15 }}>{`@${d.owner}`}</div>
      <div style={{ display: "flex", fontSize: at.small * 0.62, color: "#ffb3e0" }}>{`twitch.tv/${channelLogin()}`}</div>
    </div>
  );
  const headline = (
    <div style={{ display: "flex", flexDirection: "column", alignItems: wide ? "flex-start" : "center" }}>
      <div style={{ display: "flex", fontFamily: "Baloo", fontSize: at.small, lineHeight: 1.1 }}>{d.caught ? "Capturei um" : "Meu"}</div>
      <div style={{ display: "flex", fontFamily: "Baloo", fontSize: fit(d.name, at.name, textWidth), lineHeight: 1.05, color, letterSpacing: -2 }}>{d.name}</div>
      <div style={{ display: "flex", fontFamily: "Baloo", fontSize: at.small, lineHeight: 1.1 }}>na live da Duda</div>
    </div>
  );

  return new ImageResponse(
    (
      <div style={{ width, height, display: "flex", position: "relative", overflow: "hidden", color: "#fff", fontFamily: "Nunito", backgroundImage: "linear-gradient(180deg, #12061f 0%, #2c1150 55%, #4a2280 100%)" }}>
        <div style={{ position: "absolute", left: 0, top: 0, width, height, display: "flex", backgroundImage: `url(${doodles})`, backgroundSize: "240px 240px" }} />
        <img src={band(width, height, at.band, at.bandH, color)} width={width} height={height} alt="" style={{ position: "absolute", left: 0, top: 0 }} />
        <img src={rays(color)} width={glow} height={glow} alt="" style={{ position: "absolute", left: at.artX + at.art / 2 - glow / 2, top: at.artY + at.art / 2 - glow / 2 }} />
        <img src={art} width={at.art} height={at.art} alt="" style={{ position: "absolute", left: at.artX, top: at.artY }} />
        {wide ? (
          <div style={{ position: "absolute", left: 590, top: 0, width: 600, height, display: "flex", flexDirection: "column", alignItems: "flex-start", justifyContent: "center" }}>
            {tag}
            <div style={{ display: "flex", margin: "14px 0 20px" }}>{headline}</div>
            {footer}
          </div>
        ) : (
          <div style={{ position: "absolute", left: 0, top: 0, width, height, display: "flex" }}>
            <div style={{ position: "absolute", left: 0, top: at.text, width, display: "flex", flexDirection: "column", alignItems: "center" }}>{headline}</div>
            <div style={{ position: "absolute", left: 0, top: at.foot - at.small * 1.5, width, display: "flex", justifyContent: "center" }}>{tag}</div>
            <div style={{ position: "absolute", left: 0, top: at.foot, width, display: "flex", justifyContent: "center" }}>{footer}</div>
          </div>
        )}
      </div>
    ),
    {
      width,
      height,
      fonts: [
        { name: "Baloo", data: display, weight: 800, style: "normal" },
        { name: "Nunito", data: body, weight: 800, style: "normal" },
      ],
      headers: { "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800" },
    },
  );
}
