"use client";

/**
 * PhotoInput — photo field input for the holder form.
 *
 * `value` is the persisted object key (or null). `initialReadUrl` is the
 * signed read URL the parent supplies for existing photos so we can render
 * a preview without round-tripping through storage. After a successful
 * upload, we remember the new signed URL locally for the lifetime of this
 * form so the user keeps seeing their picture.
 *
 * Card-photo uploads need an `ownerId` (the holder UUID) for key layout.
 * For new holders we generate a stable draft UUID — the server validates
 * tenant prefix + kind path, not the owner segment.
 */

import { useState } from "react";

import { Label } from "@/components/ui/label";
import PhotoUploader from "@/components/shared/PhotoUploader";

interface PhotoInputProps {
  fieldId: string;
  label: string;
  value: unknown;
  onChange: (value: string | null) => void;
  isRequired?: boolean;
  error?: string;
  disabled?: boolean;
  /** Holder UUID when editing an existing holder; null/undefined when creating. */
  holderId?: string | null;
  /** Pre-signed URL for the current value (only when editing existing holder). */
  initialReadUrl?: string | null;
}

export default function PhotoInput({
  fieldId,
  label,
  value,
  onChange,
  isRequired,
  error,
  disabled,
  holderId,
  initialReadUrl,
}: PhotoInputProps) {
  // Stable owner id for this form's lifetime. Lazy `useState` initialiser so
  // the random UUID (create mode) is generated once and not read from a ref
  // during render. The server validates tenant prefix + kind path, not the
  // owner segment.
  const [draftOwner] = useState<string>(
    () => holderId ?? (typeof crypto !== "undefined" ? crypto.randomUUID() : "draft"),
  );

  const [readUrl, setReadUrl] = useState<string | null>(
    initialReadUrl ?? null,
  );

  const objectKey = typeof value === "string" && value.length > 0 ? value : null;

  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={fieldId} className="text-sm font-semibold text-foreground">
        {label}
        {isRequired && <span className="ml-1 text-destructive">*</span>}
      </Label>

      <PhotoUploader
        kind="card-photo"
        ownerId={draftOwner}
        currentObjectKey={objectKey}
        currentReadUrl={readUrl}
        disabled={disabled}
        alt={label}
        // Holder photos support both capture sources and an interactive crop.
        enableWebcam
        enableCrop
        onChange={(v) => {
          if (v === null) {
            setReadUrl(null);
            onChange(null);
          } else {
            setReadUrl(v.readUrl);
            onChange(v.objectKey);
          }
        }}
      />

      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}
