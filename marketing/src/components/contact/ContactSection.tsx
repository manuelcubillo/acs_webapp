"use client";

import { Container } from "@/components/ui/Container";
import { SectionTitle } from "@/components/ui/SectionTitle";
import { ANCHORS } from "@/config/site";
import { FORM } from "@/content/home";
import { ContactPanel } from "./ContactPanel";
import { useSelectedForm } from "./useSelectedForm";

/** Where both buttons of the page lead: one panel that shows either form. */
export function ContactSection() {
  const kind = useSelectedForm();

  return (
    <section id={ANCHORS.demo} className="relative overflow-hidden bg-water py-20 lg:py-28">
      <span id={ANCHORS.contact} className="absolute top-0" />
      <div aria-hidden="true" className="water-net absolute inset-0 opacity-[0.07]" />
      <Container className="relative grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
        <div className="text-white">
          <SectionTitle>{FORM[kind].title}</SectionTitle>
          <p className="mt-5 max-w-[30rem] text-xl leading-relaxed">{FORM[kind].text}</p>
        </div>
        <ContactPanel kind={kind} />
      </Container>
    </section>
  );
}
