import { SITE } from "@/config/site";

/** Provisional mark (a parasol seen from above) and the commercial name. */
export function Brand() {
  return (
    <span className="flex items-center gap-2.5 text-2xl font-bold tracking-tight">
      <svg viewBox="-12 -12 24 24" className="size-8" aria-hidden="true">
        <circle r="12" className="fill-water" />
        <path
          d="M0 0V-10A10 10 0 0 1 7.07-7.07ZM0 0H10A10 10 0 0 1 7.07 7.07ZM0 0V10A10 10 0 0 1-7.07 7.07ZM0 0H-10A10 10 0 0 1-7.07-7.07Z"
          className="fill-parasol"
        />
      </svg>
      {SITE.name}
    </span>
  );
}
