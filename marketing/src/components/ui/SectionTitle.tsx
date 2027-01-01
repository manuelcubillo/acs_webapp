import { cn } from "@/lib/cn";

/** Second-level heading with the scale used across the page. */
export function SectionTitle({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <h2 className={cn("text-[clamp(1.875rem,3.2vw,2.75rem)] leading-[1.12]", className)}>
      {children}
    </h2>
  );
}
