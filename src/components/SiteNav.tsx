"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** Links com a página atual marcada. [endereço, texto, contador opcional] */
export default function SiteNav({ links, label }: { links: [string, string, React.ReactNode?][]; label: string }) {
  const path = usePathname();
  return (
    <nav className="main-nav" aria-label={label}>
      {links.map(([href, text, extra]) => {
        const on = path === href || (href === "/dashboard" && path.startsWith("/giveaway"));
        return (
          <Link key={href} href={href} aria-current={on ? "page" : undefined}>
            {text}
            {extra}
          </Link>
        );
      })}
    </nav>
  );
}
