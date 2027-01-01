import { Check } from "lucide-react";
import Image from "next/image";
import { Container } from "@/components/ui/Container";
import { ANCHORS } from "@/config/site";
import { STEPS } from "@/content/home";
import { cn } from "@/lib/cn";
import barcode from "@/assets/3d/codigo-barras.webp";
import tick from "@/assets/3d/correcto.webp";
import nfc from "@/assets/3d/nfc.webp";
import pass from "@/assets/3d/pase.webp";
import qr from "@/assets/3d/qr.webp";
import { SectionTitle } from "@/components/ui/SectionTitle";

/** Three ordered steps. Each figure stands out of its coloured block. */
export function StepsSection() {
  const [create, scan, decide] = STEPS.items;

  return (
    <section id={ANCHORS.steps} className="py-20 lg:py-28">
      <Container>
        <SectionTitle>{STEPS.title}</SectionTitle>
        <ol className="mt-24 grid gap-x-6 gap-y-24 lg:grid-cols-3">
          <Step number={1} {...create} className="bg-cobalt text-white">
            <PassFigure />
          </Step>
          <Step number={2} {...scan} className="bg-aqua">
            <CodesFigure />
          </Step>
          <Step number={3} {...decide} className="bg-flamingo">
            <DecisionFigure />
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
  className: string;
  children: React.ReactNode;
}

function Step({ number, title, text, className, children }: StepProps) {
  return (
    <li className={cn("flex flex-col rounded-[2.5rem] px-6 pb-9 sm:px-8", className)}>
      <div className="relative -mt-12 h-80 sm:h-[21rem]">{children}</div>
      <h3 className="mt-6 flex items-baseline gap-3 text-4xl">
        {/* The list already announces the position to screen readers. */}
        <span aria-hidden="true">{number}</span>
        {title}
      </h3>
      <p className="mt-3 max-w-[30rem] text-lg font-medium">{text}</p>
    </li>
  );
}

function PassFigure() {
  const { description, fields } = STEPS.passIllustration;
  return (
    <>
      <Image
        src={pass}
        alt={description}
        sizes="24rem"
        className="absolute inset-x-0 top-0 mx-auto h-56 w-full object-contain sm:h-60"
      />
      <ul aria-hidden="true" className="absolute inset-x-0 bottom-0 flex flex-wrap gap-2 text-ink">
        {fields.map((field) => (
          <li key={field} className="flex items-center gap-1.5 rounded-full bg-white px-3 py-1 font-semibold">
            <Check className="size-4 text-cobalt" strokeWidth={3} />
            {field}
          </li>
        ))}
      </ul>
    </>
  );
}

/** Three tiles at different heights, each with its name. */
function CodesFigure() {
  return (
    <ul className="grid h-full grid-cols-2 font-bold">
      <Code image={barcode} label={STEPS.codes.barcode} className="-mt-4" />
      <Code image={qr} label={STEPS.codes.qr} className="mt-4" />
      <Code image={nfc} label={STEPS.codes.nfc} className="col-span-2" />
    </ul>
  );
}

function Code({ image, label, className }: { image: typeof qr; label: string; className: string }) {
  return (
    <li className={cn("flex flex-col items-center text-center", className)}>
      <Image src={image} alt="" sizes="10rem" className="mb-2 h-28 w-auto" />
      {label}
    </li>
  );
}

function DecisionFigure() {
  const { description, checks, result, time } = STEPS.decisionIllustration;
  return (
    <>
      <Image src={tick} alt={description} sizes="14rem" className="absolute -top-6 right-0 h-36 sm:h-40 w-auto" />
      <div aria-hidden="true">
        <ul className="absolute bottom-20 left-0 space-y-2 font-semibold">
          {checks.map((check) => (
            <li key={check} className="flex w-fit items-center gap-2 rounded-full bg-white px-4 py-1.5">
              <Check className="size-5 text-granted" strokeWidth={3} />
              {check}
            </li>
          ))}
        </ul>
        <p className="absolute bottom-0 left-0 flex items-baseline gap-3 rounded-full bg-ink px-5 py-2.5 font-bold text-white">
          {result}
          <span className="tabular-nums">{time}</span>
        </p>
      </div>
    </>
  );
}
