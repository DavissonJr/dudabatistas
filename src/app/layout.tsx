import type { Metadata, Viewport } from "next";
import { Baloo_2, Nunito } from "next/font/google";
import "./globals.css";
import "./platform.css";

const display = Baloo_2({ subsets: ["latin"], weight: ["600", "800"], variable: "--font-display" });
const body = Nunito({ subsets: ["latin"], weight: ["400", "600", "700", "800"], variable: "--font-body" });

export const metadata: Metadata = {
  title: { default: "Duda Batista · Lives de PXG na Twitch", template: "%s · Duda Batista" },
  description:
    "Plataforma da live da Duda Batista: junte pontos assistindo, capture pokémon no chat, troque no mercado e resgate prêmios na loja.",
};

export const viewport: Viewport = { themeColor: "#0a0412" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" className={`${display.variable} ${body.variable}`}>
      <body>{children}</body>
    </html>
  );
}
