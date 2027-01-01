import Image from "next/image";
import { Container } from "@/components/ui/Container";
import { SUPPORT } from "@/content/home";
import lifebuoy from "../images/salvavidas.webp";
import { Actions } from "./Actions";
import { Title } from "./Title";

/** Set-up and support, with the two actions repeated after the features. */
export function SupportSection() {
  return (
    <section className="overflow-hidden bg-sun">
      <Container className="grid items-center gap-x-16 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <div className="py-20 lg:py-28">
          <Title>{SUPPORT.title}</Title>
          <p className="mt-7 max-w-[36rem] text-xl leading-relaxed font-medium">{SUPPORT.text}</p>
          <Actions className="mt-9" />
        </div>
        {/* Cut by the edge of the section, like a ring hanging by the pool. */}
        <Image
          src={lifebuoy}
          alt=""
          sizes="(min-width: 64rem) 38rem, 80vw"
          className="h-auto max-lg:mx-auto max-lg:-mb-36 max-lg:w-72 lg:w-[34rem] lg:max-w-none"
        />
      </Container>
    </section>
  );
}
