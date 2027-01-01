"use client";

import { useRouter } from "next/navigation";
import { updateHolderAction } from "@/lib/actions/holders";
import HolderForm from "@/components/holders/HolderForm";
import type { FieldDefinitionShape } from "@/lib/validation/types";

interface HolderEditClientProps {
  holderId: string;
  holderCode: string;
  fields: FieldDefinitionShape[];
  initialValues: Record<string, unknown>;
  photoReadUrls: Record<string, string>;
  /**
   * The holder detail to return to on save or cancel. Built by the page so it
   * still carries where the operator came from — a bare `/holders/[code]` would
   * strand them on a detail whose back link points at the dashboard.
   */
  returnHref: string;
}

export default function HolderEditClient({
  holderId,
  holderCode,
  fields,
  initialValues,
  photoReadUrls,
  returnHref,
}: HolderEditClientProps) {
  const router = useRouter();

  async function handleSubmit(
    _code: string,
    values: Record<string, unknown>,
  ) {
    const res = await updateHolderAction(holderCode, { values });
    if (!res.success) throw new Error(res.error);
    router.push(returnHref);
  }

  return (
    <HolderForm
      fields={fields}
      initialValues={initialValues}
      initialCode={holderCode}
      holderId={holderId}
      photoReadUrls={photoReadUrls}
      onSubmit={handleSubmit}
      onCancel={() => router.push(returnHref)}
      submitLabel="Guardar cambios"
      codeReadOnly
    />
  );
}
