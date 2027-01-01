import { FEATURES } from "@/content/home";
import { Illustration } from "./Illustration";
import { Barcode, Portrait } from "./marks";

const { description, resident, guests, temporary } = FEATURES.daily.illustration;

/** Three passes, each with its own colours, data and rule. */
export function PassesIllustration() {
  return (
    <Illustration width={560} height={512} description={description}>
      <Pass transform="translate(14 34) rotate(-4)" band="fill-water" bandText="fill-white" type={resident.type}>
        <g transform="translate(20 62)">
          <Portrait />
        </g>
        <text x="98" y="90" className="fill-ink text-[20px] font-bold">
          {resident.name}
        </text>
        <text x="98" y="116" className="fill-ink-soft text-[18px]">
          {resident.home}
        </text>
      </Pass>

      <Pass transform="translate(134 166) rotate(3)" band="fill-pine-deep" bandText="fill-white" type={guests.type}>
        {Array.from({ length: guests.total }, (_, index) => (
          <circle
            key={index}
            cx={34 + index * 27}
            cy="82"
            r="10"
            className={index < guests.left ? "fill-pine-deep" : "fill-none stroke-field-line"}
            strokeWidth="2"
          />
        ))}
        <text x="24" y="124" className="fill-ink text-[20px] font-bold">
          {guests.text}
        </text>
      </Pass>

      <Pass transform="translate(224 322) rotate(-3)" band="fill-parasol" bandText="fill-ink" type={temporary.type}>
        <text x="24" y="88" className="fill-ink text-[20px] font-bold">
          {temporary.dates}
        </text>
        <g transform="translate(24 108) scale(3.2 1)">
          <Barcode height={46} />
        </g>
      </Pass>
    </Illustration>
  );
}

interface PassProps {
  transform: string;
  /** Colour of the header and of the text on it. */
  band: string;
  bandText: string;
  type: string;
  children: React.ReactNode;
}

/** Blank pass, 316 x 176, with a coloured header. */
function Pass({ transform, band, bandText, type, children }: PassProps) {
  return (
    <g transform={transform}>
      <rect x="6" y="9" width="316" height="176" rx="16" className="fill-ink opacity-10" />
      <rect width="316" height="176" rx="16" className="fill-white stroke-tile-line" strokeWidth="1.5" />
      <path d="M0 46V16A16 16 0 0 1 16 0H300A16 16 0 0 1 316 16V46Z" className={band} />
      <text x="20" y="31" className={`text-[20px] font-bold ${bandText}`}>
        {type}
      </text>
      {children}
    </g>
  );
}
