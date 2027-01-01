import { notFound } from "next/navigation";
import { gabarito } from "@/proposal2/fonts";
import { Studio } from "@/proposal2/three/studio/Studio";

/**
 * Workshop where the still 3D images are rendered. It exists only in
 * development; see scripts/render-scenes.mjs.
 */
export default function StudioPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <Studio fontFamily={gabarito.style.fontFamily} />;
}
