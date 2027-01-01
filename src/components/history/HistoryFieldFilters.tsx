"use client";

/**
 * HistoryFieldFilters
 *
 * Loads common field definitions for the given holder types and renders the
 * shared FieldFilterBuilder. The caller passes the *effective* types — the
 * selection, or every active type when nothing is selected — so the builder is
 * available without picking a type first, as on the holder list.
 */

import { useEffect, useState } from "react";
import { getCommonFieldDefinitionsAction } from "@/lib/actions/action-history";
import type { CommonFieldDefinition, FieldFilter } from "@/lib/dal";
import FieldFilterBuilder from "@/components/shared/FieldFilterBuilder";

interface HistoryFieldFiltersProps {
  holderTypeIds: string[];
  value: FieldFilter[];
  onChange: (filters: FieldFilter[]) => void;
}

export default function HistoryFieldFilters({
  holderTypeIds,
  value,
  onChange,
}: HistoryFieldFiltersProps) {
  // Stable key — avoids refetching when the array ref changes but content is the same.
  const selectionKey = holderTypeIds.join(",");
  // Definitions are stored with the selection they were loaded for, so loading
  // and emptiness are derived instead of being set inside the effect.
  const [loaded, setLoaded] = useState<{
    key: string;
    defs: CommonFieldDefinition[];
  } | null>(null);
  const current = selectionKey !== "" && loaded?.key === selectionKey ? loaded : null;
  const loading = selectionKey !== "" && current === null;
  const fieldDefs = current?.defs ?? [];

  // Reload field definitions whenever the holder type selection changes
  useEffect(() => {
    if (selectionKey === "") return;

    let cancelled = false;
    getCommonFieldDefinitionsAction(selectionKey.split(",")).then((res) => {
      if (cancelled) return;
      setLoaded({ key: selectionKey, defs: res.success ? res.data : [] });
    });

    return () => {
      cancelled = true;
    };
  }, [selectionKey]);

  if (loading) {
    return (
      <div className="py-2 text-xs text-muted-foreground">
        Cargando campos…
      </div>
    );
  }

  if (fieldDefs.length === 0) return null;

  return (
    <FieldFilterBuilder
      fields={fieldDefs}
      filters={value}
      onFiltersChange={onChange}
    />
  );
}
