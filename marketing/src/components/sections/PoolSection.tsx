import { Container } from "@/components/ui/Container";
import { Screenshot } from "@/components/ui/Screenshot";
import { SectionTitle } from "@/components/ui/SectionTitle";
import { ANCHORS } from "@/config/site";
import { POOL } from "@/content/home";

/** The pool as the main example of what the system solves. */
export function PoolSection() {
  return (
    <section id={ANCHORS.pool} className="bg-tile py-20 lg:py-28">
      <Container className="grid items-center gap-12 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-16">
        <div>
          <SectionTitle>{POOL.title}</SectionTitle>
          <dl className="mt-10 grid gap-x-8 gap-y-7 sm:grid-cols-2">
            {POOL.items.map(({ title, text }) => (
              <div key={title}>
                <dt className="text-xl font-bold">{title}</dt>
                <dd className="mt-1 text-ink-soft">{text}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div>
          <Screenshot
            image={POOL.image}
            sizes="(min-width: 1024px) 640px, 100vw"
            className="shadow-[0_24px_48px_-24px] shadow-water-deep/40"
          />
          <p className="mt-8 max-w-[38rem] text-xl leading-snug font-medium">{POOL.closing}</p>
        </div>
      </Container>
    </section>
  );
}
