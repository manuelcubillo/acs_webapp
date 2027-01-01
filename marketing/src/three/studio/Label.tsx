"use client";

import { useMemo } from "react";
import { CanvasTexture, SRGBColorSpace } from "three";
import { PALETTE } from "../palette";

/** Pixels of text height. High, because these images are seen up close. */
const RESOLUTION = 160;

interface LabelProps {
  text: string;
  /** Left end and vertical centre, on the front of a pass. */
  x: number;
  y: number;
  z?: number;
  /** Height of the letters' line, in world units. */
  size: number;
  weight?: number;
  color?: string;
}

/** Text printed on a figure. The studio loads the font before mounting it. */
export function Label({ text, x, y, z = 0.004, size, weight = 700, color = PALETTE.navy }: LabelProps) {
  const { texture, ratio } = useMemo(() => {
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (!context) throw new Error("The studio needs a 2D canvas.");

    const family = getComputedStyle(document.body).getPropertyValue("--studio-font") || "sans-serif";
    const font = `${weight} ${RESOLUTION * 0.8}px ${family}`;
    context.font = font;
    canvas.width = Math.ceil(context.measureText(text).width) + 8;
    canvas.height = Math.round(RESOLUTION * 1.2);
    // Resizing a canvas resets its state.
    context.font = font;
    context.textBaseline = "middle";
    context.fillStyle = color;
    context.fillText(text, 4, canvas.height / 2);

    const image = new CanvasTexture(canvas);
    image.colorSpace = SRGBColorSpace;
    image.anisotropy = 8;
    return { texture: image, ratio: canvas.width / canvas.height };
  }, [text, weight, color]);

  const height = size * 1.2;
  return (
    <mesh position={[x + (height * ratio) / 2, y, z]}>
      <planeGeometry args={[height * ratio, height]} />
      <meshBasicMaterial map={texture} transparent toneMapped={false} />
    </mesh>
  );
}
