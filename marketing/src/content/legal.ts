/**
 * DRAFTS of the legal pages, pending review by a lawyer. Details that are not
 * known yet come out as «[Pendiente: ...]».
 */
import { SITE } from "@/config/site";

export interface LegalSection {
  title: string;
  paragraphs: string[];
}

export interface LegalDocument {
  title: string;
  sections: LegalSection[];
}

/** Shows a detail, or marks it as missing. */
const orPending = (value: string | null | undefined, label: string) =>
  value ?? `[Pendiente: ${label}]`;

const owner = orPending(SITE.owner?.name, "nombre del titular");
const taxId = orPending(SITE.owner?.taxId, "NIF");
const address = orPending(SITE.owner?.address, "domicilio");
const email = orPending(SITE.email, "correo de contacto");

export const DRAFT_NOTICE =
  "Borrador. Falta completar los datos del titular y que lo revise un abogado.";

export const LEGAL_NOTICE: LegalDocument = {
  title: "Aviso legal",
  sections: [
    {
      title: "Titular de la web",
      paragraphs: [
        `Titular: ${owner}. NIF: ${taxId}. Domicilio: ${address}. Correo: ${email}.`,
      ],
    },
    {
      title: "Uso de la web",
      paragraphs: [
        `Esta web informa sobre ${SITE.name}, un servicio de control de acceso para comunidades de vecinos, y permite solicitar una demostración o ponerse en contacto.`,
        "Las ilustraciones son orientativas, y los nombres y datos que aparecen en ellas son inventados.",
      ],
    },
    {
      title: "Propiedad intelectual",
      paragraphs: [
        "Los textos, el diseño y las imágenes pertenecen al titular o se usan con permiso. No se pueden reproducir con fines comerciales sin autorización.",
      ],
    },
    {
      title: "Ley aplicable",
      paragraphs: ["Este aviso se rige por la ley española."],
    },
  ],
};

export const PRIVACY: LegalDocument = {
  title: "Política de privacidad",
  sections: [
    {
      title: "Quién trata sus datos",
      paragraphs: [
        `El responsable es ${owner}, con NIF ${taxId} y domicilio en ${address}. Puede escribirle a ${email}.`,
      ],
    },
    {
      title: "Qué datos y para qué",
      paragraphs: [
        "Al solicitar una demo o escribirnos recogemos su nombre, su correo y su mensaje. En la demo, también la comunidad o el despacho y, si quiere indicarlos, el teléfono y el número de viviendas.",
        "Los usamos solo para responderle y preparar la demostración. No le enviaremos publicidad.",
      ],
    },
    {
      title: "Base legal",
      paragraphs: [
        "Aplicar, a petición suya, medidas previas a un contrato, y nuestro interés legítimo en contestar las consultas que recibimos.",
      ],
    },
    {
      title: "Cuánto tiempo los guardamos",
      paragraphs: [
        "Hasta 12 meses desde el último contacto, si no llega a ser cliente.",
      ],
    },
    {
      title: "Quién más interviene",
      paragraphs: [
        "Los mensajes se envían con Resend y la web se aloja en Vercel, dos empresas de Estados Unidos que tratan los datos por encargo nuestro, con las garantías que exige el Reglamento General de Protección de Datos para las transferencias internacionales. No cedemos sus datos a nadie más, salvo obligación legal.",
      ],
    },
    {
      title: "Sus derechos",
      paragraphs: [
        `Puede pedir el acceso, la rectificación, la supresión, la limitación o la portabilidad de sus datos, y oponerse a su uso, escribiendo a ${email}.`,
        "Si no queda conforme, puede reclamar ante la Agencia Española de Protección de Datos (www.aepd.es).",
      ],
    },
    {
      title: "Datos de los vecinos",
      paragraphs: [
        "Esta política trata de quien visita esta web. Los datos de los vecinos que se guardan en la aplicación se rigen por el contrato con cada comunidad.",
      ],
    },
  ],
};

export const COOKIES: LegalDocument = {
  title: "Política de cookies",
  sections: [
    {
      title: "Esta web no usa cookies",
      paragraphs: [
        "No instalamos cookies propias ni de terceros y no medimos sus visitas, por eso no le pedimos consentimiento.",
        "Si esto cambia, actualizaremos esta página y le pediremos permiso antes de instalar las que no sean necesarias.",
      ],
    },
  ],
};
