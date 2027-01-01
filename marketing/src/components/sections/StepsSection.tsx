import Image from "next/image";
import { Container } from "@/components/ui/Container";
import { SectionTitle } from "@/components/ui/SectionTitle";
import { ANCHORS } from "@/config/site";
import { STEPS } from "@/content/home";
import { CodeSamples } from "./CodeSamples";

/** Three ordered steps: pass, scan, decision. */
export function StepsSection() {
  const [create, scan, decide] = STEPS.items;

  return (
    <section id={ANCHORS.steps} className="py-20 lg:py-28">
      <Container>
        <SectionTitle>{STEPS.title}</SectionTitle>
        <ol className="mt-12 grid gap-14 lg:grid-cols-3 lg:gap-10">
          <Step number={1} {...create}>
            <StepImage image={STEPS.passImage} className="object-contain p-5" />
          </Step>
          <Step number={2} {...scan}>
            <CodeSamples />
          </Step>
          <Step number={3} {...decide}>
            <StepImage image={STEPS.resultImage} className="object-contain p-4" />
          </Step>
        </ol>
      </Container>
    </section>
  );
}

interface StepProps {
  number: number;
  title: string;
  text: string;
  children: React.ReactNode;
}

function Step({ number, title, text, children }: StepProps) {
  return (
    <li>
      <div className="relative h-64 rounded-lg bg-tile">{children}</div>
      <h3 className="mt-6 flex items-baseline gap-3 text-2xl">
        {/* The list already announces the position to screen readers. */}
        <span aria-hidden="true" className="text-water">
          {number}
        </span>
        {title}
      </h3>
      <p className="mt-2 max-w-[30rem] text-ink-soft">{text}</p>
    </li>
  );
}

function StepImage({
  image,
  className,
}: {
  image: { src: string; alt: string };
  className: string;
}) {
  return (
    <Image
      src={image.src}
      alt={image.alt}
      fill
      sizes="(min-width: 1024px) 400px, 100vw"
      className={className}
    />
  );
}
