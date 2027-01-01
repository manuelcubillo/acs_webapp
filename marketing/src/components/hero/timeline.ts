/**
 * Script of the hero animation: what happens, in which order and for how long.
 * Pure data and functions; rendering lives in the components.
 */

/** Steps of one loop. A resident gets in, then a guest without passes does not. */
export const SCENE_STEPS = [
  { phase: "arrive", duration: 1900 },
  { phase: "read", duration: 800 },
  { phase: "granted", duration: 1700 },
  { phase: "enter", duration: 3000 },
  { phase: "guest-arrive", duration: 1700 },
  { phase: "guest-read", duration: 800 },
  { phase: "denied", duration: 2600 },
  { phase: "guest-leave", duration: 1500 },
] as const;

export type ScenePhase = (typeof SCENE_STEPS)[number]["phase"];

export interface ScenePosition {
  /** Index in SCENE_STEPS. */
  step: number;
  /** Completed loops; picks the resident and the starting count. */
  loop: number;
}

/** Still frame for reduced motion, and the first paint: access just granted. */
export const STILL_POSITION: ScenePosition = { step: 2, loop: 0 };

export interface Visitor {
  name: string;
  detail: string;
}

/** Invented residents, one per loop. */
const RESIDENTS: readonly Visitor[] = [
  { name: "Lucía Romero", detail: "Portal 3, 2.º B" },
  { name: "Tomás Gil", detail: "Portal 1, 4.º A" },
  { name: "Nuria Campos", detail: "Portal 5, 1.º C" },
];

const GUEST: Visitor = { name: "Pase de invitado", detail: "0 invitaciones" };

/** People inside when the first loop starts. */
const STARTING_COUNT = 46;

export type ScanResult = "waiting" | "reading" | "granted" | "denied";

export interface SceneFrame {
  phase: ScenePhase;
  result: ScanResult;
  /** Person on the screen; null while it waits for a pass. */
  visitor: Visitor | null;
  insideCount: number;
}

const RESULT_BY_PHASE: Record<ScenePhase, ScanResult> = {
  arrive: "waiting",
  read: "reading",
  granted: "granted",
  enter: "granted",
  "guest-arrive": "waiting",
  "guest-read": "reading",
  denied: "denied",
  "guest-leave": "denied",
};

/** Next position, starting a new loop after the last step. */
export function advance({ step, loop }: ScenePosition): ScenePosition {
  return step + 1 < SCENE_STEPS.length
    ? { step: step + 1, loop }
    : { step: 0, loop: loop + 1 };
}

/** Everything the components need to draw a position. */
export function getFrame({ step, loop }: ScenePosition): SceneFrame {
  const { phase } = SCENE_STEPS[step];
  const result = RESULT_BY_PHASE[phase];
  const round = loop % RESIDENTS.length;
  const isGuestTurn = step >= 4;
  const hasEntered = step >= 3;

  return {
    phase,
    result,
    visitor:
      result === "granted" || result === "denied"
        ? isGuestTurn
          ? GUEST
          : RESIDENTS[round]
        : null,
    insideCount: STARTING_COUNT + round + (hasEntered ? 1 : 0),
  };
}
