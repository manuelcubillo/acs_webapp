import { STEPS } from "@/content/home";
import { Illustration } from "./Illustration";
import { ResultMark } from "./marks";

const { description, checks, result, time } = STEPS.decisionIllustration;

/** Checks hang from one line that ends in the recorded decision. */
export function DecisionIllustration() {
  return (
    <Illustration width={380} height={256} description={description} className="h-full">
      <path d="M62 44V190" className="stroke-granted" strokeWidth="3" />
      {checks.map((check, index) => (
        <g key={check} transform={`translate(62 ${44 + index * 46})`}>
          <ResultMark granted />
          <text x="30" y="7" className="fill-ink text-[20px] font-medium">
            {check}
          </text>
        </g>
      ))}
      <g transform="translate(28 174)">
        <rect width="324" height="56" rx="12" className="fill-granted" />
        <text x="20" y="35" className="fill-white text-[21px] font-bold">
          {result}
        </text>
        <text x="304" y="35" textAnchor="end" className="fill-white text-[21px] tabular-nums">
          {time}
        </text>
      </g>
    </Illustration>
  );
}
