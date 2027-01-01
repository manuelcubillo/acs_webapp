import Image from "next/image";
import { cn } from "@/lib/cn";

interface ScreenshotProps {
  image: { src: string; width: number; height: number; alt: string };
  /** `sizes` hint for the responsive image. */
  sizes: string;
  className?: string;
}

/** Capture of the product, always with invented data. */
export function Screenshot({ image, sizes, className }: ScreenshotProps) {
  return (
    <Image
      src={image.src}
      width={image.width}
      height={image.height}
      alt={image.alt}
      sizes={sizes}
      className={cn("h-auto w-full rounded-lg ring-1 ring-tile-line", className)}
    />
  );
}
