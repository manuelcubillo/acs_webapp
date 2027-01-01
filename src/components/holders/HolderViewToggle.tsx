"use client";

import { LayoutList, Table2 } from "lucide-react";

import { cn } from "@/lib/utils";
import type { HolderListView } from "@/lib/holders/list-params";

const TEXT = {
  TABLE:  "Tabla",
  HOLDERS:  "Fichas",
} as const;

/** The view mode is part of the URL-persisted list state — defined there. */
export type ViewMode = HolderListView;

interface HolderViewToggleProps {
  view: ViewMode;
  onChange: (view: ViewMode) => void;
}

const VIEWS = [
  { mode: "table" as const,   Icon: Table2,     label: TEXT.TABLE },
  { mode: "profile" as const, Icon: LayoutList, label: TEXT.HOLDERS },
];

export default function HolderViewToggle({ view, onChange }: HolderViewToggleProps) {
  return (
    <div
      role="group"
      aria-label="Modo de visualización"
      className="inline-flex gap-0.5 rounded-md bg-muted p-0.5"
    >
      {VIEWS.map(({ mode, Icon, label }) => {
        const active = view === mode;
        return (
          <button
            key={mode}
            type="button"
            onClick={() => onChange(mode)}
            title={label}
            aria-pressed={active}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-sm px-3 py-1.5 text-xs font-semibold transition-colors",
              active
                ? "bg-card text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Icon className="size-3.5" strokeWidth={1.8} />
            {label}
          </button>
        );
      })}
    </div>
  );
}
