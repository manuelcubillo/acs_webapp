import { POOL } from "@/content/home";
import { Head, Lounger, Parasol, Swimmer } from "./figures";
import { Illustration } from "./Illustration";

const { description, people } = POOL.illustration;

/** Who is inside: every person on the plan carries a name and an entry time. */
export function PresenceIllustration() {
  return (
    <Illustration width={640} height={440} description={description}>
      <defs>
        <pattern id="presence-water" width="420" height="420" patternUnits="userSpaceOnUse">
          <image href="/water.svg" width="420" height="420" />
        </pattern>
      </defs>

      {/* Deck and pool with its kerb */}
      <rect width="640" height="440" rx="20" className="fill-tile-line" />
      <rect x="24" y="24" width="410" height="392" rx="44" className="fill-white" />
      <rect x="34" y="34" width="390" height="372" rx="36" className="fill-water" />
      <rect
        x="34"
        y="34"
        width="390"
        height="372"
        rx="36"
        fill="url(#presence-water)"
        className="opacity-10"
      />

      <Parasol x={578} y={74} r={58} />
      <Lounger x={470} y={130} towel="fill-parasol" />
      <Lounger x={552} y={166} towel="fill-water-light" />
      <g transform="translate(497 176)">
        <Sunbather />
      </g>

      <g transform="translate(108 128) rotate(40)">
        <Swimmer hair="fill-ink" />
      </g>
      <g transform="translate(196 306) rotate(-70)">
        <Swimmer hair="fill-pine-deep" />
      </g>

      <NameTag x={150} y={58} {...people.swimmer} />
      <NameTag x={182} y={196} {...people.guest} />
      <NameTag x={398} y={322} {...people.sunbather} />
      {/* Joins the last tag to the lounger it speaks of */}
      <path d="M497 276V324" className="stroke-ink" strokeWidth="2.5" />
      <circle cx="497" cy="276" r="5" className="fill-ink" />
    </Illustration>
  );
}

/** Someone lying on a lounger, head towards the top. */
function Sunbather() {
  return (
    <>
      <path
        d="M-7 34L-8 76M7 34L8 76"
        className="fill-none stroke-skin"
        strokeWidth="10"
        strokeLinecap="round"
      />
      <path
        d="M-15 -4L-17 28M15 -4L17 28"
        className="fill-none stroke-skin"
        strokeWidth="7"
        strokeLinecap="round"
      />
      <rect x="-14" y="-12" width="28" height="52" rx="12" className="fill-water" />
      <g transform="translate(0 -26)">
        <Head hair="fill-parasol-strong" />
      </g>
    </>
  );
}

function NameTag({ x, y, name, since }: { x: number; y: number; name: string; since: string }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect width="228" height="74" rx="10" className="fill-white stroke-ink" strokeWidth="2.5" />
      <text x="17" y="31" className="fill-ink text-[23px] font-bold">
        {name}
      </text>
      <text x="17" y="59" className="fill-ink-soft text-[22px]">
        {since}
      </text>
    </g>
  );
}
