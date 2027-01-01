import type { Vec3 } from "../models/primitives";
import {
  BarcodeRelief,
  BarcodeTile,
  GateArch,
  NfcTile,
  PassCard,
  PassPhoto,
  QrTile,
  ReaderStand,
  ResultBadge,
} from "../models/access";
import { Person } from "../models/people";
import { Flamingo, Lounger, Parasol, PoolDeck, SwimRing } from "../models/pool";
import { Ball, Box, Tube } from "../models/primitives";
import { FEATURES, STEPS } from "@/content/home";
import { PALETTE } from "../palette";
import { Label } from "./Label";

interface Still {
  /** Size in CSS pixels; the file has twice as many. */
  size: [number, number];
  camera: Vec3;
  target: Vec3;
  fov: number;
  render: () => React.ReactNode;
}

/** Half circle on two straight legs. */
const SHACKLE: Vec3[] = [
  [-0.55, 0.4, 0],
  [-0.55, 0.8, 0],
  ...Array.from({ length: 9 }, (_, index): Vec3 => {
    const angle = Math.PI - (index * Math.PI) / 8;
    return [Math.cos(angle) * 0.55, 1.1 + Math.sin(angle) * 0.55, 0];
  }),
  [0.55, 0.8, 0],
  [0.55, 0.4, 0],
];

/** Base of the small models of each access point. */
function Plot({ color }: { color: string }) {
  return <Box size={[4, 0.5, 3]} radius={0.22} color={color} position={[0, -0.25, 0]} />;
}

const steps = STEPS.passIllustration.pass;
const { resident, guests, temporary } = FEATURES.daily.illustration;

const PLOT_VIEW = { size: [360, 290] as [number, number], camera: [-3.6, 5.4, 7.6] as Vec3, target: [0, 0.2, 0] as Vec3, fov: 30 };
const TILE_VIEW = { size: [300, 280] as [number, number], camera: [-2.4, 1.7, 7.4] as Vec3, target: [0, 0, 0] as Vec3, fov: 23 };

/** Every still of the page, by the name of its file in public/3d. */
export const STILLS = {
  presencia: {
    size: [760, 560],
    camera: [-4.5, 13, 12.5],
    target: [0, 0, 0.25],
    fov: 30,
    render: () => (
      <>
        <PoolDeck size={[10.4, 7]} pool={{ x: -1.5, z: 0, width: 6.2, depth: 5.2 }} base={PALETTE.cobalt} />
        <group position={[-2.9, -0.05, -1.2]} rotation={[0, 0.5, 0]}>
          <SwimRing color={PALETTE.flamingo} r={0.56} />
          <group position={[0, -0.5, 0]}>
            <Person top={PALETTE.sun} hair={PALETTE.navy} gesture="wave" />
          </group>
        </group>
        <group position={[-0.7, 0, 1.3]} rotation={[0, 1.15, 0]}>
          <Flamingo />
          <group position={[0, -0.25, -0.05]}>
            <Person top={PALETTE.leaf} hair="#8a3b12" gesture="wave" />
          </group>
        </group>
        <group position={[3.5, 0, 0.5]}>
          <Lounger towel={PALETTE.sun} />
          <group position={[0, 0.72, -0.5]} rotation={[-0.95, 0, 0]}>
            <group position={[0, -0.45, 0]}>
              <Person top={PALETTE.flamingo} hair={PALETTE.navy} gesture="wave" />
            </group>
          </group>
        </group>
        <group position={[3.9, 0, -2.35]}>
          <Parasol color={PALETTE.flamingo} />
        </group>
      </>
    ),
  },
  pase: {
    size: [520, 360],
    camera: [-2.6, 1.1, 8],
    target: [0, 0, 0],
    fov: 24,
    render: () => (
      <PassCard band={PALETTE.cobalt}>
        <Label text={steps.type} x={-1.4} y={0.76} size={0.3} color={PALETTE.white} z={0.05} />
        <group position={[-0.98, -0.16, 0]}>
          <PassPhoto top={PALETTE.sun} hair={PALETTE.navy} />
        </group>
        <Label text={steps.home} x={-0.36} y={0.25} size={0.24} />
        <Label text={steps.validity} x={-0.36} y={-0.06} size={0.21} weight={500} />
        <Label text={steps.guests} x={-0.36} y={-0.34} size={0.21} weight={500} />
        <group position={[0.42, -0.72, 0]}>
          <BarcodeRelief width={1.56} height={0.3} />
        </group>
      </PassCard>
    ),
  },
  pases: {
    size: [680, 560],
    camera: [-3.4, 2.2, 11],
    target: [0, 0, 0],
    fov: 27.5,
    render: () => (
      <>
        <group position={[-1.1, 1.4, -0.7]} rotation={[0, 0.1, 0.1]}>
          <PassCard band={PALETTE.cobalt}>
            <Label text={resident.type} x={-1.4} y={0.76} size={0.3} color={PALETTE.white} z={0.05} />
            <group position={[-0.98, -0.2, 0]}>
              <PassPhoto top={PALETTE.flamingo} hair={PALETTE.navy} />
            </group>
            <Label text={resident.name} x={-0.36} y={0.14} size={0.25} />
            <Label text={resident.home} x={-0.36} y={-0.18} size={0.21} weight={500} />
          </PassCard>
        </group>
        <group position={[0.35, -0.02, 0.1]} rotation={[0, 0.05, -0.07]}>
          <PassCard band={PALETTE.aqua}>
            <Label text={guests.type} x={-1.4} y={0.76} size={0.3} color={PALETTE.navy} z={0.05} />
            {Array.from({ length: guests.total }, (_, index) => (
              <Ball
                key={index}
                r={0.11}
                color={index < guests.left ? PALETTE.aqua : "#d5d8ee"}
                scale={[1, 1, 0.6]}
                position={[-1.28 + index * 0.284, 0.16, 0.02]}
              />
            ))}
            <Label text={guests.text} x={-1.4} y={-0.24} size={0.25} />
          </PassCard>
        </group>
        <group position={[1.15, -1.5, 0.9]} rotation={[0, 0, 0.06]}>
          <PassCard band={PALETTE.sun}>
            <Label text={temporary.type} x={-1.4} y={0.76} size={0.3} color={PALETTE.navy} z={0.05} />
            <Label text={temporary.dates} x={-1.4} y={0.16} size={0.25} />
            <group position={[-0.2, -0.45, 0]}>
              <BarcodeRelief width={2.4} height={0.55} />
            </group>
          </PassCard>
        </group>
      </>
    ),
  },
  "codigo-barras": { ...TILE_VIEW, render: () => <BarcodeTile /> },
  qr: { ...TILE_VIEW, render: () => <QrTile /> },
  nfc: { ...TILE_VIEW, render: () => <NfcTile /> },
  correcto: { ...TILE_VIEW, fov: 15, render: () => <ResultBadge granted /> },
  piscina: {
    ...PLOT_VIEW,
    render: () => (
      <>
        <PoolDeck size={[4, 3]} pool={{ x: 0, z: 0, width: 3, depth: 2.05 }} base={PALETTE.flamingo} />
        <group position={[0, -0.08, 0]} rotation={[0, 0.3, 0]}>
          <SwimRing r={0.5} color={PALETTE.sun} />
        </group>
      </>
    ),
  },
  garaje: {
    ...PLOT_VIEW,
    render: () => (
      <>
        <Plot color={PALETTE.asphalt} />
        {[-1.15, 1.15].map((z) => (
          <Box key={z} size={[3, 0.04, 0.12]} radius={0.015} color={PALETTE.white} position={[0, 0.01, z]} />
        ))}
        <Box size={[2.5, 0.55, 1.2]} radius={0.24} color={PALETTE.sun} position={[0, 0.52, 0]} />
        <Box size={[1.35, 0.6, 1.02]} radius={0.24} color={PALETTE.navy} position={[0.1, 0.95, 0]} />
        <Box size={[1.1, 0.12, 0.95]} radius={0.05} color={PALETTE.sun} position={[0.1, 1.23, 0]} />
        {[-0.75, 0.75].map((x) =>
          [-0.58, 0.58].map((z) => (
            <group key={`${x}${z}`} position={[x, 0.28, z]}>
              <Ball r={0.3} color={PALETTE.navy} scale={[1, 1, 0.45]} />
              <Ball r={0.14} color={PALETTE.white} scale={[1, 1, 0.5]} position={[0, 0, z > 0 ? 0.09 : -0.09]} />
            </group>
          )),
        )}
      </>
    ),
  },
  pista: {
    ...PLOT_VIEW,
    render: () => (
      <>
        <Plot color={PALETTE.leaf} />
        {[-1.15, 1.15].map((z) => (
          <Box key={z} size={[3.4, 0.04, 0.08]} radius={0.015} color={PALETTE.white} position={[0, 0.01, z]} />
        ))}
        {[-1.66, -0.85, 0.85, 1.66].map((x) => (
          <Box key={x} size={[0.08, 0.04, 2.3]} radius={0.015} color={PALETTE.white} position={[x, 0.01, 0]} />
        ))}
        <Box size={[1.7, 0.04, 0.08]} radius={0.015} color={PALETTE.white} position={[0, 0.01, 0]} />
        <Box size={[0.08, 0.5, 2.6]} radius={0.03} color={PALETTE.white} position={[0, 0.27, 0]} />
        <Ball r={0.24} color={PALETTE.sun} position={[-1.1, 0.25, 0.55]} />
      </>
    ),
  },
  porteria: {
    ...PLOT_VIEW,
    render: () => (
      <>
        <Plot color={PALETTE.cobalt} />
        <group position={[-0.5, 0, -0.3]} scale={0.88}>
          <GateArch color={PALETTE.sun} />
        </group>
        <group position={[1.05, 0, 0.45]} rotation={[0, -0.3, 0]}>
          <ReaderStand />
        </group>
      </>
    ),
  },
  salvavidas: {
    size: [480, 480],
    camera: [-2.4, 2.4, 7.4],
    target: [0, 0, 0],
    fov: 23,
    render: () => (
      <group rotation={[Math.PI / 2 - 0.25, 0.35, 0]}>
        <SwimRing r={1.08} color={PALETTE.flamingo} />
      </group>
    ),
  },
  candado: {
    size: [440, 480],
    camera: [-3, 1.9, 7.4],
    target: [0, 0.35, 0],
    fov: 26,
    render: () => (
      <>
        <Tube points={SHACKLE} r={0.16} color={PALETTE.white} />
        <Box size={[2, 1.6, 0.8]} radius={0.28} color={PALETTE.sun} position={[0, -0.25, 0]} />
        <Ball r={0.2} color={PALETTE.navy} scale={[1, 1, 0.5]} position={[0, -0.1, 0.4]} />
        <Box size={[0.15, 0.45, 0.12]} radius={0.05} color={PALETTE.navy} position={[0, -0.4, 0.4]} />
      </>
    ),
  },
  flamenco: {
    size: [480, 480],
    camera: [-4, 2.6, 6.4],
    target: [0, 0.6, 0.2],
    fov: 26,
    render: () => <Flamingo />,
  },
} satisfies Record<string, Still>;

export type StillName = keyof typeof STILLS;
