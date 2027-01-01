import { STEPS } from "@/content/home";
import { Illustration } from "./Illustration";
import { Barcode, Portrait } from "./marks";

const { description, fields, pass } = STEPS.passIllustration;

/** Where each field ends up on the pass, in the order of `fields`. */
const TARGETS = [
  { x: 178, y: 106 },
  { x: 178, y: 152 },
  { x: 178, y: 177 },
  { x: 178, y: 202 },
];

/** Each field that is chosen travels along a line to its place on the pass. */
export function PassFieldsIllustration() {
  return (
    <Illustration width={380} height={256} description={description} className="h-full">
      <g transform="translate(164 32)">
        <rect x="5" y="7" width="202" height="192" rx="14" className="fill-ink opacity-10" />
        <rect width="202" height="192" rx="14" className="fill-white" />
        <path d="M0 36V14A14 14 0 0 1 14 0H188A14 14 0 0 1 202 14V36Z" className="fill-water" />
        <text x="16" y="25" className="fill-white text-[17px] font-bold">
          {pass.type}
        </text>
        <g transform="translate(18 44) scale(.84)">
          <Portrait />
        </g>
        <g transform="translate(94 54) scale(1.8 1)">
          <Barcode height={40} />
        </g>
        {[pass.home, pass.validity, pass.guests].map((text, index) => (
          <text key={text} x="22" y={126 + index * 25} className="fill-ink text-[17px] font-medium">
            {text}
          </text>
        ))}
      </g>

      {fields.map((field, index) => {
        const y = 58 + index * 47;
        const { x: endX, y: endY } = TARGETS[index];
        return (
          <g key={field}>
            <path
              d={`M120 ${y}C148 ${y} 146 ${endY} ${endX} ${endY}`}
              className="fill-none stroke-water"
              strokeWidth="2.5"
            />
            <circle cx={endX} cy={endY} r="4.5" className="fill-water" />
            <rect x="10" y={y - 17} width="112" height="34" rx="8" className="fill-parasol" />
            <text x="66" y={y + 6} textAnchor="middle" className="fill-ink text-[17px] font-semibold">
              {field}
            </text>
          </g>
        );
      })}
    </Illustration>
  );
}
