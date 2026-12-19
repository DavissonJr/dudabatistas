"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type Res<T> = { ok: true; message?: string; data?: T } | { ok: false; error: string };

/** Roda uma ação do servidor, trava os botões enquanto isso e mostra o resultado num aviso. */
export function useAct() {
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<{ text: string; kind: "success" | "error"; n: number } | null>(null);

  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    if (el.matches(":popover-open")) el.hidePopover();
    if (!toast) return;
    el.showPopover(); // reabrir põe o aviso acima de qualquer janela aberta depois dele
    const t = setTimeout(() => setToast(null), toast.kind === "error" ? 7000 : 4000);
    return () => clearTimeout(t);
  }, [toast]);

  const run = useCallback(async <T,>(fn: () => Promise<Res<T>>): Promise<Res<T>> => {
    setBusy(true);
    let r: Res<T>;
    try {
      r = await fn();
    } catch {
      r = { ok: false, error: "Sem conexão com o servidor. Tente de novo." };
    }
    setBusy(false);
    if (!r.ok) setToast({ text: r.error, kind: "error", n: Date.now() });
    else if (r.message) setToast({ text: r.message, kind: "success", n: Date.now() });
    return r;
  }, []);

  const toastNode = (
    <div ref={box} popover="manual" className="toasts" role="status" aria-live="polite">
      {toast && <div key={toast.n} className={`toast toast-${toast.kind}`}>{toast.text}</div>}
    </div>
  );
  return { run, busy, toast: toastNode };
}
