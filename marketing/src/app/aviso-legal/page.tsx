import type { Metadata } from "next";
import { LegalPage } from "@/components/layout/LegalPage";
import { LEGAL_NOTICE } from "@/content/legal";

export const metadata: Metadata = { title: LEGAL_NOTICE.title };

export default function Page() {
  return <LegalPage document={LEGAL_NOTICE} />;
}
