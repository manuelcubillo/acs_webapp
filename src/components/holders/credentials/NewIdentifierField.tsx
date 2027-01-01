"use client";

/**
 * NewIdentifierField — the code of a card being registered.
 *
 * Reading the card is the default. Generating a code is for cards printed from
 * the app; it is never the default, because then a reader's Enter would create
 * a card with a code other than the one just read.
 */

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";

const TEXT = {
  LABEL:          "Código del carnet nuevo",
  PLACEHOLDER:    "Pasa el carnet por el lector o escribe su código",
  GENERATE:       "Generar un código para imprimirlo",
  GENERATED_HELP: "Se creará un código numérico libre al guardar.",
} as const;

interface NewIdentifierFieldProps {
  value: string;
  onChange: (identifier: string) => void;
  isGenerated: boolean;
  onGeneratedChange: (isGenerated: boolean) => void;
  autoFocus?: boolean;
  error?: string;
  disabled?: boolean;
}

export default function NewIdentifierField({
  value,
  onChange,
  isGenerated,
  onGeneratedChange,
  autoFocus = false,
  error,
  disabled = false,
}: NewIdentifierFieldProps) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={isGenerated ? undefined : "credential-code"}>{TEXT.LABEL}</Label>
      {isGenerated ? (
        <p className="text-xs text-muted-foreground">{TEXT.GENERATED_HELP}</p>
      ) : (
        <Input
          id="credential-code"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={TEXT.PLACEHOLDER}
          autoFocus={autoFocus}
          autoComplete="off"
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          className="font-mono font-semibold"
        />
      )}
      {error && <p className="text-xs text-destructive">{error}</p>}

      <div className="flex items-center gap-2">
        <Switch
          id="credential-generate"
          checked={isGenerated}
          onCheckedChange={onGeneratedChange}
          disabled={disabled}
        />
        <Label htmlFor="credential-generate" className="cursor-pointer font-medium">
          {TEXT.GENERATE}
        </Label>
      </div>
    </div>
  );
}
