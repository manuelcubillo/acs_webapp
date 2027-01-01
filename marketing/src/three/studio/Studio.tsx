"use client";

import { Canvas, useFrame } from "@react-three/fiber";
import { Suspense, useEffect, useState, useSyncExternalStore } from "react";
import { NoToneMapping } from "three";
import { getFrame, STILL_POSITION } from "@/components/hero/timeline";
import { HeroCanvas } from "../hero/HeroCanvas";
import { Stage } from "../Stage";
import { STILLS, type StillName } from "./stills";

declare global {
  interface Window {
    /** Set when the image is complete; the render script waits for it. */
    studioReady?: boolean;
  }
}

/** Shows one scene at its final size: /estudio-3d?escena=presencia */
export function Studio({ fontFamily }: { fontFamily: string }) {
  const [isFontReady, setIsFontReady] = useState(false);
  useEffect(() => {
    // The rest of the list is a local fallback that may not exist here, and a
    // missing one makes the whole load fail.
    const [family] = fontFamily.split(",");
    document.body.style.setProperty("--studio-font", family);
    Promise.all([500, 700].map((weight) => document.fonts.load(`${weight} 64px ${family}`))).then(() =>
      setIsFontReady(true),
    );
  }, [fontFamily]);

  const name = useSyncExternalStore(
    () => () => {},
    () => new URLSearchParams(window.location.search).get("escena"),
    () => null,
  );
  if (!name || !isFontReady) return null;

  const isHero = name === "portada";
  const still = isHero ? null : STILLS[name as StillName];
  const [width, height] = still?.size ?? [1000, 760];

  return (
    <div style={{ width, height }}>
      {still ? (
        <Canvas
          shadows="percentage"
          dpr={2}
          camera={{ position: still.camera, fov: still.fov }}
          gl={{ alpha: true, antialias: true, toneMapping: NoToneMapping, preserveDrawingBuffer: true }}
          onCreated={({ camera }) => camera.lookAt(...still.target)}
        >
          <Stage />
          <Suspense fallback={null}>
            {still.render()}
            <Ready />
          </Suspense>
        </Canvas>
      ) : (
        <HeroCanvas
          frame={getFrame(STILL_POSITION)}
          isRunning={false}
          onReady={markReady}
          preserveDrawingBuffer
        />
      )}
    </div>
  );
}

function markReady() {
  window.studioReady = true;
}

/** Waits a few frames so the light and the shadows are in place. */
function Ready() {
  useFrame(({ clock }) => {
    if (clock.elapsedTime > 0.5) markReady();
  });
  return null;
}
