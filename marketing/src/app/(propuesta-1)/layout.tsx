import { SiteShell } from "@/components/layout/SiteShell";

/** First proposal of the home page, and the legal pages both proposals share. */
export default function FirstProposalLayout({ children }: { children: React.ReactNode }) {
  return <SiteShell>{children}</SiteShell>;
}
