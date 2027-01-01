import { cn } from "@/lib/cn";

/** Second-level heading with the scale used across the page. */
export function SectionTitle({ className, children }: { className?: string; children: React.ReactNode }) {
  return <h2 className={cn("text-[clamp(2.5rem,5.4vw,4.75rem)] leading-[0.98]", className)}>{children}</h2>;
}
