"use client";

/**
 * HolderTypeList
 *
 * Renders the grid/list of holder types with an empty state.
 */

import Link from "next/link";
import { Plus } from "lucide-react";
import HolderTypeHolder from "./HolderTypeHolder";
import { Button } from "@/components/ui/button";
import type { HolderTypeWithFullSchema } from "@/lib/dal";

const TEXT = {
  EMPTY_TITLE: "Sin tipos de titular",
  EMPTY_BODY:
    "Todavía no hay tipos de titular definidos para esta organización. Crea el primero para empezar a gestionar titulares.",
  BTN_CREATE: "Crear tipo de titular",
} as const;

interface HolderTypeListProps {
  holderTypes: HolderTypeWithFullSchema[];
  /** If true, shows Edit buttons on each holder. */
  canEdit?: boolean;
  
}

export default function HolderTypeList({
  holderTypes,
  canEdit = false,
}: HolderTypeListProps) {
  if (holderTypes.length === 0) {
    return (
      <div className="animate-fadein flex flex-col items-center gap-4 rounded-xl border bg-card px-6 py-16 text-center shadow-sm">
        <div className="flex size-18 items-center justify-center rounded-[20px] bg-accent text-3xl">
          🗂️
        </div>
        <div>
          <div className="mb-1.5 font-heading text-lg font-bold text-foreground">
            {TEXT.EMPTY_TITLE}
          </div>
          <div className="max-w-[360px] text-sm text-muted-foreground">
            {TEXT.EMPTY_BODY}
          </div>
        </div>
        {canEdit && (
          <Button asChild className="mt-2">
            <Link href="/holder-types/new">
              <Plus className="size-4" strokeWidth={2} />
              {TEXT.BTN_CREATE}
            </Link>
          </Button>
        )}
      </div>
    );
  }

  return (
    <div className="grid gap-4 [grid-template-columns:repeat(auto-fill,minmax(340px,1fr))]">
      {holderTypes.map((ct) => (
        <HolderTypeHolder key={ct.id} holderType={ct} showEditButton={canEdit} />
      ))}
    </div>
  );
}
