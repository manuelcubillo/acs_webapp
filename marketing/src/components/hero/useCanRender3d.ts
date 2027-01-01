"use client";

import { useSyncExternalStore } from "react";

/** Asked once: creating a WebGL context is not free. */
let answer: boolean | undefined;

function canRender3d(): boolean {
  answer ??=
    !window.matchMedia("(prefers-reduced-motion: reduce)").matches &&
    Boolean(document.createElement("canvas").getContext("webgl2"));
  return answer;
}

/** True when a moving 3D scene is both possible and welcome. */
export function useCanRender3d(): boolean {
  return useSyncExternalStore(
    () => () => {},
    canRender3d,
    () => false,
  );
}
