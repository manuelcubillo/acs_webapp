import Image from "next/image";
import { Container } from "@/components/ui/Container";
import { ANCHORS } from "@/config/site";
import { FEATURES } from "@/content/home";
import passes from "@/assets/3d/pases.webp";
import { SectionTitle } from "@/components/ui/SectionTitle";

const { title, items, illustration } = FEATURES.daily;

/** Everyday features, next to three passes that show how far they adapt. */
export function DailySection() {
  return (
    <section id={ANCHORS.features} className="overflow-hidden bg-flamingo py-20 lg:py-28">
      <Container>
        <div className="grid items-center gap-8 lg:grid-cols-2">
          <SectionTitle className="max-w-[10ch]">{title}</SectionTitle>
          <Image
            src={passes}
            alt={illustration.description}
            sizes="(min-width: 64rem) 44rem, 100vw"
            className="h-auto w-full lg:-my-8"
          />
        </div>
        <dl className="mt-12 grid gap-x-12 gap-y-10 sm:grid-cols-2 lg:mt-24 lg:grid-cols-3">
          {items.map((item) => (
            <div key={item.title}>
              <dt className="text-2xl leading-tight font-bold">{item.title}</dt>
              <dd className="mt-2 max-w-[28rem] text-lg font-medium">{item.text}</dd>
            </div>
          ))}
        </dl>
      </Container>
    </section>
  );
}
