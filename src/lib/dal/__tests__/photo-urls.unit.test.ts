import { describe, expect, it, vi } from "vitest";

// `photo-urls` is server-only; the marker module has no meaning outside Next.
vi.mock("server-only", () => ({}));

const { stripHolderPhotoKeys, stripHolderListPhotoKeys } = await import(
  "../photo-urls"
);
type HolderWithFields = Parameters<typeof stripHolderPhotoKeys>[0];

/** What a real key looks like: `<tenantId>/cards/<holderId>/<uuid>.<ext>`. */
const KEY = "11111111-1111-1111-1111-111111111111/cards/2222/abcd.webp";
const KEY_PATTERN = /[0-9a-f-]{4,}\/cards\//;

/** Overrides are loosely typed on purpose: a fixture may set `raw` partially. */
function holder(fields: Array<Record<string, unknown>>) {
  return {
    id: "holder-1",
    code: "A-1042",
    updatedAt: new Date(),
    fields: fields.map((f) => ({
      fieldDefinitionId: "fd-1",
      name: "foto",
      label: "Foto",
      fieldType: "photo",
      isRequired: false,
      isSystem: false,
      value: KEY,
      raw: { valueText: KEY, valueNumber: null },
      ...f,
    })),
  } as unknown as HolderWithFields;
}

describe("stripHolderPhotoKeys", () => {
  it("replaces a photo key with a presence flag", () => {
    const [photo] = stripHolderPhotoKeys(holder([{}])).fields;
    expect(photo.value).toBe(true);
  });

  it("redacts raw.valueText too — the key rides there a second time", () => {
    const [photo] = stripHolderPhotoKeys(holder([{}])).fields;
    expect(photo.raw.valueText).toBeNull();
  });

  it("reports false for a photo field holding no object", () => {
    const [photo] = stripHolderPhotoKeys(
      holder([{ value: null, raw: { valueText: null } }]),
    ).fields;
    expect(photo.value).toBe(false);
  });

  it("leaves non-photo fields untouched", () => {
    const [text] = stripHolderPhotoKeys(
      holder([{ fieldType: "text", value: "Ana", raw: { valueText: "Ana" } }]),
    ).fields;
    expect(text.value).toBe("Ana");
    expect(text.raw.valueText).toBe("Ana");
  });

  it("leaves no object key anywhere in the serialised payload", () => {
    // The guarantee the ADRs actually make, asserted the way a leak would show
    // up: over the whole JSON the client receives, not field by field.
    const before = JSON.stringify(holder([{}]));
    const after = JSON.stringify(stripHolderPhotoKeys(holder([{}])));
    expect(before).toMatch(KEY_PATTERN);
    expect(after).not.toMatch(KEY_PATTERN);
  });

  it("redacts every photo field on a multi-photo holder", () => {
    const stripped = stripHolderPhotoKeys(
      holder([
        { fieldDefinitionId: "fd-1" },
        { fieldDefinitionId: "fd-2" },
        {
          fieldDefinitionId: "fd-3",
          fieldType: "text",
          value: "Ana",
          raw: { valueText: "Ana" },
        },
      ]),
    );
    expect(JSON.stringify(stripped)).not.toMatch(KEY_PATTERN);
  });
});

describe("stripHolderListPhotoKeys", () => {
  it("applies the same redaction across a list", () => {
    const stripped = stripHolderListPhotoKeys([holder([{}]), holder([{}])]);
    expect(JSON.stringify(stripped)).not.toMatch(KEY_PATTERN);
    expect(stripped.every((c) => c.fields[0].value === true)).toBe(true);
  });
});
