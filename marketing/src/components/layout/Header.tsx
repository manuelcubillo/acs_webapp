import Link from "next/link";
import { Brand } from "./Brand";
import { Container } from "@/components/ui/Container";
import { ANCHORS, ROUTES, sectionHref } from "@/config/site";
import { CTA, NAV } from "@/content/home";

const LINKS = [
  { anchor: ANCHORS.pool, label: NAV.pool },
  { anchor: ANCHORS.steps, label: NAV.steps },
  { anchor: ANCHORS.features, label: NAV.features },
  { anchor: ANCHORS.faq, label: NAV.faq },
];

/** White bar that floats over the coloured sections. The section links are
    hidden on phones, where the page itself is the menu. */
export function Header() {
  return (
    <header className="sticky top-3 z-20 -mb-18">
      <a
        href="#contenido"
        className="sr-only focus:not-sr-only focus:absolute focus:z-30 focus:bg-white focus:p-4"
      >
        {NAV.skip}
      </a>
      <Container className="max-sm:px-3">
        <div className="flex h-18 items-center justify-between gap-3 rounded-full bg-white pr-3 pl-5 shadow-[0_10px_30px_-12px] shadow-ink/40">
          <Link href={ROUTES.home} className="rounded-full">
            <Brand />
          </Link>
          <nav aria-label={NAV.label} className="flex items-center gap-7 font-semibold">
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
              className="inline-flex min-h-12 items-center rounded-full bg-ink px-4 text-base font-bold max-[22.5rem]:px-3 max-[22.5rem]:text-sm whitespace-nowrap text-white sm:px-5 transition-colors hover:bg-cobalt"
            >
              {CTA.demo}
            </a>
          </nav>
        </div>
      </Container>
    </header>
  );
}
