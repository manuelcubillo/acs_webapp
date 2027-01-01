"use client";

import type { ThreeElements } from "@react-three/fiber";
import { useMemo } from "react";
import { CatmullRomCurve3, Vector3 } from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

export type Vec3 = [x: number, y: number, z: number];
type GroupProps = ThreeElements["group"];

/** The one finish of every figure: smooth, slightly glossy plastic. */
export function Paint({ color }: { color: string }) {
  return (
    <meshPhysicalMaterial color={color} roughness={0.38} clearcoat={0.55} clearcoatRoughness={0.22} />
  );
}

interface BoxProps extends Omit<GroupProps, "color"> {
  size: Vec3;
  radius?: number;
  color: string;
}

/** Box with soft edges, centred on its origin. */
export function Box({ size, radius = 0.08, color, ...group }: BoxProps) {
  const [width, height, depth] = size;
  const geometry = useMemo(
    () => new RoundedBoxGeometry(width, height, depth, 5, radius),
    [width, height, depth, radius],
  );
  return (
    <group {...group}>
      <mesh geometry={geometry} castShadow receiveShadow>
        <Paint color={color} />
      </mesh>
    </group>
  );
}

interface BallProps extends Omit<GroupProps, "color"> {
  r: number;
  color: string;
}

export function Ball({ r, color, ...group }: BallProps) {
  return (
    <group {...group}>
      <mesh castShadow receiveShadow>
        <sphereGeometry args={[r, 36, 24]} />
        <Paint color={color} />
      </mesh>
    </group>
  );
}

interface TubeProps {
  points: Vec3[];
  r: number;
  color: string;
}

/** Round stroke through the given points, with round ends. */
export function Tube({ points, r, color }: TubeProps) {
  const curve = useMemo(
    () => new CatmullRomCurve3(points.map((point) => new Vector3(...point))),
    [points],
  );
  return (
    <group>
      <mesh castShadow receiveShadow>
        <tubeGeometry args={[curve, 48, r, 16]} />
        <Paint color={color} />
      </mesh>
      <Ball r={r} color={color} position={points[0]} />
      <Ball r={r} color={color} position={points[points.length - 1]} />
    </group>
  );
}
