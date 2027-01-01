import type { Metadata } from "next";
import { ROUTES } from "@/config/site";
import { ContactSection } from "@/components/contact/ContactSection";
import { ControlSection } from "@/components/sections/ControlSection";
import { DailySection } from "@/components/sections/DailySection";
import { FaqSection } from "@/components/sections/FaqSection";
import { Hero } from "@/components/hero/Hero";
import { PoolSection } from "@/components/sections/PoolSection";
import { SecuritySection } from "@/components/sections/SecuritySection";
import { StepsSection } from "@/components/sections/StepsSection";
import { SupportSection } from "@/components/sections/SupportSection";

export const metadata: Metadata = { alternates: { canonical: ROUTES.home } };

/** Home page, in the order agreed in the content document. */
export default function HomePage() {
  return (
    <>
      <Hero />
      <PoolSection />
      <StepsSection />
      <DailySection />
      <ControlSection />
      <SupportSection />
      <SecuritySection />
      <FaqSection />
      <ContactSection />
    </>
  );
}
