"use client";

import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import type { Group } from "three";
import { SCENE_STEPS, type ScenePhase, type SceneFrame } from "@/components/hero/timeline";
import { GateArch, ReaderStand, ResultBadge } from "../models/access";
import { Person } from "../models/people";
import { Flamingo, Hedge, Lounger, Parasol, PoolDeck, SwimRing } from "../models/pool";
import { Box } from "../models/primitives";
import { PALETTE } from "../palette";
import { guestPose, residentPose, RING, type Pose } from "./choreography";

/** Seconds that each phase lasts. */
const SECONDS = Object.fromEntries(
  SCENE_STEPS.map(({ phase, duration }) => [phase, duration / 1000]),
) as Record<ScenePhase, number>;

interface HeroWorldProps {
  frame: SceneFrame;
  isRunning: boolean;
}

/** The pool, its entrance and the people who come and go. */
export function HeroWorld({ frame, isRunning }: HeroWorldProps) {
  const resident = useRef<Group>(null);
  const guest = useRef<Group>(null);
  const badge = useRef<Group>(null);
  const float = useRef<Group>(null);
  const flamingo = useRef<Group>(null);
  /** Time played in the current phase and since the start, in seconds. */
  const clock = useRef({ phase: frame.phase, played: 0, total: 0 });
  const showBadge = frame.result === "granted" || frame.result === "denied";

  useFrame((_, delta) => {
    const time = clock.current;
    if (time.phase !== frame.phase) {
      time.phase = frame.phase;
      time.played = 0;
    }
    if (isRunning) {
      // A tab that was in the background reports one huge step.
      const step = Math.min(delta, 0.05);
      time.played += step;
      time.total += step;
    }

    const share = Math.min(1, time.played / SECONDS[frame.phase]);
    const bob = Math.sin(time.total * 1.6) * 0.045;

    if (resident.current) applyPose(resident.current, residentPose(frame.phase, share), time.total);
    if (guest.current) applyPose(guest.current, guestPose(frame.phase, share), time.total);
    if (float.current) float.current.position.y = -0.1 + bob;
    if (flamingo.current) {
      flamingo.current.position.y = -0.02 - bob;
      flamingo.current.rotation.y = 0.5 + Math.sin(time.total * 0.5) * 0.18;
    }
    if (badge.current) {
      const target = showBadge ? 1 : 0;
      const next = badge.current.scale.x + (target - badge.current.scale.x) * 0.22;
      badge.current.scale.setScalar(isRunning ? Math.max(0.0001, next) : Math.max(0.0001, target));
      badge.current.position.y = 3.3 + bob;
    }
  });

  return (
    <group>
      <PoolDeck size={[11, 7.2]} pool={{ x: -1.7, z: -0.5, width: 5.6, depth: 4.2 }} />
      {/* Street that leads to the gate */}
      <Box size={[4.2, 0.5, 3.9]} radius={0.24} color={PALETTE.cobalt} position={[3.3, -0.62, 5.45]} />
      <Box size={[1.5, 0.08, 3.6]} radius={0.035} color={PALETTE.white} position={[2.9, -0.37, 5.45]} />

      <group position={[2.9, 0, 3.25]}>
        <GateArch color={PALETTE.sun} />
      </group>
      <group position={[-5.15, 0, 3.2]}>
        <Hedge length={6.9} />
      </group>
      <group position={[4.1, 0, 3.2]}>
        <Hedge length={1.1} />
      </group>

      <group position={[2.35, 0, -2.1]}>
        <Lounger towel={PALETTE.sun} />
      </group>
      <group position={[4.55, 0, -2.1]}>
        <Lounger towel={PALETTE.flamingo} />
      </group>
      <group position={[3.45, 0, -2.5]}>
        <Parasol />
      </group>
      <group position={[-4.9, 0, -2.95]}>
        <Parasol color={PALETTE.cobalt} />
      </group>

      <group ref={flamingo} position={[-3.1, 0, -1.2]}>
        <Flamingo />
      </group>
      <group ref={float} position={[RING[0], -0.1, RING[2]]}>
        <SwimRing color={PALETTE.sun} r={0.56} />
      </group>

      <group position={[3.95, -0.33, 4.35]} rotation={[0, -0.25, 0]}>
        <ReaderStand />
      </group>
      <group position={[4.85, -0.33, 4.6]} rotation={[0, -0.75, 0]}>
        <Person top={PALETTE.cobalt} hair={PALETTE.navy} gesture="wave" />
      </group>

      <group ref={resident}>
        <Person top={PALETTE.flamingo} hair={PALETTE.navy} />
      </group>
      <group ref={guest}>
        <Person top={PALETTE.leaf} hair="#8a3b12" />
      </group>

      <group ref={badge} position={[2.9, 3.3, 3.3]} rotation={[-0.25, -0.35, 0]}>
        <ResultBadge granted={frame.result !== "denied"} />
      </group>
    </group>
  );
}

/** Copies a pose into an object, with a hop on each step of a walk. */
function applyPose(object: Group, pose: Pose, time: number) {
  const [x, y, z] = pose.position;
  const hop = pose.walking ? Math.abs(Math.sin(time * 9)) * 0.12 : 0;
  object.position.set(x, y + hop, z);
  object.rotation.set(0, pose.heading, pose.walking ? Math.sin(time * 9) * 0.06 : 0);
  object.scale.setScalar(pose.scale);
  object.visible = pose.scale > 0.01;
}
