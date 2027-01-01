"use client";

import { useLoader } from "@react-three/fiber";
import { useMemo } from "react";
import { DoubleSide, Path, RepeatWrapping, Shape, TextureLoader } from "three";
import { PALETTE } from "../palette";
import { Ball, Box, Paint, Tube, type Vec3 } from "./primitives";

/** Draws a rounded rectangle centred on cx, cy into a shape or a hole. */
function traceRoundedRect(path: Path, cx: number, cy: number, w: number, h: number, r: number) {
  const left = cx - w / 2;
  const right = cx + w / 2;
  const bottom = cy - h / 2;
  const top = cy + h / 2;
  path.moveTo(left + r, bottom);
  path.lineTo(right - r, bottom);
  path.absarc(right - r, bottom + r, r, -Math.PI / 2, 0, false);
  path.lineTo(right, top - r);
  path.absarc(right - r, top - r, r, 0, Math.PI / 2, false);
  path.lineTo(left + r, top);
  path.absarc(left + r, top - r, r, Math.PI / 2, Math.PI, false);
  path.lineTo(left, bottom + r);
  path.absarc(left + r, bottom + r, r, Math.PI, Math.PI * 1.5, false);
}

interface PoolDeckProps {
  /** Width (x) and depth (z) of the deck; its surface is at y = 0. */
  size: [number, number];
  pool: { x: number; z: number; width: number; depth: number };
  base?: string;
}

/** Block of deck with a pool sunk into it, on a coloured base. */
export function PoolDeck({ size, pool, base = PALETTE.flamingo }: PoolDeckProps) {
  const [width, depth] = size;
  const { x, z, width: poolWidth, depth: poolDepth } = pool;

  const shape = useMemo(() => {
    const deck = new Shape();
    traceRoundedRect(deck, 0, 0, width, depth, 0.7);
    const hole = new Path();
    // The shape lies on the floor, so its y axis points to -z.
    traceRoundedRect(hole, x, -z, poolWidth, poolDepth, 0.75);
    deck.holes.push(hole);
    return deck;
  }, [width, depth, x, z, poolWidth, poolDepth]);

  const baseShape = useMemo(() => {
    const block = new Shape();
    traceRoundedRect(block, 0, 0, width, depth, 0.7);
    return block;
  }, [width, depth]);

  const kerb = useMemo(() => {
    const ring = new Shape();
    traceRoundedRect(ring, 0, 0, poolWidth + 0.34, poolDepth + 0.34, 0.9);
    const hole = new Path();
    traceRoundedRect(hole, 0, 0, poolWidth - 0.04, poolDepth - 0.04, 0.73);
    ring.holes.push(hole);
    return ring;
  }, [poolWidth, poolDepth]);

  const bevel = { bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 4, curveSegments: 20 };

  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.46, 0]} castShadow receiveShadow>
        <extrudeGeometry args={[shape, { depth: 0.4, ...bevel }]} />
        <Paint color={PALETTE.deck} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[x, 0, z]} castShadow receiveShadow>
        <extrudeGeometry args={[kerb, { depth: 0.04, ...bevel, bevelSize: 0.04, bevelThickness: 0.03 }]} />
        <Paint color={PALETTE.white} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.98, 0]} castShadow receiveShadow>
        <extrudeGeometry args={[baseShape, { depth: 0.38, ...bevel }]} />
        <Paint color={base} />
      </mesh>
      <Water x={x} z={z} width={poolWidth} depth={poolDepth} />
    </group>
  );
}

/** Water surface with the net of light that the sun draws on it. */
function Water({ x, z, width, depth }: PoolDeckProps["pool"]) {
  const source = useLoader(TextureLoader, "/water.svg");
  const net = useMemo(() => {
    const texture = source.clone();
    texture.wrapS = RepeatWrapping;
    texture.wrapT = RepeatWrapping;
    texture.repeat.set(width / 3.4, depth / 3.4);
    texture.needsUpdate = true;
    return texture;
  }, [source, width, depth]);

  return (
    <group position={[x, -0.14, z]}>
      <Box size={[width + 0.1, 0.3, depth + 0.1]} radius={0.05} color={PALETTE.aqua} position={[0, -0.15, 0]} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.008, 0]}>
        <planeGeometry args={[width, depth]} />
        <meshBasicMaterial map={net} transparent opacity={0.5} depthWrite={false} toneMapped={false} />
      </mesh>
    </group>
  );
}

/** Parasol with eight curved panels; its foot is on the origin. */
export function Parasol({ color = PALETTE.sun }: { color?: string }) {
  return (
    <group>
      <mesh position={[0, 1.05, 0]} castShadow>
        <cylinderGeometry args={[0.05, 0.05, 2.1, 16]} />
        <Paint color={PALETTE.white} />
      </mesh>
      <mesh position={[0, 0.06, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.3, 0.34, 0.12, 32]} />
        <Paint color={PALETTE.navy} />
      </mesh>
      <group position={[0, 1.15, 0]} scale={[1, 0.72, 1]}>
        {Array.from({ length: 8 }, (_, index) => (
          <mesh key={index} castShadow>
            <sphereGeometry
              args={[1.35, 10, 16, (index * Math.PI) / 4, Math.PI / 4, 0, Math.PI * 0.36]}
            />
            <meshPhysicalMaterial
              color={index % 2 ? PALETTE.white : color}
              roughness={0.45}
              clearcoat={0.3}
              side={DoubleSide}
            />
          </mesh>
        ))}
      </group>
      <Ball r={0.09} color={PALETTE.navy} position={[0, 2.16, 0]} />
    </group>
  );
}

/** Lounger facing +z, centred on the origin. */
export function Lounger({ towel }: { towel: string }) {
  return (
    <group>
      <Box size={[0.78, 0.12, 1.35]} color={PALETTE.white} radius={0.05} position={[0, 0.3, 0.2]} />
      <Box size={[0.6, 0.06, 1.2]} color={towel} radius={0.03} position={[0, 0.38, 0.2]} />
      <group position={[0, 0.3, -0.44]} rotation={[0.85, 0, 0]}>
        <Box size={[0.78, 0.12, 0.85]} color={PALETTE.white} radius={0.05} position={[0, 0, -0.38]} />
        <Box size={[0.6, 0.06, 0.72]} color={towel} radius={0.03} position={[0, 0.08, -0.38]} />
      </group>
      {[-0.28, 0.28].map((x) =>
        [-0.3, 0.72].map((z) => (
          <Box key={`${x}${z}`} size={[0.1, 0.28, 0.1]} radius={0.03} color={PALETTE.navy} position={[x, 0.14, z]} />
        )),
      )}
    </group>
  );
}

/** Striped swimming ring, lying flat on the origin. */
export function SwimRing({ color = PALETTE.flamingo, r = 0.52 }: { color?: string; r?: number }) {
  return (
    <group rotation={[-Math.PI / 2, 0, 0]}>
      {Array.from({ length: 8 }, (_, index) => (
        <mesh key={index} rotation={[0, 0, (index * Math.PI) / 4]} castShadow receiveShadow>
          <torusGeometry args={[r, r * 0.36, 20, 12, Math.PI / 4]} />
          <Paint color={index % 2 ? PALETTE.white : color} />
        </mesh>
      ))}
    </group>
  );
}

const FLAMINGO_NECK: Vec3[] = [
  [0, 0.1, 0.62],
  [0, 0.55, 0.92],
  [0, 1.0, 0.72],
  [0, 1.36, 0.66],
  [0, 1.5, 0.92],
  [0, 1.34, 1.12],
];

/** Inflatable flamingo, floating on the origin and looking at +z. */
export function Flamingo() {
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} castShadow receiveShadow>
        <torusGeometry args={[0.66, 0.27, 24, 48]} />
        <Paint color={PALETTE.flamingo} />
      </mesh>
      <Tube points={FLAMINGO_NECK} r={0.155} color={PALETTE.flamingo} />
      <Ball r={0.22} color={PALETTE.flamingo} position={[0, 1.36, 1.1]} />
      <group position={[0, 1.27, 1.34]} rotation={[0.7, 0, 0]}>
        <Ball r={0.13} color={PALETTE.white} scale={[0.8, 0.8, 1.3]} />
        <Ball r={0.09} color={PALETTE.navy} position={[0, -0.02, 0.16]} />
      </group>
      <Ball r={0.035} color={PALETTE.navy} position={[-0.17, 1.44, 1.22]} />
      <Ball r={0.035} color={PALETTE.navy} position={[0.17, 1.44, 1.22]} />
      {[-1, 1].map((side) => (
        <group key={side} position={[side * 0.72, 0.2, -0.2]} rotation={[0.3, side * 0.25, side * 0.35]}>
          <Ball r={0.34} color={PALETTE.flamingo} scale={[0.35, 0.8, 1.25]} />
        </group>
      ))}
    </group>
  );
}

/** Row of round bushes along x, from 0 to `length`. */
export function Hedge({ length }: { length: number }) {
  const blocks = Math.max(1, Math.round(length / 1.15));
  const width = length / blocks;
  return (
    <group>
      {Array.from({ length: blocks }, (_, index) => (
        <Box
          key={index}
          size={[width + 0.06, index % 2 ? 0.62 : 0.74, 0.62]}
          radius={0.24}
          color={PALETTE.leaf}
          position={[(index + 0.5) * width, index % 2 ? 0.29 : 0.35, 0]}
        />
      ))}
    </group>
  );
}
