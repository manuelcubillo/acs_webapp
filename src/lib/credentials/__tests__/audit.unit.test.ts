import { describe, expect, it } from "vitest";
import { credentialEventDetail, credentialEventLabel } from "../audit";

describe("credential audit rows", () => {
  it("names each change", () => {
    expect(credentialEventLabel({ event: "added" })).toBe("Carnet añadido");
    expect(credentialEventLabel({ event: "blocked" })).toBe("Carnet bloqueado");
    expect(credentialEventLabel({ event: "reactivated" })).toBe("Carnet reactivado");
    expect(credentialEventLabel({ event: "replaced" })).toBe("Carnet sustituido");
  });

  it("does not invent a name for what it does not know", () => {
    for (const metadata of [null, {}, { event: "melted" }, { event: "toString" }, { event: 1 }]) {
      expect(credentialEventLabel(metadata)).toBeNull();
    }
  });

  it("says which card, and why", () => {
    expect(credentialEventDetail({ identifier: "0042" })).toBe("0042");
    expect(credentialEventDetail({ identifier: "0042", reason: "Perdido" })).toBe(
      "0042 · Perdido",
    );
    expect(
      credentialEventDetail({ identifier: "77", previousIdentifier: "0042", reason: "Robado" }),
    ).toBe("0042 → 77 · Robado");
    expect(credentialEventDetail(null)).toBeNull();
    expect(credentialEventDetail({ identifier: 42 })).toBeNull();
  });
});
