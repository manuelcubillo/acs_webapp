import { cn } from "@/lib/cn";
import styles from "./PoolScene.module.css";
import type { SceneFrame } from "./timeline";

/**
 * The pool seen from above, like a site plan. The deck is this drawing; the
 * water around it is the hero's own background, so swimmers may leave the
 * viewBox on purpose.
 *
 * Layout of the 640 x 720 viewBox: pool deck above y = 400, hedge with a gate
 * at x = 420-520, street below.
 */
export function PoolScene({ frame, isPaused }: { frame: SceneFrame; isPaused: boolean }) {
  return (
    <svg
      viewBox="0 0 640 720"
      preserveAspectRatio="xMinYMin meet"
      className={cn(styles.scene, "absolute inset-0 size-full overflow-visible")}
      data-phase={frame.phase}
      data-result={frame.result}
      data-paused={isPaused}
      aria-hidden="true"
    >
      <Ground />
      <Hedge />
      <Lounger x={70} y={60} towel="fill-water-light" />
      <Lounger x={150} y={60} towel="fill-white" />
      <Parasol x={290} y={118} r={74} />
      <Lounger x={372} y={60} towel="fill-parasol" />
      <Lounger x={452} y={60} towel="fill-water-light" />
      <Parasol x={592} y={150} r={60} />
      <Attendant />

      <g className={cn(styles.person, styles.resident)}>
        <Person hair="fill-ink" top="fill-parasol" />
      </g>
      <g className={cn(styles.person, styles.guest)}>
        <Person hair="fill-pine-deep" top="fill-white" />
      </g>

      <g className={cn(styles.person, styles.swimmer)}>
        <Swimmer hair="fill-ink" />
        <circle r="34" className={cn(styles.splash, "fill-none stroke-white stroke-3")} />
      </g>
    </svg>
  );
}

/** Tiled deck above the hedge and plain pavement below it. */
function Ground() {
  return (
    <>
      <defs>
        <pattern id="deck-tiles" width="40" height="40" patternUnits="userSpaceOnUse">
          <path d="M40 0H0V40" className="fill-none stroke-tile-line" strokeWidth="1.5" />
        </pattern>
      </defs>
      {/* Rounded to follow the kerb; the square bottom is covered below. */}
      <rect width="1400" height="480" rx="30" className="fill-tile" />
      <rect width="1400" height="480" rx="30" fill="url(#deck-tiles)" />
      <rect y="412" width="1400" height="900" className="fill-tile-line" />
      {/* Path that leads to the gate */}
      <rect x="420" y="400" width="100" height="900" className="fill-tile" />
    </>
  );
}

/** Hedge that closes the pool area, with the gap of the gate. */
function Hedge() {
  const bushes = [
    ...Array.from({ length: 10 }, (_, i) => 22 + i * 42),
    ...Array.from({ length: 20 }, (_, i) => 544 + i * 42),
  ];
  return (
    <g>
      <rect y="392" width="412" height="40" className="fill-pine-deep" />
      <rect x="528" y="392" width="900" height="40" className="fill-pine-deep" />
      {bushes.map((x, index) => (
        <circle key={x} cx={x} cy={index % 2 ? 408 : 414} r="24" className="fill-pine" />
      ))}
      {bushes.map((x, index) => (
        <circle
          key={x}
          cx={x - 6}
          cy={index % 2 ? 401 : 407}
          r="9"
          className="fill-white opacity-20"
        />
      ))}
      {/* Gate posts */}
      <rect x="406" y="386" width="14" height="52" rx="4" className="fill-ink" />
      <rect x="520" y="386" width="14" height="52" rx="4" className="fill-ink" />
    </g>
  );
}

function Lounger({ x, y, towel }: { x: number; y: number; towel: string }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect x="5" y="7" width="54" height="132" rx="10" className="fill-ink opacity-10" />
      <rect width="54" height="132" rx="10" className="fill-white" />
      <rect x="7" y="30" width="40" height="94" rx="4" className={towel} />
      <rect x="11" y="8" width="32" height="16" rx="6" className="fill-tile-line" />
    </g>
  );
}

/** Eight panels, alternating yellow and white. */
function Parasol({ x, y, r }: { x: number; y: number; r: number }) {
  const corner = (index: number) => {
    const angle = (index * Math.PI) / 4 + Math.PI / 8;
    // Rounded so server and client print the same digits.
    return `${(Math.cos(angle) * r).toFixed(1)} ${(Math.sin(angle) * r).toFixed(1)}`;
  };
  const panels = Array.from({ length: 8 }, (_, i) => `M0 0L${corner(i)}L${corner(i + 1)}Z`);
  return (
    <g transform={`translate(${x} ${y})`}>
      <circle cx="10" cy="14" r={r * 0.96} className="fill-ink opacity-10" />
      {panels.map((d, index) => (
        <path key={d} d={d} className={index % 2 ? "fill-white" : "fill-parasol"} />
      ))}
      <circle r="5" className="fill-ink" />
    </g>
  );
}

/** Someone standing, facing up: arms reaching for the pass, shoulders, head. */
function Person({ hair, top }: { hair: string; top: string }) {
  return (
    <>
      <ellipse cx="6" cy="9" rx="31" ry="15" className="fill-ink opacity-15" />
      <g className={styles.shoulders}>
        <path
          d="M-24 0Q-27 -20 -6 -33M24 0Q27 -20 6 -33"
          className="fill-none stroke-skin"
          strokeWidth="9"
          strokeLinecap="round"
        />
        <rect x="-30" y="-11" width="60" height="23" rx="11.5" className={top} />
        <rect x="-11" y="-44" width="22" height="15" rx="2.5" className="fill-white stroke-ink" />
      </g>
      <Head hair={hair} />
    </>
  );
}

/** Hair seen from above, with the forehead showing in front. */
function Head({ hair }: { hair: string }) {
  return (
    <>
      <ellipse cy="-4" rx="11" ry="13" className="fill-skin" />
      <circle cy="1" r="13" className={hair} />
    </>
  );
}

/** Staff member next to the gate, who holds the reader. */
function Attendant() {
  return (
    <g transform="translate(560 474)">
      <path d="M-34 -6L-82 -22L-74 20Z" className={cn(styles.beam, "fill-parasol")} />
      <g transform="rotate(-90)">
        <ellipse cx="-8" cy="8" rx="31" ry="15" className="fill-ink opacity-15" />
        <path
          d="M-25 0Q-28 -20 -11 -32M25 0Q28 -20 11 -32"
          className="fill-none stroke-skin"
          strokeWidth="9"
          strokeLinecap="round"
        />
        <rect x="-31" y="-12" width="62" height="24" rx="12" className="fill-water" />
        <Head hair="fill-ink" />
        <rect x="-14" y="-42" width="28" height="18" rx="4" className="fill-ink" />
        <rect x="-10" y="-39" width="20" height="12" rx="2" className={styles.lamp} />
      </g>
    </g>
  );
}

/** Breaststroke seen from above: arms open, legs fading under the surface. */
export function Swimmer({ hair }: { hair: string }) {
  return (
    <>
      <path
        d="M-27 4Q0 -34 27 4"
        className="fill-none stroke-white opacity-45"
        strokeWidth="2"
      />
      <path
        d="M-5 10L-8 30M5 10L8 30"
        className="fill-none stroke-skin opacity-35"
        strokeWidth="6"
        strokeLinecap="round"
      />
      <path
        d="M-9 3Q-20 2 -21 -10M9 3Q20 2 21 -10"
        className="fill-none stroke-skin"
        strokeWidth="6"
        strokeLinecap="round"
      />
      <ellipse cy="5" rx="12" ry="8" className="fill-skin" />
      <ellipse cy="-6" rx="8" ry="9" className="fill-skin" />
      <circle cy="-3" r="9.5" className={hair} />
    </>
  );
}
