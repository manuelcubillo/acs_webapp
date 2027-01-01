"use client";

import { Pause, Play } from "lucide-react";
import dynamic from "next/dynamic";
import Image from "next/image";
import { useCallback, useRef, useState } from "react";
import { ScanPanel } from "@/components/hero/ScanPanel";
import { useSceneTimeline } from "@/components/hero/useSceneTimeline";
import { HERO } from "@/content/home";
import { cn } from "@/lib/cn";
import poster from "../images/portada.webp";
import { useCanRender3d } from "./useCanRender3d";

/** Three.js is most of this page's JavaScript: it loads after everything else. */
const HeroCanvas = dynamic(
  () => import("../three/hero/HeroCanvas").then((module) => module.HeroCanvas),
  { ssr: false },
);

/**
 * The live scene. Its first frame is a picture with the same camera, which
 * also stays for reduced motion and for browsers without WebGL.
 */
export function HeroStage() {
  const scene = useRef<HTMLDivElement>(null);
  const canRender3d = useCanRender3d();
  const [isLoaded, setIsLoaded] = useState(false);
  const markLoaded = useCallback(() => setIsLoaded(true), []);
  const isLive = canRender3d && isLoaded;
  const { frame, isPlaying, isRunning, canPlay, toggle } = useSceneTimeline(scene, isLive);

  return (
    <div
      ref={scene}
      className="relative -mx-5 -mb-10 aspect-[1000/760] sm:mx-0 lg:-mt-10 lg:-mr-16 lg:-mb-24 xl:-mr-28"
    >
      <p className="sr-only">{HERO.sceneDescription}</p>
      <Image
        src={poster}
        alt=""
        preload
        sizes="(min-width: 64rem) 60rem, 100vw"
        className={cn("size-full", isLive && "invisible")}
      />
      {canRender3d && (
        <div aria-hidden="true" className={cn("absolute inset-0", !isLoaded && "opacity-0")}>
          <HeroCanvas frame={frame} isRunning={isRunning} onReady={markLoaded} />
        </div>
      )}
      <div className="absolute bottom-[3%] left-5 w-72 max-sm:-bottom-32 sm:left-0 sm:w-80 lg:bottom-[20%] lg:-left-[43%]">
        <ScanPanel frame={frame} />
      </div>
      {isLive && canPlay && (
        <button
          type="button"
          onClick={toggle}
          aria-label={isPlaying ? HERO.pause : HERO.play}
          className="absolute top-0 right-5 grid size-12 place-items-center rounded-full bg-white shadow-md shadow-ink/20 hover:bg-tile lg:top-[8%] lg:right-20"
        >
          {isPlaying ? <Pause className="size-5" /> : <Play className="size-5" />}
        </button>
      )}
    </div>
  );
}
