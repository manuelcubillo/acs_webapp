import Link from "next/link";
import { Brand } from "./Brand";
import { BUTTON_BASE, BUTTON_VARIANTS } from "@/components/ui/ButtonLink";
import { Container } from "@/components/ui/Container";
import { ANCHORS, ROUTES, sectionHref } from "@/config/site";
import { CTA, NAV } from "@/content/home";
import { cn } from "@/lib/cn";

const LINKS = [
  { anchor: ANCHORS.pool, label: NAV.pool },
  { anchor: ANCHORS.steps, label: NAV.steps },
  { anchor: ANCHORS.features, label: NAV.features },
  { anchor: ANCHORS.faq, label: NAV.faq },
];

/** Stays on top so the demo button is always at hand. The section links are
    hidden on phones, where the page itself is the menu. */
export function Header() {
  return (
    <header className="sticky top-0 z-20 border-b border-tile-line bg-white">
      <a
        href="#contenido"
        className="sr-only focus:not-sr-only focus:absolute focus:z-30 focus:bg-white focus:p-4"
      >
        {NAV.skip}
      </a>
      <Container className="flex h-18 items-center justify-between gap-6">
        <Link href={ROUTES.home}>
          <Brand />
        </Link>
        <nav aria-label={NAV.label} className="flex items-center gap-7 font-medium">
          {LINKS.map(({ anchor, label }) => (
            <a
              key={anchor}
              href={sectionHref(anchor)}
              className="underline-offset-8 hover:underline max-lg:hidden"
            >
              {label}
            </a>
          ))}
          <a
            href={sectionHref(ANCHORS.demo)}
            className={cn(BUTTON_BASE, BUTTON_VARIANTS.primary, "min-h-11 px-4 py-2 text-base")}
          >
            {CTA.demo}
          </a>
        </nav>
      </Container>
    </header>
  );
}
