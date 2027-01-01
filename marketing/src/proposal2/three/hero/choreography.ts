import type { ScenePhase } from "@/components/hero/timeline";
import type { Vec3 } from "../models/primitives";

/**
 * Where each character of the 3D cover is at any moment. Same script as the
 * first proposal (`components/hero/timeline.ts`), different movements. Pure
 * functions: the scene only copies the result into its objects.
 */

const STREET: Vec3 = [2.9, -0.33, 7];
const GATE: Vec3 = [2.9, -0.33, 4.5];
const DECK: Vec3 = [2.9, 0, 2.1];
const POOL_EDGE: Vec3 = [1.7, 0, 0.9];
/** Inside the swimming ring. Exported because the ring waits there. */
export const RING: Vec3 = [-0.55, -0.62, 0.55];

export interface Pose {
  position: Vec3;
  /** Turn around the vertical axis; 0 faces the viewer. */
  heading: number;
  scale: number;
  walking: boolean;
}

const HIDDEN: Pose = { position: STREET, heading: Math.PI, scale: 0, walking: false };
const AT_GATE: Pose = { position: GATE, heading: Math.PI, scale: 1, walking: false };
const IN_RING: Pose = { position: RING, heading: -0.35, scale: 1, walking: false };

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const smooth = (value: number) => value * value * (3 - 2 * value);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

function between(a: Vec3, b: Vec3, t: number): Vec3 {
  return [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
}

/** Heading of someone who walks from a to b. */
const towards = (a: Vec3, b: Vec3) => Math.atan2(b[0] - a[0], b[2] - a[2]);

function walk(a: Vec3, b: Vec3, t: number): Pose {
  return { position: between(a, b, smooth(t)), heading: towards(a, b), scale: 1, walking: t < 1 };
}

/** @param t Share of the phase already played, from 0 to 1. */
export function residentPose(phase: ScenePhase, t: number): Pose {
  switch (phase) {
    case "arrive":
      return walk(STREET, GATE, t);
    case "read":
    case "granted":
      return AT_GATE;
    case "enter":
      return enter(t);
    case "guest-leave":
      // Makes room for the next resident at the very end of the loop.
      return { ...IN_RING, scale: 1 - smooth(clamp01((t - 0.8) / 0.2)) };
    default:
      return IN_RING;
  }
}

/** Through the gate, across the deck and a jump into the ring. */
function enter(t: number): Pose {
  if (t < 0.38) return walk(GATE, DECK, t / 0.38);
  if (t < 0.62) return walk(DECK, POOL_EDGE, (t - 0.38) / 0.24);

  const flight = clamp01((t - 0.62) / 0.26);
  const position = between(POOL_EDGE, RING, flight);
  position[1] += Math.sin(flight * Math.PI) * 1.5;
  return {
    position,
    heading: mix(towards(POOL_EDGE, RING), IN_RING.heading, flight),
    scale: 1,
    walking: false,
  };
}

/** @param t Share of the phase already played, from 0 to 1. */
export function guestPose(phase: ScenePhase, t: number): Pose {
  switch (phase) {
    case "guest-arrive":
      return walk(STREET, GATE, t);
    case "guest-read":
    case "denied":
      return AT_GATE;
    case "guest-leave":
      return t < 0.9 ? walk(GATE, STREET, t / 0.9) : HIDDEN;
    default:
      return HIDDEN;
  }
}
