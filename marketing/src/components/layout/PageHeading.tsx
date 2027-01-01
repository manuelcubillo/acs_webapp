import { Container } from "@/components/ui/Container";

/** Coloured band with the title of a page that is not the home page. */
export function PageHeading({ children }: { children: React.ReactNode }) {
  return (
    <div className="bg-aqua pt-36 pb-12 lg:pt-44 lg:pb-16">
      <Container>
        <h1 className="text-[clamp(2.5rem,5.4vw,4.75rem)] leading-[0.98]">{children}</h1>
      </Container>
    </div>
  );
}
