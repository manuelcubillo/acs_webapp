import type { Viewport } from "next";
import { Footer } from "@/components/layout/Footer";
import { Header } from "@/proposal2/components/Header";
import { gabarito, onest } from "@/proposal2/fonts";
import { cn } from "@/lib/cn";

export const viewport: Viewport = { themeColor: "#12c4f2" };

/** `data-design` swaps the design tokens; see globals.css. */
export default function SecondProposalLayout({ children }: { children: React.ReactNode }) {
  return (
    <div data-design="2" className={cn(gabarito.variable, onest.variable, "bg-white font-sans text-ink")}>
      <Header />
      <main id="contenido">{children}</main>
      <Footer />
    </div>
  );
}
