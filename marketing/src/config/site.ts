/**
 * Identity of the site: the only file to edit when the commercial name, the
 * contact details or the legal owner are decided.
 *
 * Anything still unknown is `null`. The UI hides a missing contact detail, the
 * legal pages mark a missing owner detail, and `isReadyToPublish` keeps search
 * engines out until everything required is filled in.
 */
export interface LegalOwner {
  /** Full name or registered company name. */
  name: string;
  /** NIF / CIF. */
  taxId: string;
  /** Postal address. */
  address: string;
}

export const SITE = {
  /** Provisional commercial name. */
  name: "ACS",
  /** Public contact address, shown in the footer and the legal pages. */
  email: null as string | null,
  /** Public phone number, in the format it should be displayed. */
  phone: null as string | null,
  /** Owner details required by art. 10 LSSI. */
  owner: null as LegalOwner | null,
} as const;

/** Public URL without a trailing slash, or null while there is no domain. */
export const SITE_URL: string | null =
  process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/+$/, "") || null;

/** Login page of the SaaS application, or null when it is not configured. */
export const CLIENT_LOGIN_URL: string | null = process.env.NEXT_PUBLIC_APP_URL
  ? `${process.env.NEXT_PUBLIC_APP_URL.replace(/\/+$/, "")}/login`
  : null;

/** True once the domain, the contact address and the legal owner are known. */
export const isReadyToPublish = Boolean(SITE_URL && SITE.email && SITE.owner);

/** In-page anchors. The two contact anchors also select the form to show. */
export const ANCHORS = {
  pool: "piscina",
  steps: "como-funciona",
  features: "funciones",
  faq: "preguntas",
  demo: "demo",
  contact: "contacto",
} as const;

export const ROUTES = {
  home: "/",
  legalNotice: "/aviso-legal",
  privacy: "/privacidad",
  cookies: "/cookies",
} as const;

/** Second design of the home page, until one of the two is chosen. */
export const SECOND_PROPOSAL_ROUTE = "/propuesta-2";

/**
 * Address of a section, valid from any page. Use it in a plain `<a>`, not in
 * `next/link`: client-side navigation does not fire `hashchange`, which is how
 * the contact panel learns which form was asked for.
 */
export function sectionHref(anchor: (typeof ANCHORS)[keyof typeof ANCHORS]): string {
  return `${ROUTES.home}#${anchor}`;
}
