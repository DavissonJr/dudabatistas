"use client";

import { useEffect, useState } from "react";
import { api } from "@/components/api";

export interface PublicState {
  live: boolean;
  viewers: number | null;
  sub: string | null;
  follower: string | null;
  donate: string | null;
  donateInfo: string | null;
}

/** Estado da live, renovado a cada 30 segundos enquanto a página está visível. */
function usePublicState(initial: PublicState): PublicState {
  const [state, setState] = useState(initial);
  useEffect(() => {
    const load = () => {
      if (!document.hidden) api<PublicState>("/api/public/state").then(setState).catch(() => {});
    };
    const t = setInterval(load, 30_000);
    return () => clearInterval(t);
  }, []);
  return state;
}

export function HomeHeadline({ initial }: { initial: PublicState }) {
  const s = usePublicState(initial);
  return (
    <div className="h-live">
      <i aria-hidden="true" />{" "}
      {s.live ? `Ao vivo agora${s.viewers ? `, com ${s.viewers} assistindo` : ""}` : "Lives todos os dias"}
    </div>
  );
}

export function HomePills({ initial }: { initial: PublicState }) {
  const s = usePublicState(initial);
  return (
    <>
      <div className="h-pills">
        <div className="h-pill"><i aria-hidden="true" /><span>Último sub: <b>{s.sub ?? "—"}</b></span></div>
        <div className="h-pill"><i aria-hidden="true" /><span>Último seguidor: <b>{s.follower ?? "—"}</b></span></div>
        <div className="h-pill don">
          <i aria-hidden="true" />
          <span>Último donate: <b>{s.donate ?? "—"}{s.donate && s.donateInfo && <small> · {s.donateInfo}</small>}</b></span>
        </div>
      </div>
      <p className="h-note">Atualiza sozinho a cada 30 segundos.</p>
    </>
  );
}
