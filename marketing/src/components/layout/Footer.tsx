import Link from "next/link";
import { Container } from "@/components/ui/Container";
import { ANCHORS, CLIENT_LOGIN_URL, ROUTES, sectionHref, SITE } from "@/config/site";
import { CTA, FOOTER } from "@/content/home";

const LINK = "underline-offset-4 hover:underline";

/** Contact details and client login appear only once they are configured. */
export function Footer() {
  return (
    <footer className="bg-ink py-12 text-white">
      <Container className="flex flex-wrap justify-between gap-x-16 gap-y-8">
        <div>
          <p className="text-2xl font-bold">{SITE.name}</p>
          <ul className="mt-3 space-y-1.5">
            {SITE.email && (
              <li>
                <a href={`mailto:${SITE.email}`} className={LINK}>
                  {SITE.email}
                </a>
              </li>
            )}
            {SITE.phone && (
              <li>
                <a href={`tel:${SITE.phone.replace(/\s/g, "")}`} className={LINK}>
                  {SITE.phone}
                </a>
              </li>
            )}
            <li>
              <a href={sectionHref(ANCHORS.contact)} className={LINK}>
                {CTA.contact}
              </a>
            </li>
            {CLIENT_LOGIN_URL && (
              <li>
                <a href={CLIENT_LOGIN_URL} className={LINK}>
                  {FOOTER.clientLogin}
                </a>
              </li>
            )}
          </ul>
        </div>
        <nav aria-label={FOOTER.label}>
          <ul className="space-y-1.5">
            <li>
              <Link href={ROUTES.legalNotice} className={LINK}>
                {FOOTER.legalNotice}
              </Link>
            </li>
            <li>
              <Link href={ROUTES.privacy} className={LINK}>
                {FOOTER.privacy}
              </Link>
            </li>
            <li>
              <Link href={ROUTES.cookies} className={LINK}>
                {FOOTER.cookies}
              </Link>
            </li>
          </ul>
        </nav>
      </Container>
    </footer>
  );
}
