"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCircle } from "lucide-react";
import { createHolderAction } from "@/lib/actions/holders";
import HolderForm from "@/components/holders/HolderForm";
import { Alert, AlertDescription } from "@/components/ui/alert";
import type { FieldDefinitionShape } from "@/lib/validation/types";

const TEXT = {
  CREATED_PRE:  "Titular",
  CREATED_POST: "creado.",
  VIEW_HOLDER:    "Ver titular →",
  SUBMIT:       "Crear titular",
} as const;

interface HolderNewClientProps {
  holderTypeId: string;
  fields: FieldDefinitionShape[];
}

export default function HolderNewClient({
  holderTypeId,
  fields,
}: HolderNewClientProps) {
  const router = useRouter();
  const [resetKey, setResetKey] = useState(0);
  const [createdCode, setCreatedCode] = useState<string | null>(null);

  async function handleSubmit(
    code: string,
    values: Record<string, unknown>,
  ) {
    // An empty code means the operator left automatic assignment on: omit the
    // field so the server generates one. A typed code goes through verbatim.
    const res = await createHolderAction({
      holderTypeId,
      code: code === "" ? undefined : code,
      values,
    });
    if (!res.success) throw new Error(res.error);
    // Take the code from the created holder, never from the submission: under
    // automatic assignment the client never knew it, and the banner below both
    // displays it and links to its detail page.
    setCreatedCode(res.data.code);
    setResetKey((k) => k + 1);
  }

  return (
    <div>
      {/* Success banner — shown after a holder is created.
          Neutral Alert: holder creation is a CRUD confirmation, not an
          access-control outcome, so the reserved --state-granted token is
          intentionally NOT used here. */}
      {createdCode && (
        <Alert className="mb-5">
          <CheckCircle strokeWidth={2} />
          <AlertDescription className="text-card-foreground">
            <span>
              {TEXT.CREATED_PRE} <strong>{createdCode}</strong>{" "}
              {TEXT.CREATED_POST}{" "}
              <Link
                href={`/holders/${encodeURIComponent(createdCode)}`}
                className="font-bold text-primary underline"
              >
                {TEXT.VIEW_HOLDER}
              </Link>
            </span>
          </AlertDescription>
        </Alert>
      )}

      {/* key={resetKey} forces a full remount (clearing state) after each success */}
      <HolderForm
        key={resetKey}
        fields={fields}
        onSubmit={handleSubmit}
        onCancel={() => router.push("/holders")}
        submitLabel={TEXT.SUBMIT}
        allowAutoCode
      />
    </div>
  );
}
