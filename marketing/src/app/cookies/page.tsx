import type { Metadata } from "next";
import { LegalPage } from "@/components/layout/LegalPage";
import { COOKIES } from "@/content/legal";

export const metadata: Metadata = { title: COOKIES.title };

export default function Page() {
  return <LegalPage document={COOKIES} />;
}
