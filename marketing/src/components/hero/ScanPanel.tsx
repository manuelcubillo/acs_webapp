import { CircleCheck, CircleX, ScanLine, Users } from "lucide-react";
import { SCAN_PANEL } from "@/content/home";
import { cn } from "@/lib/cn";
import type { ScanResult, SceneFrame } from "./timeline";

/** Look of the screen for each result. Colour never goes without icon and text. */
const LOOK: Record<ScanResult, { title: string; surface: string; text: string; Icon: typeof ScanLine }> = {
  waiting: { title: SCAN_PANEL.waiting, surface: "bg-white", text: "text-ink", Icon: ScanLine },
  reading: { title: SCAN_PANEL.reading, surface: "bg-white", text: "text-ink", Icon: ScanLine },
  granted: {
    title: SCAN_PANEL.granted,
    surface: "bg-granted-soft",
    text: "text-granted",
    Icon: CircleCheck,
  },
  denied: {
    title: SCAN_PANEL.denied,
    surface: "bg-denied-soft",
    text: "text-denied",
    Icon: CircleX,
  },
};

/** The screen of whoever controls the entrance. Hidden from screen readers:
    the scene has one description instead of an endless stream of changes. */
export function ScanPanel({ frame }: { frame: SceneFrame }) {
  const { title, surface, text, Icon } = LOOK[frame.result];

  return (
    <div
      aria-hidden="true"
      className="overflow-hidden rounded-xl bg-white text-ink shadow-[0_18px_40px_-12px] shadow-ink/45 ring-4 ring-ink"
    >
      <div className={cn("flex min-h-28 items-center gap-4 p-5 transition-colors", surface)}>
        <Icon className={cn("size-12 shrink-0", text)} strokeWidth={1.75} />
        <div className="min-w-0 leading-tight">
          <p className={cn("text-xl font-bold", text)}>{title}</p>
          <p className="mt-1 text-base">
            {frame.visitor ? (
              <>
                <span className="block font-semibold">{frame.visitor.name}</span>
                <span className="block text-ink-soft">{frame.visitor.detail}</span>
              </>
            ) : (
              <span className="text-ink-soft">{SCAN_PANEL.waitingHint}</span>
            )}
          </p>
        </div>
      </div>
      <p className="flex items-center gap-2 border-t border-tile-line px-5 py-3 text-base">
        <Users className="size-5 text-ink-soft" />
        <span className="font-bold tabular-nums">{frame.insideCount}</span>
        {SCAN_PANEL.inside}
      </p>
    </div>
  );
}
