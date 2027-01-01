"use client";

import type { FieldType } from "@/lib/validation/types";
import TextRenderer from "./renderers/TextRenderer";
import NumberRenderer from "./renderers/NumberRenderer";
import BooleanRenderer from "./renderers/BooleanRenderer";
import DateRenderer from "./renderers/DateRenderer";
import PhotoRenderer from "@/components/shared/PhotoRenderer";
import SelectRenderer from "./renderers/SelectRenderer";

const TEXT = { DASH: "—" } as const;

interface DynamicFieldRendererProps {
  fieldType: FieldType;
  value: unknown;
  label?: string;
  /** Holder code — forwarded to photo fields to enable a named download. */
  holderCode?: string;
  /** Field definition id — forwarded to photo fields to select the object. */
  fieldDefinitionId?: string;
  /** Holder `updatedAt` — forwarded to photo fields to bust a replaced photo. */
  updatedAt?: Date | string | number;
  /**
   * Forwarded to photo fields. Pass `false` where an ancestor owns the click
   * (list rows navigate to the holder detail), so the photo stays static.
   */
  enlargeable?: boolean;
}

export default function DynamicFieldRenderer({
  fieldType,
  value,
  label,
  holderCode,
  fieldDefinitionId,
  updatedAt,
  enlargeable,
}: DynamicFieldRendererProps) {
  switch (fieldType) {
    case "text":
      return <TextRenderer value={value} />;
    case "number":
      return <NumberRenderer value={value} />;
    case "boolean":
      return <BooleanRenderer value={value} />;
    case "date":
      return <DateRenderer value={value} />;
    case "photo":
      return (
        <PhotoRenderer
          value={value}
          label={label}
          holderCode={holderCode}
          fieldDefinitionId={fieldDefinitionId}
          updatedAt={updatedAt}
          enlargeable={enlargeable}
        />
      );
    case "select":
      return <SelectRenderer value={value} />;
    default:
      return (
        <span className="text-muted-foreground">
          {String(value ?? TEXT.DASH)}
        </span>
      );
  }
}
