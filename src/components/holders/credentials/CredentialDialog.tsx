"use client";

/**
 * CredentialDialog — the form behind every change to a holder's cards.
 *
 * One dialog for the four changes because they share the same two questions in
 * different combinations: which card is the new one, and why is the old one
 * blocked. `request.kind` decides which are asked.
 *
 * The form can be filled with a reader: it types the card's code and presses
 * Enter, which submits. That is why the reason is asked first and has no
 * default, so reading the card early shows an error instead of saving a
 * made-up reason.
 */

import { useState } from "react";
import { Loader2 } from "lucide-react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import BlockReasonField from "./BlockReasonField";
import NewIdentifierField from "./NewIdentifierField";
import {
  addCredentialAction,
  blockCredentialAction,
  reactivateCredentialAction,
  replaceCredentialAction,
} from "@/lib/actions/credentials";

/** What the operator asked to do, and to which card. */
export type CredentialDialogRequest =
  | { kind: "add" }
  | { kind: "replace"; identifier: string }
  | { kind: "block"; identifier: string; isOnlyActive: boolean }
  | { kind: "reactivate"; identifier: string };

type Kind = CredentialDialogRequest["kind"];

const TEXT = {
  TITLE: {
    add:        "Añadir carnet",
    replace:    "Sustituir carnet",
    block:      "Bloquear carnet",
    reactivate: "Reactivar carnet",
  } satisfies Record<Kind, string>,
  DESC_ADD:        "El titular podrá entrar con este carnet además de los que ya tiene.",
  DESC_REPLACE:    (id: string) =>
    `El carnet ${id} dejará de abrir y el nuevo ocupará su lugar. Los datos, el saldo y el historial no cambian.`,
  DESC_BLOCK:      (id: string) => `El carnet ${id} dejará de abrir en la puerta.`,
  DESC_BLOCK_LAST: "Es su único carnet activo: el titular no podrá entrar hasta que añadas otro.",
  DESC_REACTIVATE: (id: string) => `El carnet ${id} volverá a abrir en la puerta.`,
  CONFIRM: {
    add:        "Añadir",
    replace:    "Sustituir",
    block:      "Bloquear",
    reactivate: "Reactivar",
  } satisfies Record<Kind, string>,
  DONE: {
    add:        (id: string) => `Carnet ${id} añadido.`,
    replace:    (id: string) => `Carnet sustituido. El nuevo es ${id}.`,
    block:      (id: string) => `Carnet ${id} bloqueado.`,
    reactivate: (id: string) => `Carnet ${id} reactivado.`,
  } satisfies Record<Kind, (id: string) => string>,
  CANCEL:       "Cancelar",
  ERR_CODE:     "Lee el carnet o escribe su código",
  ERR_REASON:   "Indica el motivo",
  ERR_TAKEN:    "Ese código ya está en uso en otro carnet",
  ERR_FALLBACK: "No se ha podido guardar el cambio",
} as const;

/** What happens, in words, before confirming. */
function describe(request: CredentialDialogRequest): string {
  switch (request.kind) {
    case "add":
      return TEXT.DESC_ADD;
    case "replace":
      return TEXT.DESC_REPLACE(request.identifier);
    case "reactivate":
      return TEXT.DESC_REACTIVATE(request.identifier);
    case "block":
      return request.isOnlyActive
        ? `${TEXT.DESC_BLOCK(request.identifier)} ${TEXT.DESC_BLOCK_LAST}`
        : TEXT.DESC_BLOCK(request.identifier);
  }
}

interface CredentialDialogProps {
  holderCode: string;
  request: CredentialDialogRequest;
  /** Receives the confirmation to show; the new code may have been generated. */
  onDone: (message: string) => void;
  onCancel: () => void;
}

export default function CredentialDialog({
  holderCode,
  request,
  onDone,
  onCancel,
}: CredentialDialogProps) {
  const { kind } = request;
  const asksReason = kind === "block" || kind === "replace";
  const asksCode = kind === "add" || kind === "replace";
  const isDestructive = kind === "block";

  const [reason, setReason] = useState("");
  const [code, setCode] = useState("");
  const [isGenerated, setIsGenerated] = useState(false);
  const [errors, setErrors] = useState<{ reason?: string; code?: string; form?: string }>({});
  const [isSaving, setIsSaving] = useState(false);

  /** Editing a field withdraws its error: it described the previous value. */
  const handleReason = (next: string) => {
    setReason(next);
    setErrors((current) => ({ ...current, reason: undefined }));
  };
  const handleCode = (next: string) => {
    setCode(next);
    setErrors((current) => ({ ...current, code: undefined }));
  };
  const handleGenerated = (next: boolean) => {
    setIsGenerated(next);
    setErrors((current) => ({ ...current, code: undefined }));
  };

  /** Send the change. Null asks the server to generate the new code. */
  function submit() {
    const newIdentifier = isGenerated ? null : code.trim();
    switch (request.kind) {
      case "add":
        return addCredentialAction({ holderCode, identifier: newIdentifier });
      case "replace":
        return replaceCredentialAction({
          identifier: request.identifier,
          newIdentifier,
          reason,
        });
      case "block":
        return blockCredentialAction({ identifier: request.identifier, reason });
      case "reactivate":
        return reactivateCredentialAction({ identifier: request.identifier });
    }
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (isSaving) return;

    const missing = {
      ...(asksReason && !reason.trim() ? { reason: TEXT.ERR_REASON } : {}),
      ...(asksCode && !isGenerated && !code.trim() ? { code: TEXT.ERR_CODE } : {}),
    };
    setErrors(missing);
    if (Object.keys(missing).length > 0) return;

    setIsSaving(true);
    try {
      const result = await submit();
      if (result.success) {
        onDone(TEXT.DONE[kind](result.data.identifier));
        return;
      }
      setErrors(
        result.code === "DUPLICATE_CODE"
          ? { code: TEXT.ERR_TAKEN }
          : { form: result.error || TEXT.ERR_FALLBACK },
      );
    } catch {
      setErrors({ form: TEXT.ERR_FALLBACK });
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !isSaving && onCancel()}>
      <DialogContent showCloseButton={!isSaving} className="max-w-md">
        <form onSubmit={handleSubmit} className="flex flex-col gap-5">
          <DialogHeader>
            <DialogTitle>{TEXT.TITLE[kind]}</DialogTitle>
            <DialogDescription>{describe(request)}</DialogDescription>
          </DialogHeader>

          {asksReason && (
            <BlockReasonField
              value={reason}
              onChange={handleReason}
              error={errors.reason}
              disabled={isSaving}
            />
          )}

          {asksCode && (
            <NewIdentifierField
              value={code}
              onChange={handleCode}
              isGenerated={isGenerated}
              onGeneratedChange={handleGenerated}
              autoFocus={!asksReason}
              error={errors.code}
              disabled={isSaving}
            />
          )}

          {errors.form && (
            <p role="alert" className="text-sm text-destructive">
              {errors.form}
            </p>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onCancel} disabled={isSaving}>
              {TEXT.CANCEL}
            </Button>
            <Button
              type="submit"
              variant={isDestructive ? "destructive" : "default"}
              disabled={isSaving}
            >
              {isSaving && <Loader2 className="animate-spin" />}
              {TEXT.CONFIRM[kind]}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
