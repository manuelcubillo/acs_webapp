import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { Footer } from "@/components/layout/Footer";
import { Header } from "@/components/layout/Header";
import { isReadyToPublish, SITE, SITE_URL } from "@/config/site";
import { META } from "@/content/home";
import "./globals.css";

/** Self-hosted: no request to Google and no visitor address shared with it. */
const archivo = localFont({
  src: "../assets/fonts/archivo-latin.woff2",
  variable: "--font-archivo",
  weight: "100 900",
  declarations: [{ prop: "font-stretch", value: "62% 125%" }],
  display: "swap",
});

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

export const viewport: Viewport = { themeColor: "#ffffff" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" className={archivo.variable} data-scroll-behavior="smooth">
      <body className="font-sans">
        <Header />
        <main id="contenido">{children}</main>
        <Footer />
      </body>
    </html>
  );
}
