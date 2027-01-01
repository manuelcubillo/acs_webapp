"use client";

import { Canvas, useFrame } from "@react-three/fiber";
import { Suspense } from "react";
import { NoToneMapping, type PerspectiveCamera } from "three";
import type { SceneFrame } from "@/components/hero/timeline";
import { Stage } from "../Stage";
import { HeroWorld } from "./HeroWorld";

/** Camera shared by the live scene and its still image. */
export const HERO_CAMERA = { position: [-6.2, 12.5, 19.5] as const, target: [0.4, 0.1, 1.25] as const, fov: 26 };
/** Width of the scene, in world units at the target, that must always fit. */
const FRAMED_WIDTH = 15.8;

interface HeroCanvasProps {
  frame: SceneFrame;
  isRunning: boolean;
  /** Called once the first image is on screen. */
  onReady?: () => void;
  /** Keeps the drawing readable, which only the studio needs. */
  preserveDrawingBuffer?: boolean;
}

export function HeroCanvas({ frame, isRunning, onReady, preserveDrawingBuffer = false }: HeroCanvasProps) {
  return (
    <Canvas
      shadows="percentage"
      dpr={[1, 2]}
      frameloop={isRunning ? "always" : "demand"}
      camera={{ position: [...HERO_CAMERA.position], fov: HERO_CAMERA.fov }}
      gl={{ alpha: true, antialias: true, toneMapping: NoToneMapping, preserveDrawingBuffer }}
    >
      <FitCamera followPointer={isRunning} />
      <Stage />
      <Suspense fallback={null}>
        <HeroWorld frame={frame} isRunning={isRunning} />
        {onReady && <ReadySignal onReady={onReady} />}
      </Suspense>
    </Canvas>
  );
}

/** Keeps the whole diorama in view whatever the shape of its box. */
function FitCamera({ followPointer }: { followPointer: boolean }) {
  useFrame(({ camera, size, pointer }) => {
    const perspective = camera as PerspectiveCamera;
    const distance = Math.hypot(
      ...HERO_CAMERA.position.map((value, axis) => value - HERO_CAMERA.target[axis]),
    );
    const byWidth = 2 * Math.atan(FRAMED_WIDTH / (2 * distance * (size.width / size.height)));
    const fov = Math.max((byWidth * 180) / Math.PI, HERO_CAMERA.fov);
    if (Math.abs(perspective.fov - fov) > 0.01) {
      perspective.fov = fov;
      perspective.updateProjectionMatrix();
    }
    if (followPointer) {
      // The view leans a little towards the pointer, which reveals the depth.
      const [x, y, z] = HERO_CAMERA.position;
      perspective.position.x += (x + pointer.x * 1.6 - perspective.position.x) * 0.05;
      perspective.position.y += (y + pointer.y * 0.9 - perspective.position.y) * 0.05;
      perspective.position.z = z;
    }
    perspective.lookAt(...HERO_CAMERA.target);
  }, -1);
  return null;
}

/** Mounts after the textures: its first frame is the first complete image. */
function ReadySignal({ onReady }: { onReady: () => void }) {
  useFrame(({ clock }) => {
    if (clock.elapsedTime >= 0) onReady();
  });
  return null;
}
