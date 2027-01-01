import { Plus } from "lucide-react";
import { Container } from "@/components/ui/Container";
import { ANCHORS } from "@/config/site";
import { FAQ } from "@/content/home";
import { SectionTitle } from "@/components/ui/SectionTitle";

/** Native disclosure widgets: they work without JavaScript and with a keyboard. */
export function FaqSection() {
  return (
    <section id={ANCHORS.faq} className="py-20 lg:py-28">
      <Container>
        <SectionTitle>{FAQ.title}</SectionTitle>
        {/* Two independent columns, so opening one answer moves only its own. */}
        <div className="mt-12 grid items-start gap-3 lg:grid-cols-2 lg:gap-x-6">
          {[FAQ.items.slice(0, 3), FAQ.items.slice(3)].map((column) => (
            <div key={column[0].question} className="space-y-3">
              {column.map(({ question, answer }) => (
                <details key={question} className="group rounded-xl bg-tile open:bg-aqua">
                  <summary className="flex list-none items-center justify-between gap-6 rounded-xl px-6 py-5 text-xl font-bold [&::-webkit-details-marker]:hidden">
                    {question}
                    <Plus
                      className="size-7 shrink-0 transition-transform group-open:rotate-45"
                      strokeWidth={2.5}
                      aria-hidden="true"
                    />
                  </summary>
                  <p className="max-w-[40rem] px-6 pb-6 text-lg font-medium">{answer}</p>
                </details>
              ))}
            </div>
          ))}
        </div>
      </Container>
    </section>
  );
}
