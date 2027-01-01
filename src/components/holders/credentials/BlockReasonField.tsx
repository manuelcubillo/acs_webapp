"use client";

/**
 * BlockReasonField — why a card is being blocked.
 *
 * The usual reasons are one click away; "Otro" opens a free-text field. The
 * value is the text itself, which is what the card and the history will show.
 */

import { useState } from "react";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const TEXT = {
  LABEL:             "Motivo del bloqueo",
  PLACEHOLDER:       "Elige un motivo",
  OTHER:             "Otro",
  OTHER_LABEL:       "Describe el motivo",
  OTHER_PLACEHOLDER: "Ej. Devuelto por el titular",
} as const;

const COMMON_REASONS = ["Perdido", "Robado", "Deteriorado"] as const;

/** Same cap as the Server Action. */
const MAX_LENGTH = 200;

interface BlockReasonFieldProps {
  value: string;
  onChange: (reason: string) => void;
  error?: string;
  disabled?: boolean;
}

export default function BlockReasonField({
  value,
  onChange,
  error,
  disabled = false,
}: BlockReasonFieldProps) {
  const [choice, setChoice] = useState("");
  const isOther = choice === TEXT.OTHER;

  const handleChoice = (next: string) => {
    setChoice(next);
    onChange(next === TEXT.OTHER ? "" : next);
  };

  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor="credential-reason">{TEXT.LABEL}</Label>
      <Select value={choice} onValueChange={handleChoice} disabled={disabled}>
        <SelectTrigger
          id="credential-reason"
          className="w-full"
          aria-invalid={error && !isOther ? true : undefined}
        >
          <SelectValue placeholder={TEXT.PLACEHOLDER} />
        </SelectTrigger>
        <SelectContent>
          {[...COMMON_REASONS, TEXT.OTHER].map((reason) => (
            <SelectItem key={reason} value={reason}>
              {reason}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      {isOther && (
        <Input
          aria-label={TEXT.OTHER_LABEL}
          placeholder={TEXT.OTHER_PLACEHOLDER}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          maxLength={MAX_LENGTH}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
        />
      )}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}
