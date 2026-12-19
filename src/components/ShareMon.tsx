"use client";

import { useEffect, useState } from "react";
import Dialog from "./Dialog";
import { useAct } from "./useAct";

/* eslint-disable @next/next/no-img-element */

const FORMATS = { story: "Story", post: "Quadrado" } as const;
type Format = keyof typeof FORMATS;

/** Botão que abre o card "Capturei um ... na live da Duda" para baixar ou compartilhar. */
export default function ShareMon({ id, name, icon = false }: { id: number; name: string; icon?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {icon ? (
        <button type="button" className="icon-btn mon-share" onClick={() => setOpen(true)} aria-label={`Compartilhar ${name}`} title="Compartilhar">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 15V3M7.5 7.5 12 3l4.5 4.500M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" />
          </svg>
        </button>
      ) : (
        <button type="button" className="btn btn-secondary" onClick={() => setOpen(true)}>Compartilhar</button>
      )}
      {open && <ShareDialog id={id} name={name} onClose={() => setOpen(false)} />}
    </>
  );
}

function ShareDialog({ id, name, onClose }: { id: number; name: string; onClose: () => void }) {
  const { run, busy, toast } = useAct();
  const [format, setFormat] = useState<Format>("story");
  const [files, setFiles] = useState<Partial<Record<Format, { file: File; url: string }>>>({});
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const card = files[format];

  // a imagem é baixada antes do clique: o celular só abre o menu de compartilhar logo depois do toque
  useEffect(() => {
    if (card) return;
    const ctl = new AbortController();
    setFailed(false);
    fetch(`/api/card/${id}?f=${format}`, { signal: ctl.signal, cache: attempt ? "reload" : "no-cache" })
      .then(async (r) => {
        if (!r.ok) throw new Error();
        const blob = await r.blob();
        const file = new File([blob], `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-live-da-duda-${format}.png`, { type: "image/png" });
        setFiles((f) => ({ ...f, [format]: { file, url: URL.createObjectURL(blob) } }));
      })
      .catch(() => {
        if (!ctl.signal.aborted) setFailed(true);
      });
    return () => ctl.abort();
  }, [id, name, format, card, attempt]);

  const link = `${location.origin}/captura/${id}`;
  const text = `Olha meu ${name} na live da Duda!`;
  const canShare = !!card && !!navigator.canShare?.({ files: [card.file] });

  const share = async () => {
    try {
      await navigator.share({ files: [card!.file], text: `${text} ${link}` });
    } catch (err) {
      // fechar o menu sem escolher nada não é erro
      if ((err as Error).name !== "AbortError") return { ok: false as const, error: "Não consegui abrir o menu. Baixe a imagem e envie por lá." };
    }
    return { ok: true as const };
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      return { ok: true as const, message: "Link copiado." };
    } catch {
      return { ok: false as const, error: "O navegador não deixou copiar." };
    }
  };

  return (
    <Dialog title={`Compartilhar ${name}`} onClose={onClose} wide>
      <div className="share">
        <div className={`share-preview is-${format}`}>
          {card ? (
            <img src={card.url} alt={`Card de ${name} na live da Duda`} />
          ) : failed ? (
            <p>
              Não consegui montar o card.{" "}
              <button type="button" className="link-btn" onClick={() => setAttempt((n) => n + 1)}>Tentar de novo</button>
            </p>
          ) : (
            <p className="muted" role="status">Montando o card…</p>
          )}
        </div>
        <div className="share-side">
          <div className="btn-row" role="group" aria-label="Formato do card">
            {(Object.keys(FORMATS) as Format[]).map((f) => (
              <button key={f} type="button" className={`btn btn-sm ${f === format ? "btn-secondary" : "btn-ghost"}`} aria-pressed={f === format} onClick={() => setFormat(f)}>
                {FORMATS[f]}
              </button>
            ))}
          </div>
          {canShare && <button type="button" className="btn btn-primary" disabled={busy} onClick={() => run(share)}>Compartilhar imagem</button>}
          {card ? (
            <a className={`btn ${canShare ? "btn-secondary" : "btn-primary"}`} href={card.url} download={card.file.name}>Baixar imagem</a>
          ) : (
            <button type="button" className="btn btn-primary" disabled>Baixar imagem</button>
          )}
          <a className="btn btn-secondary" href={`https://wa.me/?text=${encodeURIComponent(`${text} ${link}`)}`} target="_blank" rel="noopener">Mandar link no WhatsApp</a>
          <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => run(copy)}>Copiar link</button>
          <p className="muted small">No story do Instagram, baixe a imagem e publique pelo app. O link mostra o card e leva para a live.</p>
        </div>
      </div>
      {toast}
    </Dialog>
  );
}
