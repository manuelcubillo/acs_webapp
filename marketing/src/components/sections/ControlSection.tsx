import { CircleCheck, CircleX } from "lucide-react";
import Image from "next/image";
import { Container } from "@/components/ui/Container";
import { FEATURES } from "@/content/home";
import { cn } from "@/lib/cn";
import garage from "@/assets/3d/garaje.webp";
import pool from "@/assets/3d/piscina.webp";
import court from "@/assets/3d/pista.webp";
import entrance from "@/assets/3d/porteria.webp";
import { SectionTitle } from "@/components/ui/SectionTitle";

const { title, items, illustration } = FEATURES.control;

type Place = (typeof illustration.entries)[number]["place"];

/** Model of each access point. */
const MODELS: Record<Place, typeof pool> = {
  Piscina: pool,
  Garaje: garage,
  Pista: court,
  Portería: entrance,
};

/** Who came in, where and with what result, in one register. */
export function ControlSection() {
  return (
    <section className="bg-cobalt py-20 text-white lg:py-28">
      <Container>
        <div className="grid items-center gap-12 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <SectionTitle>{title}</SectionTitle>
          <Register />
        </div>
        <dl className="mt-16 grid gap-x-12 gap-y-10 sm:grid-cols-2 lg:mt-20 lg:grid-cols-6">
          {items.map((item, index) => (
            // Three in the first row, and the last two share the second.
            <div key={item.title} className={index < 3 ? "lg:col-span-2" : "lg:col-span-3"}>
              <dt className="text-2xl leading-tight font-bold">{item.title}</dt>
              <dd className="mt-2 max-w-[32rem] text-lg">{item.text}</dd>
            </div>
          ))}
        </dl>
      </Container>
    </section>
  );
}

function Register() {
  return (
    <figure>
      <figcaption className="sr-only">{illustration.description}</figcaption>
      <ul aria-hidden="true" className="space-y-3 text-ink sm:space-y-5 sm:pl-6">
        {illustration.entries.map(({ place, time, who, outcome, granted }) => {
          const Icon = granted ? CircleCheck : CircleX;
          return (
            <li
              key={place}
              className="flex items-center gap-3 rounded-xl bg-white pr-4 leading-tight sm:gap-5 sm:pr-7"
            >
              <Image src={MODELS[place]} alt="" sizes="9rem" className="-my-2 -ml-2 w-24 sm:-my-6 sm:-ml-8 sm:w-36" />
              <div className="min-w-0 flex-1 py-3">
                <p className="text-lg font-bold sm:text-xl">{place}</p>
                <p className="text-base">
                  <span className="tabular-nums">{time}</span> {who}
                </p>
              </div>
              <p
                className={cn(
                  "flex items-center gap-2 text-right font-bold max-sm:max-w-24 max-sm:flex-col max-sm:gap-1 max-sm:text-center max-sm:text-sm",
                  granted ? "text-granted" : "text-denied",
                )}
              >
                {outcome}
                <Icon className="size-7 shrink-0 max-sm:order-first" strokeWidth={2.25} />
              </p>
            </li>
          );
        })}
      </ul>
    </figure>
  );
}
