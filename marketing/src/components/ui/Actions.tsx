import { ANCHORS } from "@/config/site";
import { CTA } from "@/content/home";
import { cn } from "@/lib/cn";

const BUTTON =
  "inline-flex min-h-14 items-center justify-center rounded-full px-5 py-3 text-lg sm:px-7 font-bold transition-colors";

/** The two actions of the site, side by side, on a coloured section. */
export function Actions({ className }: { className?: string }) {
  return (
    <div className={cn("flex flex-wrap gap-3", className)}>
      <a href={`#${ANCHORS.demo}`} className={cn(BUTTON, "bg-ink text-white hover:bg-cobalt")}>
        {CTA.demo}
      </a>
      <a href={`#${ANCHORS.contact}`} className={cn(BUTTON, "bg-white text-ink hover:bg-tile")}>
        {CTA.contact}
      </a>
    </div>
  );
}
