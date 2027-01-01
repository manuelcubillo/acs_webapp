import { ButtonLink } from "@/components/ui/ButtonLink";
import { Container } from "@/components/ui/Container";
import { SectionTitle } from "@/components/ui/SectionTitle";
import { ANCHORS } from "@/config/site";
import { CTA, SUPPORT } from "@/content/home";

/** Set-up and support, with the two actions repeated after the features. */
export function SupportSection() {
  return (
    <section className="bg-water py-20 text-white">
      <Container className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-16">
        <SectionTitle>{SUPPORT.title}</SectionTitle>
        <div>
          <p className="max-w-[38rem] text-xl leading-relaxed">{SUPPORT.text}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <ButtonLink href={`#${ANCHORS.demo}`}>{CTA.demo}</ButtonLink>
            <ButtonLink href={`#${ANCHORS.contact}`} variant="onWater">
              {CTA.contact}
            </ButtonLink>
          </div>
        </div>
      </Container>
    </section>
  );
}
