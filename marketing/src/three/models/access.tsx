"use client";

import { PALETTE } from "../palette";
import { Ball, Box, Paint, Tube, type Vec3 } from "./primitives";

const TICK: Vec3[] = [
  [-0.3, 0.02, 0],
  [-0.1, -0.2, 0],
  [0.32, 0.24, 0],
];
const ARCH: Vec3[] = [
  [-1, 0, 0],
  [-1, 1.5, 0],
  [-0.62, 2.12, 0],
  [0.62, 2.12, 0],
  [1, 1.5, 0],
  [1, 0, 0],
];
const WAVE_ANGLES = [0.5, 0.25, 0, -0.25, -0.5];

/** Round badge with a tick or a cross, facing +z. */
export function ResultBadge({ granted }: { granted: boolean }) {
  const color = granted ? PALETTE.granted : PALETTE.denied;
  return (
    <group>
      <mesh rotation={[Math.PI / 2, 0, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.72, 0.72, 0.2, 64]} />
        <Paint color={color} />
      </mesh>
      <mesh castShadow>
        <torusGeometry args={[0.7, 0.13, 20, 64]} />
        <Paint color={PALETTE.white} />
      </mesh>
      <group position={[0, 0, 0.14]}>
        {granted ? (
          <>
            <Stroke from={TICK[0]} to={TICK[1]} />
            <Stroke from={TICK[1]} to={TICK[2]} />
          </>
        ) : (
          <>
            <Stroke from={[-0.24, -0.24, 0]} to={[0.24, 0.24, 0]} />
            <Stroke from={[-0.24, 0.24, 0]} to={[0.24, -0.24, 0]} />
          </>
        )}
      </group>
    </group>
  );
}

/** Straight round stroke on the xy plane. */
function Stroke({ from, to, r = 0.095 }: { from: Vec3; to: Vec3; r?: number }) {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  return (
    <mesh
      position={[(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, 0]}
      rotation={[0, 0, Math.atan2(dy, dx) - Math.PI / 2]}
      castShadow
    >
      <capsuleGeometry args={[r, Math.hypot(dx, dy), 8, 20]} />
      <Paint color={PALETTE.white} />
    </mesh>
  );
}

/** Entrance arch, 2 wide, across x. It has no door: the product opens none. */
export function GateArch({ color = PALETTE.cobalt }: { color?: string }) {
  return <Tube points={ARCH} r={0.13} color={color} />;
}

/** Stand with a screen where passes are shown, facing +z. */
export function ReaderStand() {
  return (
    <group>
      <Box size={[0.52, 0.1, 0.44]} color={PALETTE.navy} radius={0.045} position={[0, 0.05, 0]} />
      <Box size={[0.18, 0.95, 0.16]} color={PALETTE.white} radius={0.06} position={[0, 0.5, 0]} />
      <group position={[0, 1.05, 0.04]} rotation={[-0.55, 0, 0]}>
        <Box size={[0.62, 0.82, 0.11]} color={PALETTE.navy} radius={0.05} />
        <Box size={[0.5, 0.68, 0.04]} color={PALETTE.aqua} radius={0.018} position={[0, 0, 0.05]} />
      </group>
    </group>
  );
}

const BAR_WIDTHS = [3, 2, 1, 3, 2, 1, 4, 2, 1, 1, 3, 2, 2, 1, 1, 3, 4, 1, 2];

/** Barcode in relief, centred on the origin and facing +z. */
export function BarcodeRelief({ width, height, depth = 0.05 }: { width: number; height: number; depth?: number }) {
  const total = BAR_WIDTHS.reduce((sum, bar) => sum + bar, 0);
  const unit = width / total;
  return (
    <group>
      {BAR_WIDTHS.map((bar, index) => {
        if (index % 2) return null;
        const start = BAR_WIDTHS.slice(0, index).reduce((sum, value) => sum + value, 0);
        return (
          <Box
            key={index}
            size={[bar * unit, height, depth]}
            radius={Math.min(0.012, unit / 3)}
            color={PALETTE.navy}
            position={[(start + bar / 2) * unit - width / 2, 0, 0]}
          />
        );
      })}
    </group>
  );
}

interface PassCardProps {
  band: string;
  children?: React.ReactNode;
}

/** Blank pass, 3.2 x 2, facing +z. Children sit on its front. */
export function PassCard({ band, children }: PassCardProps) {
  return (
    <group>
      <Box size={[3.2, 2, 0.14]} radius={0.065} color={PALETTE.white} />
      <Box size={[3.2, 0.5, 0.16]} radius={0.065} color={band} position={[0, 0.76, 0.02]} />
      <group position={[0, 0, 0.09]}>{children}</group>
    </group>
  );
}

/** Photo of a pass: the head and shoulders come out of the frame. */
export function PassPhoto({ top, hair }: { top: string; hair: string }) {
  return (
    <group>
      <Box size={[0.84, 1, 0.05]} radius={0.022} color={PALETTE.aqua} />
      <group position={[0, -0.3, 0.06]}>
        <Ball r={0.32} color={top} scale={[1, 0.62, 0.4]} />
      </group>
      <group position={[0, 0.06, 0.12]}>
        <Ball r={0.2} color={PALETTE.skin} scale={[1, 1.08, 0.7]} />
        <mesh position={[0, 0.02, -0.02]} rotation={[-0.3, 0, 0]} scale={[1.1, 1.16, 1]} castShadow>
          <sphereGeometry args={[0.205, 32, 18, 0, Math.PI * 2, 0, Math.PI * 0.48]} />
          <Paint color={hair} />
        </mesh>
        <Ball r={0.022} color={PALETTE.navy} position={[-0.07, -0.02, 0.145]} />
        <Ball r={0.022} color={PALETTE.navy} position={[0.07, -0.02, 0.145]} />
      </group>
    </group>
  );
}

const QR_ROWS = ["1110111", "1010101", "1110111", "0001010", "1110101", "1010011", "1110110"];

/** Tile with a raised square code. An illustration, not a readable QR. */
export function QrTile() {
  const step = 0.235;
  return (
    <group>
      <Box size={[2.1, 2.1, 0.26]} radius={0.12} color={PALETTE.white} />
      <group position={[-step * 3, step * 3, 0.14]}>
        {QR_ROWS.flatMap((row, y) =>
          [...row].map((cell, x) =>
            cell === "1" ? (
              <Box
                key={`${x}-${y}`}
                size={[0.215, 0.215, 0.16]}
                radius={0.04}
                color={PALETTE.navy}
                position={[x * step, -y * step, 0]}
              />
            ) : null,
          ),
        )}
      </group>
    </group>
  );
}

/** Tile with a raised barcode. */
export function BarcodeTile() {
  return (
    <group>
      <Box size={[2.5, 1.9, 0.26]} radius={0.12} color={PALETTE.sun} />
      <group position={[0, 0, 0.16]}>
        <BarcodeRelief width={1.95} height={1.3} depth={0.16} />
      </group>
    </group>
  );
}

/** Contactless waves coming out of a tag. */
export function NfcTile() {
  return (
    <group>
      <Box size={[2.1, 2.1, 0.26]} radius={0.12} color={PALETTE.flamingo} />
      <group position={[-0.5, 0, 0.2]}>
        {[0.4, 0.74, 1.08].map((r) => (
          <NfcWave key={r} r={r} />
        ))}
        <Ball r={0.13} color={PALETTE.white} />
      </group>
    </group>
  );
}

function NfcWave({ r }: { r: number }) {
  const points = WAVE_ANGLES.map((share): Vec3 => {
    const angle = share * Math.PI * 0.5;
    return [Math.cos(angle) * r, Math.sin(angle) * r, 0];
  });
  return <Tube points={points} r={0.085} color={PALETTE.white} />;
}
