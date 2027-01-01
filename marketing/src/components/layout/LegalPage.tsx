import { Container } from "@/components/ui/Container";
import { isReadyToPublish } from "@/config/site";
import { DRAFT_NOTICE, type LegalDocument } from "@/content/legal";
import { PageHeading } from "./PageHeading";

/** Common layout of the three legal texts. */
export function LegalPage({ document }: { document: LegalDocument }) {
  return (
    <article>
      <PageHeading>{document.title}</PageHeading>
      <Container className="py-12 lg:py-16">
        <div className="max-w-[44rem]">
          {!isReadyToPublish && (
            <p className="rounded-lg bg-tile p-4 font-semibold">{DRAFT_NOTICE}</p>
          )}
          {document.sections.map(({ title, paragraphs }) => (
            <section key={title} className="mt-10">
              <h2 className="text-3xl">{title}</h2>
              {paragraphs.map((text) => (
                <p key={text} className="mt-3">
                  {text}
                </p>
              ))}
            </section>
          ))}
        </div>
      </Container>
    </article>
  );
}
