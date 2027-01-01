"use client";

import Link from "next/link";

import DynamicFieldRenderer from "./DynamicFieldRenderer";
import { holderDetailHref } from "@/lib/holders/return-origin";
import { rememberHolderListScroll } from "@/lib/holders/scroll-restore";
import type { HolderWithFields, FieldDefinition } from "@/lib/dal/types";

const TEXT = {
  EMPTY: "No se encontraron titulares.",
} as const;

interface HolderProfileViewProps {
  holders: HolderWithFields[];
  fields: FieldDefinition[];
  /**
   * Ordered field definition IDs from holder_type_summary_fields.
   * When non-empty, only these fields are shown (in order).
   * Falls back to the first 3 fields when empty or not provided.
   */
  summaryFieldIds?: string[];
  /** Maps a field_definition_id to the (possibly merged) display column id it belongs to. */
  fieldIdToColumnId: Map<string, string>;
  /** Current list query — travels to the holder detail so it can come back here. */
  viewQuery: string;
}

export default function HolderProfileView({
  holders,
  fields,
  summaryFieldIds = [],
  fieldIdToColumnId,
  viewQuery,
}: HolderProfileViewProps) {
  if (holders.length === 0) {
    return (
      <div className="rounded-xl border border-border bg-card px-6 py-16 text-center text-sm text-muted-foreground">
        {TEXT.EMPTY}
      </div>
    );
  }

  const previewFields: FieldDefinition[] =
    summaryFieldIds.length > 0
      ? summaryFieldIds
          .map((id) => fields.find((f) => f.id === id))
          .filter((f): f is FieldDefinition => f !== undefined)
      : fields.slice(0, 3);

  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(300px,1fr))] gap-4">
      {holders.map((holder) => {
        const valueMap: Record<string, unknown> = {};
        // A display column can merge fields from several holder types, so the
        // column id is not this holder's field_definition_id. Photo rendering
        // addresses the exact object by field id, so keep the holder's own id.
        const fieldIdMap: Record<string, string> = {};
        for (const fv of holder.fields) {
          const columnId = fieldIdToColumnId.get(fv.fieldDefinitionId) ?? fv.fieldDefinitionId;
          valueMap[columnId] = fv.value;
          fieldIdMap[columnId] = fv.fieldDefinitionId;
        }

        return (
          <Link
            key={holder.id}
            href={holderDetailHref(holder.code, "holders", viewQuery)}
            onClick={() => rememberHolderListScroll(viewQuery)}
            className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 transition-shadow hover:border-ring/40 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="self-start rounded-md bg-muted px-2 py-0.5 font-mono text-xs font-bold text-muted-foreground">
              {holder.code}
            </span>

            <div className="flex flex-col gap-2">
              {previewFields.map((f) => (
                <div key={f.id} className="flex flex-col gap-0.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    {f.label}
                  </span>
                  <DynamicFieldRenderer
                    fieldType={f.fieldType}
                    value={valueMap[f.id]}
                    label={f.label}
                    holderCode={holder.code}
                    fieldDefinitionId={fieldIdMap[f.id]}
                    updatedAt={holder.updatedAt}
                    // The whole holder is a link to the holder detail; a photo
                    // lightbox here would swallow that click.
                    enlargeable={false}
                  />
                </div>
              ))}
            </div>
          </Link>
        );
      })}
    </div>
  );
}
