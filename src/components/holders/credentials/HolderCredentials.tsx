"use client";

/**
 * HolderCredentials — a holder's cards, on the holder page (ADMIN+).
 *
 * Lists every card the holder has or had, and opens the dialog for each change.
 * The list comes from the server: after a change it is re-read with
 * `router.refresh()`, which also updates the card offered for printing.
 *
 * Status chips are neutral chrome, like `HolderStatusBadge`: a card's status is
 * administrative data, not the outcome of a scan.
 */

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Ban, CircleCheck, CreditCard, Plus, Repeat2, RotateCcw } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import CredentialDialog, { type CredentialDialogRequest } from "./CredentialDialog";
import type { HolderCredential } from "@/lib/dal";

const TEXT = {
  HEADING:        "Carnets",
  DESC:           "Lo que abre la puerta. El código del titular no cambia al sustituir un carnet.",
  BTN_ADD:        "Añadir carnet",
  BTN_REPLACE:    "Sustituir",
  BTN_BLOCK:      "Bloquear",
  BTN_REACTIVATE: "Reactivar",
  ACTIVE:         "Activo",
  BLOCKED:        "Bloqueado",
  NONE_ACTIVE:    "Ningún carnet activo: el titular no puede entrar.",
  ARCHIVED_NOTE:  "El titular está archivado: restáuralo para cambiar sus carnets.",
  ADDED_ON:       (date: string) => `Añadido el ${date}`,
  BLOCKED_ON:     (date: string, by: string | null) =>
    by ? `Bloqueado el ${date} por ${by}` : `Bloqueado el ${date}`,
  REASON:         (reason: string) => `Motivo: ${reason}`,
} as const;

const formatDate = (date: Date) =>
  new Date(date).toLocaleDateString("es-ES", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });

interface HolderCredentialsProps {
  holderCode: string;
  credentials: HolderCredential[];
  /** Archived holders are read-only until restored. */
  readOnly: boolean;
}

export default function HolderCredentials({
  holderCode,
  credentials,
  readOnly,
}: HolderCredentialsProps) {
  const router = useRouter();
  const [request, setRequest] = useState<CredentialDialogRequest | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const activeCount = credentials.filter((c) => c.status === "active").length;

  const open = (next: CredentialDialogRequest) => {
    setNotice(null);
    setRequest(next);
  };

  const handleDone = (message: string) => {
    setRequest(null);
    setNotice(message);
    router.refresh();
  };

  return (
    <section className="mt-6 rounded-xl border border-border bg-card p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-heading text-sm font-bold text-foreground">{TEXT.HEADING}</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            {readOnly ? TEXT.ARCHIVED_NOTE : TEXT.DESC}
          </p>
        </div>
        {!readOnly && (
          <Button type="button" variant="outline" size="sm" onClick={() => open({ kind: "add" })}>
            <Plus strokeWidth={2} />
            {TEXT.BTN_ADD}
          </Button>
        )}
      </div>

      {notice && (
        <Alert className="mt-4">
          <CircleCheck aria-hidden />
          <AlertDescription>{notice}</AlertDescription>
        </Alert>
      )}

      {activeCount === 0 && (
        <p className="mt-4 text-sm font-semibold text-foreground">{TEXT.NONE_ACTIVE}</p>
      )}

      <ul className="mt-4 flex flex-col divide-y divide-border">
        {credentials.map((credential) => (
          <CredentialRow
            key={credential.identifier}
            credential={credential}
            readOnly={readOnly}
            isOnlyActive={credential.status === "active" && activeCount === 1}
            onRequest={open}
          />
        ))}
      </ul>

      {/* Mounted per request, so every opening starts with a clean form. */}
      {request && (
        <CredentialDialog
          holderCode={holderCode}
          request={request}
          onDone={handleDone}
          onCancel={() => setRequest(null)}
        />
      )}
    </section>
  );
}

// ─── Row ─────────────────────────────────────────────────────────────────────

interface CredentialRowProps {
  credential: HolderCredential;
  readOnly: boolean;
  isOnlyActive: boolean;
  onRequest: (request: CredentialDialogRequest) => void;
}

/** One card: what it carries, its status, and what can be done with it. */
function CredentialRow({ credential, readOnly, isOnlyActive, onRequest }: CredentialRowProps) {
  const { identifier, status, createdAt, blockedAt, blockedByName, blockReason } = credential;
  const isActive = status === "active";
  const StatusIcon = isActive ? CircleCheck : Ban;

  return (
    <li className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <CreditCard aria-hidden className="size-4 text-muted-foreground" strokeWidth={1.8} />
          <span className="break-all font-mono text-sm font-bold text-foreground">
            {identifier}
          </span>
          <Badge variant="secondary" className="gap-1.5">
            <StatusIcon aria-hidden className="size-3" strokeWidth={2} />
            {isActive ? TEXT.ACTIVE : TEXT.BLOCKED}
          </Badge>
        </div>
        {/* The server renders in UTC: near midnight the browser may differ. */}
        <p suppressHydrationWarning className="mt-1 text-xs text-muted-foreground">
          {blockedAt
            ? TEXT.BLOCKED_ON(formatDate(blockedAt), blockedByName)
            : TEXT.ADDED_ON(formatDate(createdAt))}
        </p>
        {blockReason && (
          <p className="text-xs text-muted-foreground">{TEXT.REASON(blockReason)}</p>
        )}
      </div>

      {!readOnly && (
        <div className="flex gap-2">
          {isActive ? (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onRequest({ kind: "replace", identifier })}
              >
                <Repeat2 strokeWidth={2} />
                {TEXT.BTN_REPLACE}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onRequest({ kind: "block", identifier, isOnlyActive })}
              >
                <Ban strokeWidth={2} />
                {TEXT.BTN_BLOCK}
              </Button>
            </>
          ) : (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onRequest({ kind: "reactivate", identifier })}
            >
              <RotateCcw strokeWidth={2} />
              {TEXT.BTN_REACTIVATE}
            </Button>
          )}
        </div>
      )}
    </li>
  );
}
