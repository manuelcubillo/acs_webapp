import { FEATURES } from "@/content/home";
import { Swimmer } from "./figures";
import { Illustration } from "./Illustration";
import { ResultMark } from "./marks";

const { description, entries } = FEATURES.control.illustration;

type Place = (typeof entries)[number]["place"];

/** Plan of each access point, 116 x 84. */
const PLANS: Record<Place, React.ReactNode> = {
  Piscina: (
    <>
      <rect width="116" height="84" rx="10" className="fill-tile" />
      <rect x="10" y="10" width="96" height="64" rx="14" className="fill-water" />
      <g transform="translate(58 42) rotate(65) scale(.85)">
        <Swimmer hair="fill-ink" />
      </g>
    </>
  ),
  Garaje: (
    <>
      <rect width="116" height="84" rx="10" className="fill-ink-soft" />
      <path d="M12 0V84M104 0V84" className="stroke-white" strokeWidth="3" strokeDasharray="12 9" />
      {/* Car seen from above */}
      <rect x="37" y="7" width="42" height="70" rx="13" className="fill-parasol" />
      <path d="M43 29Q58 20 73 29L70 38H46Z" className="fill-ink" />
      <path d="M46 62H70L72 68Q58 73 44 68Z" className="fill-ink" />
    </>
  ),
  Pista: (
    <>
      <rect width="116" height="84" rx="10" className="fill-pine" />
      <path
        d="M11 11H105V73H11ZM58 11V73M31 11V73M85 11V73M31 42H85"
        className="fill-none stroke-white"
        strokeWidth="2.5"
      />
    </>
  ),
  Portería: (
    <>
      <rect width="116" height="84" rx="10" className="fill-tile" />
      {/* Wall, doorway and the swing of an open door, as on a floor plan */}
      <path d="M0 58H36M82 58H116" className="stroke-ink" strokeWidth="9" />
      <path d="M36 58V12" className="stroke-water" strokeWidth="5" />
      <path
        d="M36 12A46 46 0 0 1 82 58"
        className="fill-none stroke-water"
        strokeWidth="2"
        strokeDasharray="5 5"
      />
    </>
  ),
};

const ROW_HEIGHT = 112;

/** Every access point writes to the same register. */
export function RegisterIllustration() {
  return (
    <Illustration width={560} height={452} description={description}>
      <rect x="172" width="388" height="452" rx="18" className="fill-white" />
      {entries.map(({ place, time, who, outcome, granted }, index) => (
        <g key={place} transform={`translate(0 ${index * ROW_HEIGHT + 2})`}>
          <g transform="translate(0 15)">{PLANS[place]}</g>
          <path d="M116 57H212" className="stroke-parasol" strokeWidth="4" />
          <g transform="translate(212 57)">
            <ResultMark granted={granted} r={17} />
          </g>
          {index > 0 && <path d="M244 0H540" className="stroke-tile-line" strokeWidth="2" />}
          <text x="244" y="38" className="fill-ink text-[21px] font-bold">
            {who}
          </text>
          <text x="540" y="38" textAnchor="end" className="fill-ink-soft text-[19px] tabular-nums">
            {time}
          </text>
          <text x="244" y="65" className="fill-ink-soft text-[19px]">
            {place}
          </text>
          <text
            x="244"
            y="91"
            className={`text-[19px] font-semibold ${granted ? "fill-granted" : "fill-denied"}`}
          >
            {outcome}
          </text>
        </g>
      ))}
    </Illustration>
  );
}
