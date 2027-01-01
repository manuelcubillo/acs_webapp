/** Small pieces shared by the explanatory drawings. */

/** Result of a check: green tick or red cross, centred on the origin. */
export function ResultMark({ granted, r = 13 }: { granted: boolean; r?: number }) {
  return (
    <>
      <circle r={r} className={granted ? "fill-granted" : "fill-denied"} />
      <path
        d={granted ? "M-5.5 .5L-1.5 4.5L6 -4" : "M-4.5 -4.5L4.5 4.5M4.5 -4.5L-4.5 4.5"}
        transform={`scale(${r / 13})`}
        className="fill-none stroke-white"
        strokeWidth="2.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </>
  );
}

/** Photo of a pass: a face from the front, 60 x 72, from its top left corner. */
export function Portrait({ hair = "fill-ink", top = "fill-parasol" }: { hair?: string; top?: string }) {
  return (
    <>
      <rect width="60" height="72" rx="6" className="fill-water-light" />
      <path d="M8 72C8 55 18 50 30 50S52 55 52 72Z" className={top} />
      <rect x="24" y="40" width="12" height="16" rx="6" className="fill-skin" />
      <path d="M14 47V30A16 16 0 0 1 46 30V47Z" className={hair} />
      <ellipse cx="30" cy="33" rx="11.5" ry="14" className="fill-skin" />
      <path d="M17 31C18 14 42 14 43 31C36 29 32 26 29 22C27 27 23 30 17 31Z" className={hair} />
    </>
  );
}

const BAR_WIDTHS = [3, 2, 1, 3, 2, 1, 4, 2, 1, 1, 3, 2, 2, 1, 1, 3, 4, 1, 2, 2, 1, 2, 3, 1, 2];

/** Decorative barcode, 50 units wide, from its top left corner. */
export function Barcode({ height = 40 }: { height?: number }) {
  const offsets = BAR_WIDTHS.map((_, i) =>
    BAR_WIDTHS.slice(0, i).reduce((sum, width) => sum + width, 0),
  );
  return (
    <g className="fill-ink">
      {BAR_WIDTHS.map((width, i) =>
        i % 2 === 0 ? <rect key={i} x={offsets[i]} width={width} height={height} /> : null,
      )}
    </g>
  );
}
