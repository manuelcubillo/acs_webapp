import type { Metadata } from "next";
import { ROUTES } from "@/config/site";
import { ContactSection } from "@/proposal2/components/ContactSection";
import { ControlSection } from "@/proposal2/components/ControlSection";
import { DailySection } from "@/proposal2/components/DailySection";
import { FaqSection } from "@/proposal2/components/FaqSection";
import { Hero } from "@/proposal2/components/Hero";
import { PoolSection } from "@/proposal2/components/PoolSection";
import { SecuritySection } from "@/proposal2/components/SecuritySection";
import { StepsSection } from "@/proposal2/components/StepsSection";
import { SupportSection } from "@/proposal2/components/SupportSection";

/** A draft to compare with the home page, never a second address for it. */
export const metadata: Metadata = {
  alternates: { canonical: ROUTES.home },
  robots: { index: false, follow: false },
};

/** Second design of the home page: same texts, same order. */
export default function SecondProposalPage() {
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
