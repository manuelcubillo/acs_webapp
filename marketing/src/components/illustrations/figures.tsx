/**
 * People and furniture seen from above. They are drawn around the origin, so
 * each scene places them with a `transform`, and they use tokens only.
 */

/** Lounger with a towel; its top left corner is at x, y. */
export function Lounger({ x, y, towel }: { x: number; y: number; towel: string }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect x="5" y="7" width="54" height="132" rx="10" className="fill-ink opacity-10" />
      <rect width="54" height="132" rx="10" className="fill-white" />
      <rect x="7" y="30" width="40" height="94" rx="4" className={towel} />
      <rect x="11" y="8" width="32" height="16" rx="6" className="fill-tile-line" />
    </g>
  );
}

/** Parasol: eight panels, alternating yellow and white. */
export function Parasol({ x, y, r }: { x: number; y: number; r: number }) {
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

/** Someone standing, facing up: arms reaching for the pass, shoulders, head.
    `data-part` lets a scene animate the walk. */
export function Person({ hair, top }: { hair: string; top: string }) {
  return (
    <>
      <ellipse cx="6" cy="9" rx="31" ry="15" className="fill-ink opacity-15" />
      <g data-part="shoulders">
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
export function Head({ hair }: { hair: string }) {
  return (
    <>
      <ellipse cy="-4" rx="11" ry="13" className="fill-skin" />
      <circle cy="1" r="13" className={hair} />
    </>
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
