import type { Metadata } from "next";
import { ContactSection } from "@/components/contact/ContactSection";
import { Hero } from "@/components/hero/Hero";
import { FaqSection } from "@/components/sections/FaqSection";
import { FeaturesSection } from "@/components/sections/FeaturesSection";
import { PoolSection } from "@/components/sections/PoolSection";
import { SecuritySection } from "@/components/sections/SecuritySection";
import { StepsSection } from "@/components/sections/StepsSection";
import { SupportSection } from "@/components/sections/SupportSection";
import { ROUTES } from "@/config/site";

export const metadata: Metadata = { alternates: { canonical: ROUTES.home } };

/** Home page, in the order agreed in the content document. */
export default function HomePage() {
  return (
    <>
      <Hero />
      <PoolSection />
      <StepsSection />
      <FeaturesSection />
      <SupportSection />
      <SecuritySection />
      <FaqSection />
      <ContactSection />
    </>
  );
}
