import { Swimmer } from "@/components/illustrations/figures";
import { cn } from "@/lib/cn";
import styles from "./PoolScene.module.css";

/** People already in the water, around the headline. Decorative. */
const BATHERS = [
  { place: "left-[44%] top-[7%] rotate-[150deg]", hair: "fill-parasol-strong", delay: "[animation-delay:-2s]" },
  { place: "left-[33%] bottom-[5%] rotate-[70deg]", hair: "fill-ink", delay: "[animation-delay:-4s]" },
] as const;

export function Bathers() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 max-lg:hidden">
      {BATHERS.map(({ place, hair, delay }) => (
        <svg
          key={place}
          viewBox="-34 -34 68 68"
          className={cn("absolute size-18", place, delay, styles.bather)}
        >
          <Swimmer hair={hair} />
        </svg>
      ))}
      <svg
        viewBox="-34 -34 68 68"
        className={cn("absolute bottom-[14%] left-[45%] size-20 [animation-delay:-6s]", styles.bather)}
      >
        <RubberRing />
      </svg>
    </div>
  );
}

/** Inflatable ring: a dashed circle gives the alternating stripes. */
function RubberRing() {
  return (
    <>
      <circle r="23" className="fill-none stroke-white" strokeWidth="15" />
      <circle
        r="23"
        className="fill-none stroke-parasol"
        strokeWidth="15"
        strokeDasharray="18.06 18.06"
      />
    </>
  );
}
