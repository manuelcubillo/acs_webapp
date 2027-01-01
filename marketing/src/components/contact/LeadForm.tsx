"use client";

import { CircleCheck } from "lucide-react";
import Link from "next/link";
import { useActionState, useEffect, useRef } from "react";
import { BUTTON_BASE, BUTTON_VARIANTS } from "@/components/ui/ButtonLink";
import { ROUTES } from "@/config/site";
import { CTA, FORM } from "@/content/home";
import { cn } from "@/lib/cn";
import { submitLeadAction } from "@/lib/leads/action";
import type { LeadField, LeadKind } from "@/lib/leads/schema";
import { INITIAL_LEAD_STATE } from "@/lib/leads/state";
import { Field } from "./Field";

interface LeadFormProps {
  kind: LeadKind;
  /** Called from the confirmation to start over with an empty form. */
  onRestart: () => void;
}

/** One form for both requests: a demo asks for a few more details. */
export function LeadForm({ kind, onRestart }: LeadFormProps) {
  const [state, submit, isPending] = useActionState(submitLeadAction, INITIAL_LEAD_STATE);
  const outcome = useRef<HTMLDivElement>(null);
  const copy = FORM[kind];
  const isDemo = kind === "demo";

  // Move focus to the result, or a keyboard user would stay on a button that
  // may no longer exist.
  useEffect(() => {
    if (state.status !== "idle") outcome.current?.focus();
  }, [state]);

  if (state.status === "sent") {
    return (
      <div ref={outcome} tabIndex={-1} role="status" className="py-6 outline-none">
        <CircleCheck className="size-12 text-granted" strokeWidth={1.75} aria-hidden="true" />
        <p className="mt-4 text-xl font-semibold">{copy.success}</p>
        <button
          type="button"
          onClick={onRestart}
          className="mt-6 font-semibold text-water underline underline-offset-4 hover:text-water-deep"
        >
          {FORM.again}
        </button>
      </div>
    );
  }

  const fieldProps = (name: LeadField) => ({
    name,
    defaultValue: state.status === "error" ? state.values[name] : "",
    error: state.status === "error" ? state.fieldErrors[name] : undefined,
  });

  return (
    <form action={submit} className="grid gap-5 sm:grid-cols-2">
      <input type="hidden" name="kind" value={kind} />
      <TrapField />

      {state.status === "error" && (
        <div
          ref={outcome}
          tabIndex={-1}
          role="alert"
          className="rounded-lg bg-denied-soft p-4 font-semibold text-denied outline-none sm:col-span-2"
        >
          {state.message}
        </div>
      )}

      <Field {...fieldProps("name")} label={FORM.fields.name} required maxLength={120} autoComplete="name" />
      <Field
        {...fieldProps("email")}
        label={FORM.fields.email}
        type="email"
        required
        maxLength={254}
        autoComplete="email"
      />
      {isDemo && (
        <>
          <Field
            {...fieldProps("community")}
            label={FORM.fields.community}
            required
            maxLength={160}
            autoComplete="organization"
            className="sm:col-span-2"
          />
          <Field {...fieldProps("phone")} label={FORM.fields.phone} type="tel" maxLength={20} autoComplete="tel" />
          <Field {...fieldProps("homes")} label={FORM.fields.homes} inputMode="numeric" maxLength={5} />
        </>
      )}
      <Field
        {...fieldProps("message")}
        label={copy.messageLabel}
        multiline
        required={!isDemo}
        maxLength={2000}
        className="sm:col-span-2"
      />

      <div className="sm:col-span-2">
        <button
          type="submit"
          disabled={isPending}
          className={cn(BUTTON_BASE, BUTTON_VARIANTS.primary, "w-full disabled:opacity-60 sm:w-auto")}
        >
          {isPending ? FORM.submitting : isDemo ? CTA.demo : CTA.contact}
        </button>
        <p className="mt-4 text-base text-ink-soft">
          {FORM.privacyBefore}{" "}
          <Link href={ROUTES.privacy} className="text-water underline underline-offset-4">
            {FORM.privacyLink}
          </Link>
          .
        </p>
      </div>
    </form>
  );
}

/** Honeypot: off screen and out of the tab order, so only bots fill it in. */
function TrapField() {
  return (
    <div aria-hidden="true" className="absolute -left-[9999px]">
      <label htmlFor="website">{FORM.fields.trap}</label>
      <input id="website" name="website" type="text" tabIndex={-1} autoComplete="off" />
    </div>
  );
}
