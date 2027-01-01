"use client";

/**
 * Client-side loader for CardDesignEditor.
 *
 * next/dynamic with ssr:false must live in a Client Component — it cannot be
 * called from a Server Component (Turbopack enforces this).  This thin wrapper
 * is the Client boundary; page.tsx (a Server Component) imports this file.
 */

import dynamic from "next/dynamic";
import type { CardDesign, HolderTypeWithFields } from "@/lib/dal";

const CardDesignEditor = dynamic(() => import("./CardDesignEditor"), { ssr: false });

interface Props {
  design: CardDesign;
  linkedHolderTypes: HolderTypeWithFields[];
  initialStaticImageUrls: Record<string, string>;
}

export default function CardDesignEditorLoader({
  design,
  linkedHolderTypes,
  initialStaticImageUrls,
}: Props) {
  return (
    <CardDesignEditor
      design={design}
      linkedHolderTypes={linkedHolderTypes}
      initialStaticImageUrls={initialStaticImageUrls}
    />
  );
}
