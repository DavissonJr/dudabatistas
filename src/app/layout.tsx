import type { Metadata, Viewport } from "next";
import { Fredoka, Nunito } from "next/font/google";
import Pokeball from "@/components/Pokeball";
import "./globals.css";

const display = Fredoka({ subsets: ["latin"], weight: ["500", "600", "700"], variable: "--font-display" });
const body = Nunito({ subsets: ["latin"], weight: ["400", "600", "700", "800"], variable: "--font-body" });

export const metadata: Metadata = {
  title: "Sorteios da Duda 💜",
  description: "Sorteios da live da dudabatistas — subs participam automaticamente!",
};

export const viewport: Viewport = { themeColor: "#140a26" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" className={`${display.variable} ${body.variable}`}>
      <body>
        <div className="bg-deco" aria-hidden="true">
          <Pokeball size={180} className="deco d1" />
          <Pokeball size={90} className="deco d2" variant="gold" />
          <Pokeball size={130} className="deco d3" />
          <Pokeball size={70} className="deco d4" variant="classic" />
          <span className="sparkle s1">✦</span>
          <span className="sparkle s2">✦</span>
          <span className="sparkle s3">✧</span>
          <span className="sparkle s4">✦</span>
        </div>
        {children}
      </body>
    </html>
  );
}
