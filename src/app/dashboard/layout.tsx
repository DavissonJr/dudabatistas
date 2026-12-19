import type { Metadata } from "next";
import AppHeader from "@/components/AppHeader";
import { requireAdmin } from "@/lib/auth";

export const metadata: Metadata = { title: "Painel" };

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const user = await requireAdmin();
  return (
    <>
      <AppHeader user={user} />
      {children}
    </>
  );
}
