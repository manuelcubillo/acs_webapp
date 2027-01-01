"use client";

import { Pause, Play } from "lucide-react";
import { useRef } from "react";
import { HERO } from "@/content/home";
import { PoolScene } from "./PoolScene";
import { ScanPanel } from "./ScanPanel";
import { useSceneTimeline } from "./useSceneTimeline";

/** Animated half of the hero: the deck, the gate and the result of each scan. */
export function HeroScene() {
  const scene = useRef<HTMLDivElement>(null);
  const { frame, isPlaying, canPlay, toggle } = useSceneTimeline(scene);

  return (
    <div
      ref={scene}
      className="relative ml-[14%] h-[30rem] rounded-tl-[2.5rem] border-t-[10px] border-l-[10px] border-white sm:h-[38rem] lg:ml-0 lg:h-full lg:min-h-[42rem]"
    >
      <p className="sr-only">{HERO.sceneDescription}</p>
      <PoolScene frame={frame} isPaused={!isPlaying} />
      <div className="absolute right-4 bottom-5 -left-[8%] sm:right-auto sm:left-6 sm:w-80 lg:bottom-8 lg:left-8">
        <ScanPanel frame={frame} />
      </div>
      {canPlay && (
        <button
          type="button"
          onClick={toggle}
          aria-label={isPlaying ? HERO.pause : HERO.play}
          className="absolute top-4 right-4 grid size-11 place-items-center rounded-full bg-white text-ink shadow-md shadow-ink/20 hover:bg-tile"
        >
          {isPlaying ? <Pause className="size-5" /> : <Play className="size-5" />}
        </button>
      )}
    </div>
  );
}
