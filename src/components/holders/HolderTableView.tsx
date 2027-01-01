"use client";

import { useRouter } from "next/navigation";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import DynamicFieldRenderer from "./DynamicFieldRenderer";
import { holderDetailHref } from "@/lib/holders/return-origin";
import { rememberHolderListScroll } from "@/lib/holders/scroll-restore";
import type { HolderWithFields, FieldDefinition } from "@/lib/dal/types";

const TEXT = {
  CODE_HEADER: "Código",
  EMPTY:       "No se encontraron titulares.",
} as const;

interface HolderTableViewProps {
  holders: HolderWithFields[];
  fields: FieldDefinition[];
  visibleColumns: string[];
  /** Maps a field_definition_id to the (possibly merged) display column id it belongs to. */
  fieldIdToColumnId: Map<string, string>;
  /** Current list query — travels to the holder detail so it can come back here. */
  viewQuery: string;
}

export default function HolderTableView({
  holders,
  fields,
  visibleColumns,
  fieldIdToColumnId,
  viewQuery,
}: HolderTableViewProps) {
  const router = useRouter();
  const visible = fields.filter((f) => visibleColumns.includes(f.id));

  if (holders.length === 0) {
    return (
      <div className="rounded-xl border border-border bg-card px-6 py-16 text-center text-sm text-muted-foreground">
        {TEXT.EMPTY}
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-card">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="bg-muted/40 text-[11px] uppercase tracking-wider text-muted-foreground">
              {TEXT.CODE_HEADER}
            </TableHead>
            {visible.map((f) => (
              <TableHead
                key={f.id}
                className="bg-muted/40 text-[11px] uppercase tracking-wider text-muted-foreground"
              >
                {f.label}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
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
              <TableRow
                key={holder.id}
                onClick={() => {
                  rememberHolderListScroll(viewQuery);
                  router.push(holderDetailHref(holder.code, "holders", viewQuery));
                }}
                className="cursor-pointer hover:bg-accent/40"
              >
                <TableCell className="font-mono text-xs font-semibold text-foreground">
                  {holder.code}
                </TableCell>
                {visible.map((f) => (
                  <TableCell key={f.id}>
                    <DynamicFieldRenderer
                      fieldType={f.fieldType}
                      value={valueMap[f.id]}
                      label={f.label}
                      holderCode={holder.code}
                      fieldDefinitionId={fieldIdMap[f.id]}
                      updatedAt={holder.updatedAt}
                      // The row navigates to the holder detail; a photo lightbox
                      // here would swallow that click.
                      enlargeable={false}
                    />
                  </TableCell>
                ))}
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
