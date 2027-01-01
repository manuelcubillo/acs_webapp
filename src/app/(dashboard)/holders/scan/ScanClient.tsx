"use client";

/**
 * ScanClient — informational scan page (NOT the operational scan path).
 *
 * On scan: find the holder the credential belongs to, then open its page. No log,
 * no auto-actions. A blocked credential stops here with a denial instead: landing
 * on a normal-looking holder page would suggest the card is fine. See decisions/2026-03-20-operational-vs-informational.md.
 *
 * useExternalScanner is mounted here so the HID reader works on this route too.
 */

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { AlertCircle, ArrowLeft, Radio } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { ScanMode } from "@/lib/dal/types";
import { useExternalScanner } from "@/hooks/useExternalScanner";
import { resolveScanCodeAction } from "@/lib/actions/holders";

const TEXT = {
  BTN_BACK:      "Volver",
  TITLE:         "Escanear carnet",
  HINT_BOTH:     "Usa la cámara o pasa el lector de código de barras",
  HINT_CAMERA:   "Apunta la cámara al código del carnet",
  HINT_EXTERNAL: "Pasa el lector de código de barras",
  DENIED:        "Acceso denegado",
  VIEW_HOLDER:   "Ver titular",
  READY:         "Listo para lector externo — pasa el código",
} as const;

const QRScanner = dynamic(
  () => import("@/components/holders/scanner/QRScanner"),
  { ssr: false },
);

/** A read that was refused, and the holder it belongs to. */
interface Denial {
  identifier: string;
  reason: string | null;
  holderCode: string;
}

interface ScanClientProps {
  scanMode: ScanMode;
}

export default function ScanClient({ scanMode }: ScanClientProps) {
  const router = useRouter();
  const showCamera = scanMode === "camera" || scanMode === "both";
  const showExternal = scanMode === "external_reader" || scanMode === "both";

  const [denial, setDenial] = useState<Denial | null>(null);
  /**
   * The code being handled. The camera reports the same code several times a
   * second for as long as it is in view; each one is handled once, and a denied
   * one is not looked up again until a different code is read.
   */
  const handledRef = useRef<string | null>(null);

  async function handleScan(raw: string) {
    const identifier = raw.trim();
    if (!identifier || handledRef.current === identifier) return;
    handledRef.current = identifier;
    setDenial(null);

    // A failed request is treated like an unknown code, below.
    const result = await resolveScanCodeAction(identifier).catch(() => null);
    // Another code was read while this one was being resolved: that one wins.
    if (handledRef.current !== identifier) return;

    if (result?.success && result.data.credentialGate.outcome === "denied_blocked") {
      setDenial({
        identifier,
        reason: result.data.credentialGate.reason,
        holderCode: result.data.holderCode,
      });
      return;
    }

    // Unknown codes still navigate: the holder page sends them to the list.
    const target = result?.success ? result.data.holderCode : identifier;
    router.push(`/holders/${encodeURIComponent(target)}`);
  }

  useExternalScanner({ onScan: handleScan, enabled: showExternal });

  const hint = showCamera && showExternal
    ? TEXT.HINT_BOTH
    : showCamera
      ? TEXT.HINT_CAMERA
      : TEXT.HINT_EXTERNAL;

  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-6 p-6">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={() => router.back()}
        className="self-start text-muted-foreground"
      >
        <ArrowLeft />
        {TEXT.BTN_BACK}
      </Button>

      <div className="text-center">
        <h2 className="mb-1.5 font-heading text-xl font-bold text-foreground">
          {TEXT.TITLE}
        </h2>
        <p className="text-sm text-muted-foreground">{hint}</p>
      </div>

      {denial && (
        <div
          role="alert"
          className="flex w-full items-start gap-2 rounded-lg border-2 border-state-denied-border bg-state-denied px-4 py-3 text-sm text-state-denied-foreground"
        >
          <AlertCircle aria-hidden className="mt-0.5 size-4 shrink-0 text-state-denied-icon" />
          <div className="flex flex-col gap-1">
            <span className="font-semibold">
              {TEXT.DENIED}
              {denial.reason ? ` — ${denial.reason}` : ""}
            </span>
            <span>{denial.identifier}</span>
            <Link
              href={`/holders/${encodeURIComponent(denial.holderCode)}`}
              className="underline underline-offset-2"
            >
              {TEXT.VIEW_HOLDER}
            </Link>
          </div>
        </div>
      )}

      {showCamera && (
        <div className="w-full overflow-hidden rounded-2xl bg-neutral-950 p-4">
          <QRScanner onScan={handleScan} />
        </div>
      )}

      {showExternal && !showCamera && (
        <div className="flex w-full flex-col items-center gap-3 rounded-xl border-2 border-dashed border-border bg-muted/40 px-10 py-12 text-center text-sm text-muted-foreground">
          <Radio aria-hidden className="size-6 animate-pulse" strokeWidth={1.8} />
          {TEXT.READY}
        </div>
      )}
    </div>
  );
}
