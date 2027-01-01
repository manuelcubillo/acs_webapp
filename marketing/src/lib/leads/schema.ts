import { z } from "zod";
import { FORM } from "@/content/home";

/** The two requests the site accepts. */
export const LEAD_KINDS = ["demo", "contact"] as const;
export type LeadKind = (typeof LEAD_KINDS)[number];

const { errors } = FORM;

/**
 * Single-line text. Line breaks are refused because name and community end up
 * in the subject of an email.
 */
const line = (message: string, max = 120) =>
  z
    .string()
    .trim()
    .min(1, message)
    .max(max, message)
    .regex(/^[^\r\n]*$/, message);

/** Fields shared by both forms. */
const base = {
  name: line(errors.name),
  email: z.string().trim().max(254, errors.email).pipe(z.email(errors.email)),
};

export const contactSchema = z.object({
  kind: z.literal("contact"),
  ...base,
  message: z.string().trim().min(1, errors.message).max(2000, errors.message),
});

export const demoSchema = z.object({
  kind: z.literal("demo"),
  ...base,
  community: line(errors.community, 160),
  phone: z
    .string()
    .trim()
    .regex(/^(\+?[\d\s().-]{9,20})?$/, errors.phone),
  homes: z
    .string()
    .trim()
    .regex(/^([1-9]\d{0,3}|10000)?$/, errors.homes),
  message: z.string().trim().max(2000, errors.message),
});

export const leadSchema = z.discriminatedUnion("kind", [
  contactSchema,
  demoSchema,
]);

export type Lead = z.infer<typeof leadSchema>;

/** Names of the visible inputs, used to echo values and place errors. */
export const LEAD_FIELDS = [
  "name",
  "email",
  "community",
  "phone",
  "homes",
  "message",
] as const;
export type LeadField = (typeof LEAD_FIELDS)[number];
