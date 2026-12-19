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

export const viewport: Viewport = { themeColor: "#e6d8f9" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" className={body.variable}>
      <body>{children}</body>
    </html>
  );
}
