import { PassesIllustration } from "@/components/illustrations/PassesIllustration";
import { RegisterIllustration } from "@/components/illustrations/RegisterIllustration";
import { Container } from "@/components/ui/Container";
import { SectionTitle } from "@/components/ui/SectionTitle";
import { ANCHORS } from "@/config/site";
import { FEATURES } from "@/content/home";
import { cn } from "@/lib/cn";

/** Everything the brochure lists, in its two blocks. */
export function FeaturesSection() {
  return (
    <div id={ANCHORS.features}>
      <FeatureGroup group={FEATURES.daily} tone="light" illustration={<PassesIllustration />} />
      <FeatureGroup group={FEATURES.control} tone="dark" illustration={<RegisterIllustration />} />
    </div>
  );
}

interface FeatureGroupProps {
  group: (typeof FEATURES)[keyof typeof FEATURES];
  tone: "light" | "dark";
  illustration: React.ReactNode;
}

function FeatureGroup({ group, tone, illustration }: FeatureGroupProps) {
  const isDark = tone === "dark";

  return (
    <section
      className={cn(isDark ? "bg-ink py-20 text-white lg:py-28" : "pb-20 lg:pb-28")}
    >
      <Container className="grid gap-12 lg:grid-cols-[minmax(0,6fr)_minmax(0,7fr)] lg:gap-16">
        <div>
          <SectionTitle>{group.title}</SectionTitle>
          <div className="mt-10 lg:sticky lg:top-28">{illustration}</div>
        </div>
        <dl className={cn("divide-y", isDark ? "divide-ink-soft" : "divide-tile-line")}>
          {group.items.map(({ title, text }) => (
            <div key={title} className="py-5 first:pt-0 last:pb-0 lg:first:pt-2">
              <dt className="text-xl font-bold">{title}</dt>
              <dd className={cn("mt-1 max-w-[38rem]", isDark ? "text-tile-line" : "text-ink-soft")}>
                {text}
              </dd>
            </div>
          ))}
        </dl>
      </Container>
    </section>
  );
}
