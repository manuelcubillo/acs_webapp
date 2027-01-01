"use client";

/**
 * HolderTypeHolder
 *
 * A holder that displays a single holder type in the list view.
 * Shows name, description, field count, action count, and active status.
 * Clicking navigates to the detail page.
 */

import { useRouter } from "next/navigation";
import {
  CreditCard,
  Pencil,
  ChevronRight,
  CircleDot,
  CircleOff,
} from "lucide-react";
import { excludeSystemFields, excludeSystemActions } from "@/lib/fields/system";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { HolderTypeWithFullSchema } from "@/lib/dal";

const TEXT = {
  ACTIVE:        "Activo",
  INACTIVE:      "Inactivo",
  EDIT_TITLE:    "Editar tipo de titular",
  STAT_FIELDS:   "Campos",
  STAT_REQUIRED: "Obligatorios",
  STAT_ACTIONS:  "Acciones",
} as const;

interface HolderTypeHolderProps {
  holderType: HolderTypeWithFullSchema;
  showEditButton?: boolean;
}

export default function HolderTypeHolder({
  holderType,
  showEditButton = false,
}: HolderTypeHolderProps) {
  const router = useRouter();

  // Counts must match the detail page and the wizard — system rows are not
  // part of what a master configured.
  const activeFields = excludeSystemFields(holderType.fieldDefinitions).filter((f) => f.isActive);
  const requiredFields = activeFields.filter((f) => f.isRequired);
  const activeActions = excludeSystemActions(holderType.actionDefinitions).filter((a) => a.isActive);
  const isActive = holderType.status === "active";

  return (
    <div
      className="animate-fadein flex cursor-pointer flex-col gap-3.5 rounded-xl border border-border bg-card px-6 py-5 shadow-sm transition-shadow hover:shadow-md"
      onClick={() => router.push(`/holder-types/${holderType.id}`)}
    >
      {/* Top row: icon + name + status + edit */}
      <div className="flex items-start gap-3.5">
        {/* Icon */}
        <div
          className={cn(
            "flex size-11 shrink-0 items-center justify-center rounded-xl border",
            isActive
              ? "bg-accent border-accent text-primary"
              : "bg-muted border-border text-muted-foreground",
          )}
        >
          <CreditCard className="size-5.5" strokeWidth={1.6} />
        </div>

        {/* Name + description */}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h3 className="font-heading text-[15px] font-bold text-foreground">
              {holderType.name}
            </h3>
            {/* Active status badge — entity status, neutral (not a state token) */}
            <Badge variant={isActive ? "outline" : "secondary"}>
              {isActive ? (
                <CircleDot strokeWidth={2} />
              ) : (
                <CircleOff strokeWidth={2} />
              )}
              {isActive ? TEXT.ACTIVE : TEXT.INACTIVE}
            </Badge>
          </div>
          {holderType.description && (
            <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted-foreground">
              {holderType.description}
            </p>
          )}
        </div>

        {/* Actions */}
        <div className="flex shrink-0 gap-1.5">
          {showEditButton && (
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              onClick={(e) => {
                e.stopPropagation();
                router.push(`/holder-types/${holderType.id}/edit`);
              }}
              title={TEXT.EDIT_TITLE}
            >
              <Pencil strokeWidth={1.8} />
            </Button>
          )}
          <div className="flex size-8 items-center justify-center text-muted-foreground">
            <ChevronRight className="size-4" strokeWidth={1.8} />
          </div>
        </div>
      </div>

      {/* Stats row */}
      <div className="flex gap-4 border-t border-border pt-3.5">
        <StatPill label={TEXT.STAT_FIELDS} value={activeFields.length} />
        <StatPill label={TEXT.STAT_REQUIRED} value={requiredFields.length} />
        <StatPill label={TEXT.STAT_ACTIONS} value={activeActions.length} />
      </div>
    </div>
  );
}

function StatPill({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex items-center gap-1.5">
      <span className="font-heading text-sm font-bold text-foreground">
        {value}
      </span>
      <span className="text-xs text-muted-foreground">{label}</span>
    </div>
  );
}
