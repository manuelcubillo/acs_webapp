import { Container } from "@/components/ui/Container";
import { HERO } from "@/content/home";
import { Actions } from "@/components/ui/Actions";
import { HeroStage } from "./HeroStage";

/**
 * Cover: the headline across the whole width and, under it, the pool in 3D.
 * The scene runs over the next section, as if it stood on top of the page.
 */
export function Hero() {
  return (
    <section className="relative z-10 overflow-x-clip bg-aqua pt-28 lg:pt-32">
      <Container className="relative">
        <p className="text-lg font-semibold">{HERO.kicker}</p>
        <h1 className="mt-3 text-[clamp(2.75rem,6.5vw,5.75rem)] leading-[0.95]">{HERO.title}</h1>
        <div className="lg:grid lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)]">
          <div className="relative z-10 mt-6 lg:mt-14">
            <p className="max-w-[30rem] text-xl leading-snug font-medium lg:text-[1.375rem]">{HERO.lead}</p>
            <Actions className="mt-7" />
          </div>
          <HeroStage />
        </div>
      </Container>
    </section>
  );
}
