import type { Metadata, Viewport } from "next";
import { Footer } from "@/components/layout/Footer";
import { Header } from "@/components/layout/Header";
import { gabarito, onest } from "@/config/fonts";
import { isReadyToPublish, SITE, SITE_URL } from "@/config/site";
import { META } from "@/content/home";
import { cn } from "@/lib/cn";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL ?? "http://localhost:3100"),
  title: { default: `${META.title} | ${SITE.name}`, template: `%s | ${SITE.name}` },
  description: META.description,
  openGraph: {
    type: "website",
    locale: "es_ES",
    siteName: SITE.name,
    title: META.title,
    description: META.description,
  },
  twitter: { card: "summary_large_image" },
  // Keep drafts out of search results until the site is complete.
  robots: isReadyToPublish ? undefined : { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: "#12c4f2" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" className={cn(gabarito.variable, onest.variable)} data-scroll-behavior="smooth">
      <body className="font-sans">
        <Header />
        <main id="contenido">{children}</main>
        <Footer />
      </body>
    </html>
  );
}
