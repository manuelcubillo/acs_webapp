import { Plus } from "lucide-react";
import { Container } from "@/components/ui/Container";
import { SectionTitle } from "@/components/ui/SectionTitle";
import { ANCHORS } from "@/config/site";
import { FAQ } from "@/content/home";

/** Native disclosure widgets: they work without JavaScript and with a keyboard. */
export function FaqSection() {
  return (
    <section id={ANCHORS.faq} className="bg-tile py-20 lg:py-24">
      <Container className="grid gap-10 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-16">
        <SectionTitle>{FAQ.title}</SectionTitle>
        <div className="divide-y divide-tile-line border-y border-tile-line">
          {FAQ.items.map(({ question, answer }) => (
            <details key={question} className="group">
              <summary className="flex list-none items-center justify-between gap-6 py-5 text-xl font-semibold hover:text-water [&::-webkit-details-marker]:hidden">
                {question}
                <Plus
                  className="size-6 shrink-0 text-water transition-transform group-open:rotate-45"
                  aria-hidden="true"
                />
              </summary>
              <p className="max-w-[40rem] pb-6 text-lg text-ink-soft">{answer}</p>
            </details>
          ))}
        </div>
      </Container>
    </section>
  );
}
