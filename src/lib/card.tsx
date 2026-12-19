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
export const shareVersion = (d: ShareData) => `v2-${d.speciesId}-${d.level}-${d.caught ? 1 : 0}-${encodeURIComponent(d.owner)}`;

export const CARD_SIZES = { story: [1080, 1920], post: [1080, 1080], og: [1200, 630] } as const;
export type CardFormat = keyof typeof CARD_SIZES;

const root = process.cwd();
const SKY_RATIO = 1600 / 960;
let assets: Promise<{ body: Buffer; sky: string }> | null = null;
const loadAssets = () =>
  (assets ??= Promise.all([readFile(join(root, "assets/fonts/Nunito-ExtraBold.ttf")), readFile(join(root, "public/home/sky.jpg"))])
    .then(([body, sky]) => ({ body, sky: `data:image/jpeg;base64,${sky.toString("base64")}` }))
    .catch((err) => {
      assets = null;
      throw err;
    }));

async function loadArt(d: ShareData): Promise<string> {
  const res = await fetch(artUrl(d.speciesId, d.shiny), { cache: "force-cache", signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`Arte do pokémon indisponível (${res.status})`);
  return `data:image/png;base64,${Buffer.from(await res.arrayBuffer()).toString("base64")}`;
}

const uri = (svg: string) => `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;

/** Corrente reta, com os mesmos elos de public/home/chain.svg. */
function links(x: number, bottom: number, k: number): string {
  const n = Math.ceil(bottom / (19 * k)) + 1;
  const link = (i: number) => {
    const w = i % 2 ? 5 : 11;
    const r = (s: number, c: string) => `<rect x="${-w / 2}" y="-14" width="${w}" height="28" rx="${w / 2}" fill="none" stroke="${c}" stroke-width="${s}"/>`;
    return `<g transform="translate(${x} ${bottom - i * 19 * k}) scale(${k})">${r(5.4, "#7f7a9c")}${r(3.4, "#e9e6f6")}</g>`;
  };
  const all = Array.from({ length: n }, (_, i) => i);
  return [...all.filter((i) => i % 2 === 0), ...all.filter((i) => i % 2)].map(link).join("");
}

const star = (x: number, y: number, r: number) =>
  `<g transform="translate(${x} ${y}) scale(${r})"><circle r="1" fill="url(#s)"/><path fill="#fff" d="M0-1.3Q.08-.08 1.300 0 .08.08 0 1.300-.08.08-1.300 0-.08-.08 0-1.300"/></g>`;

interface Frame { x: number; y: number; w: number; h: number; r: number; chains: [number, number] }

/** Plaquinha pendurada por correntes, com a lua atrás do pokémon: o mesmo desenho da overlay. */
function scene(width: number, height: number, f: Frame, moon: { cx: number; cy: number; r: number }): string {
  const b = 18;
  const { cx, cy, r } = moon;
  return uri(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><defs>` +
      `<linearGradient id="rim" x2="1" y2=".12"><stop stop-color="#9d89c5"/><stop offset=".13" stop-color="#f6e3f8"/><stop offset=".24" stop-color="#b9a4db"/><stop offset=".4" stop-color="#a08bc8"/><stop offset=".52" stop-color="#e9d6f3"/><stop offset=".63" stop-color="#a692cd"/><stop offset=".78" stop-color="#f9e9fb"/><stop offset="1" stop-color="#9d89c5"/></linearGradient>` +
      `<linearGradient id="in" x2=".6" y2="1"><stop stop-color="#fff" stop-opacity=".75"/><stop offset=".6" stop-color="#f3e6ff" stop-opacity=".45"/><stop offset="1" stop-color="#fff" stop-opacity=".7"/></linearGradient>` +
      `<linearGradient id="m" x2="0" y2="1"><stop stop-color="#fff"/><stop offset="1" stop-color="#ecd9fb"/></linearGradient>` +
      `<radialGradient id="s"><stop stop-color="#fff"/><stop offset=".4" stop-color="#e3d2ff" stop-opacity=".5"/><stop offset="1" stop-color="#e3d2ff" stop-opacity="0"/></radialGradient></defs>` +
      f.chains.map((x) => links(x, f.y, 1.5)).join("") +
      `<rect x="${f.x + 4}" y="${f.y + 16}" width="${f.w - 8}" height="${f.h}" rx="${f.r}" fill="#5a3a8c" opacity=".22"/>` +
      `<rect x="${f.x + b / 2}" y="${f.y + b / 2}" width="${f.w - b}" height="${f.h - b}" rx="${f.r - b / 2}" fill="#e2d2f7" stroke="#8b76b8" stroke-width="${b + 4}"/>` +
      `<rect x="${f.x + b / 2}" y="${f.y + b / 2}" width="${f.w - b}" height="${f.h - b}" rx="${f.r - b / 2}" fill="url(#in)" stroke="url(#rim)" stroke-width="${b}"/>` +
      `<rect x="${f.x + b + 2}" y="${f.y + b + 2}" width="${f.w - 2 * b - 4}" height="${f.h - 2 * b - 4}" rx="${f.r - b - 2}" fill="none" stroke="#fff" stroke-opacity=".85" stroke-width="4"/>` +
      // meia-lua: o círculo de fora menos um círculo um pouco deslocado
      `<path fill="url(#m)" d="M${cx + r * 0.34} ${cy - r * 0.94}A${r} ${r} 0 1 0 ${cx + r * 0.94} ${cy + r * 0.34}A${r * 0.92} ${r * 0.92} 0 1 1 ${cx + r * 0.34} ${cy - r * 0.94}"/>` +
      star(f.x + f.w - f.r * 0.5, f.y + 14, 52) + star(f.x + f.w - 16, f.y + f.r * 0.62, 22) + star(f.x + f.r * 0.3, f.y + f.h - f.r * 0.3, 44) +
      `</svg>`,
  );
}

const fit = (name: string, max: number, width: number) => Math.min(max, Math.floor(width / (name.length * 0.6)));

export async function renderCard(d: ShareData, format: CardFormat): Promise<ImageResponse> {
  const [{ body, sky }, art] = await Promise.all([loadAssets(), loadArt(d)]);
  const [width, height] = CARD_SIZES[format];
  const color = RARITIES[d.rarity].color;
  const wide = format === "og";
  // posições de cada formato; no story, o topo e o rodapé ficam livres para os botões do Instagram
  const at = {
    story: { frame: { x: 70, y: 270, w: 940, h: 1380, r: 120, chains: [250, 830] }, moon: { cx: 540, cy: 985, r: 360 }, art: 780, artX: 150, artY: 600, text: 330, tag: 1390, foot: 1478, name: 170, small: 66 },
    post: { frame: { x: 50, y: 60, w: 980, h: 970, r: 100, chains: [230, 850] }, moon: { cx: 540, cy: 575, r: 245 }, art: 540, artX: 270, artY: 310, text: 96, tag: 835, foot: 905, name: 130, small: 44 },
    og: { frame: { x: 36, y: 70, w: 1128, h: 500, r: 250, chains: [270, 930] }, moon: { cx: 325, cy: 322, r: 212 }, art: 530, artX: 60, artY: 50, text: 0, tag: 0, foot: 0, name: 110, small: 40 },
  }[format] as { frame: Frame; moon: { cx: number; cy: number; r: number }; art: number; artX: number; artY: number; text: number; tag: number; foot: number; name: number; small: number };
  const textWidth = wide ? 480 : 820;
  const side = wide ? "flex-start" : "center";

  const tag = (
    <div style={{ display: "flex", background: color, color: "#fff", border: "4px solid #fff", borderRadius: 99, padding: "4px 28px 6px", fontSize: at.small * 0.62 }}>
      {`${RARITIES[d.rarity].label}${d.shiny ? " shiny" : ""} · nível ${d.level}`}
    </div>
  );
  const footer = (
    <div style={{ display: "flex", flexDirection: "column", alignItems: side }}>
      <div style={{ display: "flex", fontSize: fit(`@${d.owner}`, at.small * 0.9, textWidth), lineHeight: 1.15 }}>{`@${d.owner}`}</div>
      <div style={{ display: "flex", fontSize: at.small * 0.58, color: "#a32a6e" }}>{`twitch.tv/${channelLogin()}`}</div>
    </div>
  );
  const headline = (
    <div style={{ display: "flex", flexDirection: "column", alignItems: side }}>
      <div style={{ display: "flex", fontSize: at.small, lineHeight: 1.1 }}>{d.caught ? "Capturei um" : "Meu"}</div>
      <div style={{ display: "flex", fontSize: fit(d.name, at.name, textWidth), lineHeight: 1.1, color: "#4b2c70", letterSpacing: -2 }}>{d.name}</div>
      <div style={{ display: "flex", fontSize: at.small, lineHeight: 1.1 }}>na live da Duda</div>
    </div>
  );

  return new ImageResponse(
    (
      <div style={{ width, height, display: "flex", position: "relative", overflow: "hidden", color: "#5a3a7c", fontFamily: "Nunito", background: "#d9c9f5" }}>
        <img src={sky} width={Math.max(width, height * SKY_RATIO)} height={Math.max(height, width / SKY_RATIO)} alt="" style={{ position: "absolute", left: 0, top: 0 }} />
        <img src={scene(width, height, at.frame, at.moon)} width={width} height={height} alt="" style={{ position: "absolute", left: 0, top: 0 }} />
        <img src={art} width={at.art} height={at.art} alt="" style={{ position: "absolute", left: at.artX, top: at.artY }} />
        {wide ? (
          <div style={{ position: "absolute", left: 630, top: 70, width: 480, height: 500, display: "flex", flexDirection: "column", alignItems: "flex-start", justifyContent: "center" }}>
            {tag}
            <div style={{ display: "flex", margin: "12px 0 14px" }}>{headline}</div>
            {footer}
          </div>
        ) : (
          <div style={{ position: "absolute", left: 0, top: 0, width, height, display: "flex" }}>
            <div style={{ position: "absolute", left: 0, top: at.text, width, display: "flex", flexDirection: "column", alignItems: "center" }}>{headline}</div>
            <div style={{ position: "absolute", left: 0, top: at.tag, width, display: "flex", justifyContent: "center" }}>{tag}</div>
            <div style={{ position: "absolute", left: 0, top: at.foot, width, display: "flex", justifyContent: "center" }}>{footer}</div>
          </div>
        )}
      </div>
    ),
    {
      width,
      height,
      fonts: [{ name: "Nunito", data: body, weight: 800, style: "normal" }],
      headers: { "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800" },
    },
  );
}
