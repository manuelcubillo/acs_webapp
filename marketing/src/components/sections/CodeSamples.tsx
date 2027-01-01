import { Nfc } from "lucide-react";
import { STEPS } from "@/content/home";

/** Widths of a decorative barcode: bar, gap, bar, gap... */
const BARS = [3, 2, 1, 3, 2, 1, 4, 2, 1, 1, 3, 2, 2, 1, 1, 3, 4, 1, 2, 2, 1, 2, 3, 1, 2];

/** Cells of a decorative 9 x 9 code. It is an illustration, not a readable QR. */
const QR_ROWS = [
  "111010111",
  "101001101",
  "111011111",
  "000101000",
  "110110101",
  "001011010",
  "111001011",
  "101110100",
  "111010111",
];

/** The three ways of carrying a pass. */
export function CodeSamples() {
  return (
    <ul className="grid h-full grid-cols-3 content-center gap-4 px-6 py-8 text-center text-base font-medium">
      <li>
        <Barcode />
        <span className="mt-4 block">{STEPS.codes.barcode}</span>
      </li>
      <li>
        <QrCode />
        <span className="mt-4 block">{STEPS.codes.qr}</span>
      </li>
      <li>
        <Nfc className="mx-auto size-16" strokeWidth={1.75} aria-hidden="true" />
        <span className="mt-4 block">{STEPS.codes.nfc}</span>
      </li>
    </ul>
  );
}

function Barcode() {
  const offsets = BARS.map((_, i) => BARS.slice(0, i).reduce((sum, width) => sum + width, 0));
  return (
    <svg viewBox="0 0 50 40" className="mx-auto h-16 fill-ink" aria-hidden="true">
      {BARS.map((width, i) =>
        i % 2 === 0 ? <rect key={i} x={offsets[i]} width={width} height="40" /> : null,
      )}
    </svg>
  );
}

function QrCode() {
  return (
    <svg viewBox="0 0 9 9" className="mx-auto h-16 fill-ink" shapeRendering="crispEdges" aria-hidden="true">
      {QR_ROWS.flatMap((row, y) =>
        [...row].map((cell, x) =>
          cell === "1" ? <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" /> : null,
        ),
      )}
    </svg>
  );
}
