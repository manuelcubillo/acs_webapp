"use client";

import { useState } from "react";
import { ANCHORS } from "@/config/site";
import { CTA, FORM } from "@/content/home";
import { cn } from "@/lib/cn";
import type { LeadKind } from "@/lib/leads/schema";
import { LeadForm } from "./LeadForm";

const TABS: { kind: LeadKind; anchor: string; label: string }[] = [
  { kind: "demo", anchor: ANCHORS.demo, label: CTA.demo },
  { kind: "contact", anchor: ANCHORS.contact, label: CTA.contact },
];

/** Switch between the two requests, and the form of the chosen one. */
export function ContactPanel({ kind }: { kind: LeadKind }) {
  // Changing the key remounts the form, which clears a sent confirmation.
  const [attempt, setAttempt] = useState(0);

  return (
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
                ? "border-cobalt text-ink"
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
  );
}
