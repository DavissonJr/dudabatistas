import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Overlay from "./Overlay";
import { channelLogin } from "@/lib/env";
import { isOverlayKey } from "@/lib/overlay";
import "./overlay.css";

export const metadata: Metadata = { title: "Overlay", robots: { index: false }, referrer: "no-referrer" };

// fundo transparente só aqui: o CSS do site pinta a página inteira
const CLEAR = `html,body{background:transparent!important;color-scheme:normal!important;overflow:hidden!important}body::before,body::after{display:none!important}`;

/** Fonte de navegador do OBS. Sem login: a chave no link é o que dá acesso. */
export default async function OverlayPage({ searchParams }: { searchParams: Promise<{ k?: string | string[] }> }) {
  const { k } = await searchParams;
  if (typeof k !== "string" || !(await isOverlayKey(k))) notFound();
  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: CLEAR }} />
      <Overlay channel={channelLogin()} overlayKey={k} />
    </>
  );
}
