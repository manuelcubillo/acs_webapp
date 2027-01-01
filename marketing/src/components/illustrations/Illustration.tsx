import { cn } from "@/lib/cn";

interface IllustrationProps {
  /** Drawing size in its own units. Text of 17 units or more stays legible on phones. */
  width: number;
  height: number;
  /** What the drawing explains, for people who cannot see it. */
  description: string;
  className?: string;
  children: React.ReactNode;
}

/** Frame of every drawing: one accessible image, whatever it has inside. */
export function Illustration({ width, height, description, className, children }: IllustrationProps) {
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={description}
      className={cn("block h-auto w-full", className)}
    >
      {children}
    </svg>
  );
}
