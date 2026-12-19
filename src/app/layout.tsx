import type { Metadata, Viewport } from "next";
import { Nunito } from "next/font/google";
import "./globals.css";
import "./platform.css";

const body = Nunito({ subsets: ["latin"], weight: ["400", "600", "700", "800"], variable: "--font-body" });

export const metadata: Metadata = {
  title: { default: "Duda Batista · Lives de PXG na Twitch", template: "%s · Duda Batista" },
  description:
    "Plataforma da live da Duda Batista: junte pontos assistindo, capture pokémon no chat, troque no mercado e resgate prêmios na loja.",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#e6d8f9" },
    { media: "(prefers-color-scheme: dark)", color: "#160c28" },
  ],
};

// roda antes da primeira pintura para a página não piscar no tema errado
const THEME = `(function(){var t;try{t=localStorage.getItem("tema")}catch(e){}if(t!=="dark"&&t!=="light")t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";document.documentElement.dataset.theme=t})()`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" className={body.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
