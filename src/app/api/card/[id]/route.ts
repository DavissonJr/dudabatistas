import { jsonError } from "@/lib/auth";
import { CARD_SIZES, getShare, renderCard, type CardFormat } from "@/lib/card";

/** Imagem do card: ?f=story (1080×1920), post (1080×1080) ou og (prévia de link). */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const f = new URL(req.url).searchParams.get("f") ?? "story";
  if (!Object.hasOwn(CARD_SIZES, f)) return jsonError("Formato inválido", 400);
  try {
    const d = await getShare(Number((await params).id));
    if (!d) return jsonError("Pokémon não encontrado", 404);
    return await renderCard(d, f as CardFormat);
  } catch (err) {
    console.error("[card]", err);
    return jsonError("Não consegui montar o card agora. Tente de novo.", 503);
  }
}
