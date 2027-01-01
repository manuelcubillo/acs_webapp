import { cn } from "@/lib/cn";

/** Shared look of links and submit buttons that act as the next step. */
export const BUTTON_BASE =
  "inline-flex min-h-12 items-center justify-center rounded-lg px-6 py-3 text-lg font-semibold transition-colors";

export const BUTTON_VARIANTS = {
  /** Main action. One per group. */
  primary: "bg-parasol text-ink hover:bg-parasol-strong",
  /** Second action over the water. */
  onWater: "border-2 border-white text-white hover:bg-white hover:text-water-deep",
} as const;

interface ButtonLinkProps {
  href: string;
  variant?: keyof typeof BUTTON_VARIANTS;
  className?: string;
  children: React.ReactNode;
}

export function ButtonLink({ href, variant = "primary", className, children }: ButtonLinkProps) {
  return (
    <a href={href} className={cn(BUTTON_BASE, BUTTON_VARIANTS[variant], className)}>
      {children}
    </a>
  );
}
