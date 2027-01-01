import { SITE } from "@/config/site";
import type { Lead } from "./schema";

export interface LeadEmail {
  subject: string;
  text: string;
  replyTo: string;
}

/**
 * Builds the internal notification for a lead. Plain text on purpose: what the
 * visitor typed is never interpreted as HTML.
 */
export function buildLeadEmail(lead: Lead): LeadEmail {
  const subject =
    lead.kind === "demo"
      ? `[${SITE.name}] Solicitud de demo: ${lead.community}`
      : `[${SITE.name}] Mensaje de contacto: ${lead.name}`;

  const rows: [label: string, value: string][] = [
    ["Nombre", lead.name],
    ["Correo", lead.email],
  ];
  if (lead.kind === "demo") {
    rows.push(
      ["Comunidad o despacho", lead.community],
      ["Teléfono", lead.phone],
      ["Viviendas", lead.homes],
    );
  }

  const details = rows
    .filter(([, value]) => value !== "")
    .map(([label, value]) => `${label}: ${value}`)
    .join("\n");

  return {
    subject,
    text: lead.message ? `${details}\n\n${lead.message}` : details,
    replyTo: lead.email,
  };
}
