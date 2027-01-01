import Image from "next/image";
import { Container } from "@/components/ui/Container";
import { ANCHORS } from "@/config/site";
import { POOL } from "@/content/home";
import { cn } from "@/lib/cn";
import presence from "@/assets/3d/presencia.webp";
import { SectionTitle } from "@/components/ui/SectionTitle";

/** Where each name goes on the picture, above its person. */
const TAGS = [
  { ...POOL.illustration.people.swimmer, place: "left-[4%] top-[14%]" },
  { ...POOL.illustration.people.guest, place: "left-[38%] top-[67%]" },
  { ...POOL.illustration.people.sunbather, place: "top-[47%] left-[62%] max-sm:right-0 max-sm:left-auto" },
];

/** The pool as the main example, with who is inside at a glance. */
export function PoolSection() {
  return (
    <section id={ANCHORS.pool} className="bg-sun pt-52 pb-20 lg:pt-44 lg:pb-28">
      <Container>
        <SectionTitle className="max-w-[17ch]">{POOL.title}</SectionTitle>
        <div className="mt-10 grid items-center gap-12 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-14">
          <figure className="relative -mx-2 lg:-ml-10 xl:-ml-16">
            <Image
              src={presence}
              alt={POOL.illustration.description}
              sizes="(min-width: 64rem) 50rem, 100vw"
              className="h-auto w-full"
            />
            <ul aria-hidden="true">
              {TAGS.map(({ name, since, place }) => (
                <li
                  key={name}
                  className={cn(
                    "absolute whitespace-nowrap rounded-xl bg-white px-3 py-1.5 text-sm leading-tight shadow-lg shadow-ink/20 sm:px-4 sm:py-2 sm:text-base",
                    place,
                  )}
                >
                  <span className="block font-bold">{name}</span>
                  <span className="block">{since}</span>
                </li>
              ))}
            </ul>
          </figure>
          <dl className="grid gap-y-7">
            {POOL.items.map(({ title, text }) => (
              <div key={title}>
                <dt className="text-2xl font-bold">{title}</dt>
                <dd className="mt-1 max-w-[30rem] text-lg">{text}</dd>
              </div>
            ))}
          </dl>
        </div>
        <p className="mt-14 max-w-[24ch] text-3xl leading-tight font-bold text-balance sm:max-w-[30ch] lg:text-4xl">
          {POOL.closing}
        </p>
      </Container>
    </section>
  );
}
