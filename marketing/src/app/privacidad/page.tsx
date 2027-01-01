import type { Metadata } from "next";
import { LegalPage } from "@/components/layout/LegalPage";
import { PRIVACY } from "@/content/legal";

export const metadata: Metadata = { title: PRIVACY.title };

export default function Page() {
  return <LegalPage document={PRIVACY} />;
}
