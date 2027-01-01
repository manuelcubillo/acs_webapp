"use client";

import { useEffect, useState, useSyncExternalStore, type RefObject } from "react";
import {
  advance,
  getFrame,
  SCENE_STEPS,
  STILL_POSITION,
  type SceneFrame,
} from "./timeline";

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

function subscribeToReducedMotion(onChange: () => void): () => void {
  const query = window.matchMedia(REDUCED_MOTION);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

export interface SceneTimeline {
  frame: SceneFrame;
  isPlaying: boolean;
  /** True while time advances: playing, on screen and with motion allowed. */
  isRunning: boolean;
  /** False when the visitor asked for reduced motion: there is nothing to pause. */
  canPlay: boolean;
  toggle: () => void;
}

/**
 * Advances the hero scene. It stops while the scene is off screen, when the
 * visitor pauses it, and always under reduced motion. `isReady` holds it on the
 * still frame until whatever draws it has loaded.
 */
export function useSceneTimeline(scene: RefObject<HTMLElement | null>, isReady = true): SceneTimeline {
  const reducedMotion = useSyncExternalStore(
    subscribeToReducedMotion,
    () => window.matchMedia(REDUCED_MOTION).matches,
    () => true,
  );
  const [position, setPosition] = useState(STILL_POSITION);
  const [isPaused, setIsPaused] = useState(false);
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    if (!scene.current) return;
    const observer = new IntersectionObserver(([entry]) =>
      setIsVisible(entry.isIntersecting),
    );
    observer.observe(scene.current);
    return () => observer.disconnect();
  }, [scene]);

  const isRunning = isReady && isVisible && !isPaused && !reducedMotion;

  useEffect(() => {
    if (!isRunning) return;
    const timer = setTimeout(
      () => setPosition(advance),
      SCENE_STEPS[position.step].duration,
    );
    return () => clearTimeout(timer);
  }, [isRunning, position]);

  return {
    frame: getFrame(reducedMotion ? STILL_POSITION : position),
    isPlaying: !isPaused,
    isRunning,
    canPlay: !reducedMotion,
    toggle: () => setIsPaused((paused) => !paused),
  };
}
