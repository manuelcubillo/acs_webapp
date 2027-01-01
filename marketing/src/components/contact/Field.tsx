import { FORM } from "@/content/home";
import { cn } from "@/lib/cn";
import type { LeadField } from "@/lib/leads/schema";

interface FieldProps {
  name: LeadField;
  label: string;
  error?: string;
  defaultValue?: string;
  required?: boolean;
  multiline?: boolean;
  type?: "text" | "email" | "tel";
  inputMode?: "numeric";
  autoComplete?: string;
  maxLength?: number;
  className?: string;
}

/** Labelled input or text area with its error message. */
export function Field({
  name,
  label,
  error,
  required = false,
  multiline = false,
  type = "text",
  className,
  ...input
}: FieldProps) {
  const errorId = `${name}-error`;
  const control = {
    ...input,
    id: name,
    name,
    required,
    "aria-invalid": error ? true : undefined,
    "aria-describedby": error ? errorId : undefined,
    className: cn(
      "mt-1.5 block w-full rounded-lg border bg-white px-4 py-3 text-base",
      error ? "border-2 border-denied" : "border-field-line",
    ),
  };

  return (
    <div className={className}>
      <label htmlFor={name} className="font-semibold">
        {label}
        {!required && <span className="font-normal text-ink-soft"> ({FORM.fields.optional})</span>}
      </label>
      {multiline ? <textarea rows={4} {...control} /> : <input type={type} {...control} />}
      {error && (
        <p id={errorId} className="mt-1.5 font-medium text-denied">
          {error}
        </p>
      )}
    </div>
  );
}
