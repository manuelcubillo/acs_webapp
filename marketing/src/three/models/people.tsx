"use client";

import { PALETTE } from "../palette";
import { Ball, Box, Paint, Tube, type Vec3 } from "./primitives";

/** Hoisted so the tubes are built once, not on every render. */
const ARM_HOLDING: Vec3[] = [
  [0.27, 0.74, 0],
  [0.34, 0.6, 0.16],
  [0.2, 0.62, 0.38],
];
const ARM_RELAXED: Vec3[] = [
  [-0.27, 0.74, 0],
  [-0.38, 0.58, 0.02],
  [-0.36, 0.4, 0.08],
];
const ARM_RAISED: Vec3[] = [
  [0.26, 0.76, 0],
  [0.46, 0.92, 0.04],
  [0.54, 1.16, 0.08],
];

interface PersonProps {
  top: string;
  hair: string;
  /** What the right hand does. */
  gesture?: "pass" | "wave" | "reader";
}

/** Toy figure about 1.4 tall, feet on the origin and facing +z. */
export function Person({ top, hair, gesture = "pass" }: PersonProps) {
  return (
    <group>
      <mesh position={[0, 0.46, 0]} castShadow receiveShadow>
        <capsuleGeometry args={[0.28, 0.36, 12, 32]} />
        <Paint color={top} />
      </mesh>
      <Tube points={ARM_RELAXED} r={0.075} color={PALETTE.skin} />
      <Tube points={gesture === "wave" ? ARM_RAISED : ARM_HOLDING} r={0.075} color={PALETTE.skin} />
      {gesture === "pass" && (
        <Box
          size={[0.34, 0.24, 0.035]}
          radius={0.015}
          color={PALETTE.white}
          position={[0.16, 0.72, 0.46]}
          rotation={[-0.5, 0, 0]}
        />
      )}
      {gesture === "reader" && (
        <Box
          size={[0.2, 0.34, 0.06]}
          radius={0.028}
          color={PALETTE.navy}
          position={[0.16, 0.72, 0.46]}
          rotation={[-0.5, 0, 0]}
        />
      )}
      <PersonHead hair={hair} />
    </group>
  );
}

/** Head with a cap of hair and two eyes. */
function PersonHead({ hair }: { hair: string }) {
  return (
    <group position={[0, 1.13, 0]}>
      <Ball r={0.27} color={PALETTE.skin} />
      <mesh position={[0, 0.02, -0.02]} rotation={[-0.45, 0, 0]} castShadow>
        <sphereGeometry args={[0.295, 36, 20, 0, Math.PI * 2, 0, Math.PI * 0.52]} />
        <Paint color={hair} />
      </mesh>
      <Ball r={0.032} color={PALETTE.navy} position={[-0.095, -0.03, 0.25]} />
      <Ball r={0.032} color={PALETTE.navy} position={[0.095, -0.03, 0.25]} />
    </group>
  );
}
