import { Container } from "@/components/ui/Container";
import { isReadyToPublish } from "@/config/site";
import { DRAFT_NOTICE, type LegalDocument } from "@/content/legal";

/** Common layout of the three legal texts. */
export function LegalPage({ document }: { document: LegalDocument }) {
  return (
    <Container className="py-16 lg:py-24">
      <article className="max-w-[44rem]">
        <h1 className="text-4xl leading-tight">{document.title}</h1>
        {!isReadyToPublish && (
          <p className="mt-6 rounded-lg bg-tile p-4 font-semibold">{DRAFT_NOTICE}</p>
        )}
        {document.sections.map(({ title, paragraphs }) => (
          <section key={title} className="mt-10">
            <h2 className="text-2xl">{title}</h2>
            {paragraphs.map((text) => (
              <p key={text} className="mt-3">
                {text}
              </p>
            ))}
          </section>
        ))}
      </article>
    </Container>
  );
}
