import { describe, expect, it } from "vitest";
import { buildLeadEmail } from "./email";
import { createRateLimiter } from "./rate-limit";
import { leadSchema } from "./schema";

const demo = {
  kind: "demo",
  name: "Lucía Romero",
  email: "lucia@example.com",
  community: "Residencial Los Pinos",
  phone: "",
  homes: "",
  message: "",
};
const contact = {
  kind: "contact",
  name: "Lucía Romero",
  email: "lucia@example.com",
  message: "¿Sirve para la pista?",
};

describe("leadSchema", () => {
  it("accepts a demo request without the optional fields", () => {
    expect(leadSchema.safeParse(demo).success).toBe(true);
  });

  it("requires a message only when contacting", () => {
    expect(leadSchema.safeParse(contact).success).toBe(true);
    expect(leadSchema.safeParse({ ...contact, message: " " }).success).toBe(false);
  });

  it.each([
    ["email", "lucia@"],
    ["community", " "],
    ["phone", "llámeme"],
    ["homes", "0"],
    ["homes", "10001"],
    ["name", "Lucía\r\nBcc: otra@example.com"],
  ])("rejects %s = %j", (field, value) => {
    const result = leadSchema.safeParse({ ...demo, [field]: value });
    expect(result.error?.issues[0].path).toEqual([field]);
  });

  it("rejects an unknown kind", () => {
    expect(leadSchema.safeParse({ ...demo, kind: "other" }).success).toBe(false);
  });
});

describe("buildLeadEmail", () => {
  it("uses a different subject for each form and replies to the visitor", () => {
    const demoEmail = buildLeadEmail(leadSchema.parse(demo));
    const contactEmail = buildLeadEmail(leadSchema.parse(contact));
    expect(demoEmail.subject).toContain("Solicitud de demo: Residencial Los Pinos");
    expect(contactEmail.subject).toContain("Mensaje de contacto: Lucía Romero");
    expect(demoEmail.replyTo).toBe("lucia@example.com");
  });

  it("leaves out the optional fields that were not filled in", () => {
    expect(buildLeadEmail(leadSchema.parse(demo)).text).not.toContain("Teléfono");
  });
});

describe("createRateLimiter", () => {
  it("blocks after the limit, per key, and recovers when the window ends", () => {
    const limiter = createRateLimiter(2, 1000);
    expect([limiter.allow("a", 0), limiter.allow("a", 10), limiter.allow("a", 20)]).toEqual([
      true,
      true,
      false,
    ]);
    expect(limiter.allow("b", 20)).toBe(true);
    expect(limiter.allow("a", 1001)).toBe(true);
  });
});
