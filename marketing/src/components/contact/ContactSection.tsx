"use client";

import Image from "next/image";
import { ContactPanel } from "./ContactPanel";
import { useSelectedForm } from "./useSelectedForm";
import { Container } from "@/components/ui/Container";
import { ANCHORS } from "@/config/site";
import { FORM } from "@/content/home";
import flamingo from "@/assets/3d/flamenco.webp";
import { SectionTitle } from "@/components/ui/SectionTitle";

/** Where both buttons of the page lead: one panel that shows either form. */
export function ContactSection() {
  const kind = useSelectedForm();

  return (
    <section id={ANCHORS.demo} className="relative overflow-hidden bg-aqua py-20 lg:py-28">
      <span id={ANCHORS.contact} className="absolute top-0" />
      <div aria-hidden="true" className="water-net absolute inset-0 opacity-10" />
      <Container className="relative grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
        <div>
          <SectionTitle>{FORM[kind].title}</SectionTitle>
          <p className="mt-5 max-w-[30rem] text-xl leading-relaxed font-medium">{FORM[kind].text}</p>
          <Image
            src={flamingo}
            alt=""
            sizes="(min-width: 64rem) 32rem, 16rem"
            className="h-auto w-48 max-lg:-mb-14 max-lg:ml-auto lg:mt-12 lg:ml-6 lg:w-[23rem]"
          />
        </div>
        <ContactPanel kind={kind} />
      </Container>
    </section>
  );
}
