import Image from "next/image";
import { Container } from "@/components/ui/Container";
import { SECURITY } from "@/content/home";
import padlock from "@/assets/3d/candado.webp";
import { SectionTitle } from "@/components/ui/SectionTitle";

export function SecuritySection() {
  return (
    <section className="bg-ink py-20 text-white lg:py-28">
      <Container className="grid items-center gap-10 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)] lg:gap-16">
        <Image src={padlock} alt="" sizes="24rem" className="h-auto w-44 lg:mx-auto lg:w-72" />
        <div>
          <SectionTitle>{SECURITY.title}</SectionTitle>
          <ul className="mt-10 grid gap-x-12 gap-y-8 text-xl leading-snug sm:grid-cols-2">
            {SECURITY.items.map((text) => (
              <li key={text} className="border-t-4 border-sun pt-4">
                {text}
              </li>
            ))}
          </ul>
        </div>
      </Container>
    </section>
  );
}
