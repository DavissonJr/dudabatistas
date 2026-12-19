"use client";

import { useState } from "react";

/* eslint-disable @next/next/no-img-element */

/** Mostra a miniatura e só carrega o player da Twitch quando a pessoa clica. */
export default function ClipPlayer({ slug, title, thumbnail, seconds }: { slug: string; title: string; thumbnail: string; seconds: number }) {
  // o player exige o domínio da página que está mostrando o clipe
  const [host, setHost] = useState<string | null>(null);
  return (
    <div className="clip-player">
      {host ? (
        <iframe
          src={`https://clips.twitch.tv/embed?clip=${encodeURIComponent(slug)}&parent=${host}&autoplay=true`}
          title={title}
          allow="autoplay; fullscreen"
          allowFullScreen
        />
      ) : (
        <button type="button" onClick={() => setHost(location.hostname)} aria-label={`Assistir ${title}`}>
          <img src={thumbnail} alt="" loading="lazy" />
          <span className="clip-play" aria-hidden="true">▶</span>
          <span className="clip-time">{seconds}s</span>
        </button>
      )}
    </div>
  );
}
