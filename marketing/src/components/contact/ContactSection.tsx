"use client";

import { useState } from "react";
import { Container } from "@/components/ui/Container";
import { SectionTitle } from "@/components/ui/SectionTitle";
import { ANCHORS } from "@/config/site";
import { CTA, FORM } from "@/content/home";
import { cn } from "@/lib/cn";
import type { LeadKind } from "@/lib/leads/schema";
import { LeadForm } from "./LeadForm";
import { useSelectedForm } from "./useSelectedForm";

const TABS: { kind: LeadKind; anchor: string; label: string }[] = [
  { kind: "demo", anchor: ANCHORS.demo, label: CTA.demo },
  { kind: "contact", anchor: ANCHORS.contact, label: CTA.contact },
];

/** Where both buttons of the page lead: one panel that shows either form. */
export function ContactSection() {
  const kind = useSelectedForm();
  // Changing the key remounts the form, which clears a sent confirmation.
  const [attempt, setAttempt] = useState(0);

  return (
    <section id={ANCHORS.demo} className="relative overflow-hidden bg-water py-20 lg:py-28">
      <span id={ANCHORS.contact} className="absolute top-0" />
      <div aria-hidden="true" className="water-net absolute inset-0 opacity-[0.07]" />
      <Container className="relative grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
        <div className="text-white">
          <SectionTitle>{FORM[kind].title}</SectionTitle>
          <p className="mt-5 max-w-[30rem] text-xl leading-relaxed">{FORM[kind].text}</p>
        </div>
        <div className="relative rounded-xl bg-white p-6 sm:p-9">
          <nav aria-label={FORM.switchLabel} className="mb-8 flex gap-6 border-b border-tile-line">
            {TABS.map((tab) => (
              <a
                key={tab.kind}
                href={`#${tab.anchor}`}
                aria-current={kind === tab.kind ? "true" : undefined}
                className={cn(
                  "-mb-px border-b-4 pb-3 text-lg font-semibold",
                  kind === tab.kind
                    ? "border-water text-ink"
                    : "border-transparent text-ink-soft hover:text-ink",
                )}
              >
                {tab.label}
              </a>
            ))}
          </nav>
          <LeadForm
            key={`${kind}-${attempt}`}
            kind={kind}
            onRestart={() => setAttempt((count) => count + 1)}
          />
        </div>
      </Container>
    </section>
  );
}
