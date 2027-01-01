import { Database, DatabaseBackup, KeyRound, LayoutGrid } from "lucide-react";
import { Container } from "@/components/ui/Container";
import { SectionTitle } from "@/components/ui/SectionTitle";
import { SECURITY } from "@/content/home";

/** One icon per statement, in the order of SECURITY.items. */
const ICONS = [LayoutGrid, KeyRound, Database, DatabaseBackup];

export function SecuritySection() {
  return (
    <section className="py-20 lg:pt-28 lg:pb-24">
      <Container>
        <SectionTitle>{SECURITY.title}</SectionTitle>
        <ul className="mt-10 grid gap-x-16 gap-y-8 sm:grid-cols-2">
          {SECURITY.items.map((text, index) => {
            const Icon = ICONS[index];
            return (
              <li key={text} className="flex max-w-[34rem] gap-4 text-lg">
                <Icon className="mt-0.5 size-7 shrink-0 text-water" strokeWidth={1.75} aria-hidden="true" />
                {text}
              </li>
            );
          })}
        </ul>
      </Container>
    </section>
  );
}
