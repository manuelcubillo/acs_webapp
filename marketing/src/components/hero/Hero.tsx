import { ButtonLink } from "@/components/ui/ButtonLink";
import { ANCHORS } from "@/config/site";
import { CTA, HERO } from "@/content/home";
import { Bathers } from "./Bathers";
import { HeroScene } from "./HeroScene";

/** Cover: the headline floats on the water, the entrance is on the deck. */
export function Hero() {
  return (
    <section className="relative isolate overflow-hidden bg-water text-white">
      <WaterSurface />
      <Bathers />
      <div className="relative grid lg:min-h-[46rem] lg:grid-cols-[minmax(0,1.12fr)_minmax(0,1fr)]">
        <div className="flex flex-col justify-center px-5 pt-9 pb-10 sm:px-8 lg:pt-16 lg:pr-14 lg:pb-28 lg:pl-[max(2rem,calc((100vw-80rem)/2+2rem))]">
          <p className="text-base font-medium sm:text-lg">{HERO.kicker}</p>
          <h1 className="mt-4 text-[clamp(2.25rem,4.3vw,4rem)] leading-[1.06]">{HERO.title}</h1>
          <p className="mt-5 max-w-[34rem] text-lg sm:text-xl leading-relaxed">{HERO.lead}</p>
          <div className="mt-7 flex flex-wrap gap-3">
            <ButtonLink href={`#${ANCHORS.demo}`}>{CTA.demo}</ButtonLink>
            <ButtonLink href={`#${ANCHORS.contact}`} variant="onWater">
              {CTA.contact}
            </ButtonLink>
          </div>
        </div>
        <HeroScene />
      </div>
    </section>
  );
}

/** Two light nets sliding over each other, which is what makes water shimmer. */
function WaterSurface() {
  return (
    <div aria-hidden="true" className="absolute inset-0 -z-10">
      <div className="water-net absolute inset-0 animate-water opacity-[0.09]" />
      <div className="water-net absolute inset-0 animate-water-slow opacity-[0.06]" />
    </div>
  );
}
