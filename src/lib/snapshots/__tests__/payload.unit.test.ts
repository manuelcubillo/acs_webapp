/**
 * Holder snapshot payload shape and canonical hash.
 *
 * Pure module, so these are the real contract — no DB, no clock. The hash is
 * what deduplicates snapshots, so every case here is really asking one
 * question: does this difference count as a different holder state?
 */

import { describe, it, expect } from "vitest";
import {
  buildHolderSnapshotPayload,
  buildHolderSnapshot,
  hashHolderSnapshotPayload,
  canonicalPayloadJson,
  HOLDER_SNAPSHOT_PAYLOAD_VERSION,
  type HolderSnapshotFieldInput,
  type HolderSnapshotSource,
} from "../payload";

// UUID-ish ids chosen so that sorted order (a < b < c) differs from the order
// they are supplied in below — otherwise "input order does not matter" would
// pass without the sort doing anything.
const FD_A = "11111111-1111-1111-1111-111111111111";
const FD_B = "55555555-5555-5555-5555-555555555555";
const FD_C = "99999999-9999-9999-9999-999999999999";

function field(
  over: Partial<HolderSnapshotFieldInput> & { fieldDefinitionId: string },
): HolderSnapshotFieldInput {
  return {
    name: "nombre",
    label: "Nombre",
    type: "text",
    isSystem: false,
    value: "Ada",
    ...over,
  };
}

function source(over: Partial<HolderSnapshotSource> = {}): HolderSnapshotSource {
  return {
    code: "C001",
    cardTypeId: "ct-1",
    cardTypeName: "Residente",
    fields: [
      field({ fieldDefinitionId: FD_B, name: "saldo", label: "Saldo", type: "number", value: 3 }),
      field({ fieldDefinitionId: FD_A }),
      field({ fieldDefinitionId: FD_C, name: "dentro", label: "Dentro", type: "boolean", value: true }),
    ],
    ...over,
  };
}

describe("buildHolderSnapshotPayload", () => {
  it("stamps the schema version", () => {
    expect(buildHolderSnapshotPayload(source()).v).toBe(HOLDER_SNAPSHOT_PAYLOAD_VERSION);
  });

  it("sorts fields ascending by fieldDefinitionId", () => {
    const payload = buildHolderSnapshotPayload(source());
    expect(payload.fields.map((f) => f.fieldDefinitionId)).toEqual([FD_A, FD_B, FD_C]);
  });

  it("carries the holder identity and the holder type name", () => {
    const payload = buildHolderSnapshotPayload(source());
    expect(payload.code).toBe("C001");
    expect(payload.cardTypeId).toBe("ct-1");
    expect(payload.cardTypeName).toBe("Residente");
  });
});

describe("hashHolderSnapshotPayload", () => {
  it("is identical across two independent constructions of the same state", () => {
    const a = buildHolderSnapshotPayload(source());
    const b = buildHolderSnapshotPayload(source());
    expect(a).not.toBe(b); // genuinely two objects
    expect(hashHolderSnapshotPayload(a)).toBe(hashHolderSnapshotPayload(b));
  });

  it("is a 64-character lowercase hex sha256", () => {
    expect(hashHolderSnapshotPayload(buildHolderSnapshotPayload(source()))).toMatch(
      /^[0-9a-f]{64}$/,
    );
  });

  it("does not depend on the order the fields were supplied in", () => {
    const forwards = source();
    const backwards = source({ fields: [...forwards.fields].reverse() });

    expect(hashHolderSnapshotPayload(buildHolderSnapshotPayload(forwards))).toBe(
      hashHolderSnapshotPayload(buildHolderSnapshotPayload(backwards)),
    );
  });

  it("changes when one value changes", () => {
    const before = buildHolderSnapshotPayload(source());
    const after = buildHolderSnapshotPayload(
      source({
        fields: [
          field({ fieldDefinitionId: FD_B, name: "saldo", label: "Saldo", type: "number", value: 4 }),
          field({ fieldDefinitionId: FD_A }),
          field({ fieldDefinitionId: FD_C, name: "dentro", label: "Dentro", type: "boolean", value: true }),
        ],
      }),
    );

    expect(hashHolderSnapshotPayload(after)).not.toBe(hashHolderSnapshotPayload(before));
  });

  it("changes when only a field's label changes — labels are part of the frozen state", () => {
    const before = buildHolderSnapshotPayload(source());
    const renamed = buildHolderSnapshotPayload(
      source({
        fields: source().fields.map((f) =>
          f.fieldDefinitionId === FD_A ? { ...f, label: "Nombre completo" } : f,
        ),
      }),
    );

    expect(hashHolderSnapshotPayload(renamed)).not.toBe(hashHolderSnapshotPayload(before));
  });

  it("changes when only a field's internal name changes", () => {
    const before = buildHolderSnapshotPayload(source());
    const renamed = buildHolderSnapshotPayload(
      source({
        fields: source().fields.map((f) =>
          f.fieldDefinitionId === FD_A ? { ...f, name: "nombre_completo" } : f,
        ),
      }),
    );

    expect(hashHolderSnapshotPayload(renamed)).not.toBe(hashHolderSnapshotPayload(before));
  });

  it("changes when the holder type is renamed", () => {
    expect(
      hashHolderSnapshotPayload(buildHolderSnapshotPayload(source({ cardTypeName: "Invitado" }))),
    ).not.toBe(hashHolderSnapshotPayload(buildHolderSnapshotPayload(source())));
  });

  it("does not depend on the key order of the payload object it is given", () => {
    const payload = buildHolderSnapshotPayload(source());
    // Same data, keys shuffled — as a payload read back out of jsonb might be.
    const shuffled = {
      fields: payload.fields.map((f) => ({
        value: f.value,
        isSystem: f.isSystem,
        type: f.type,
        label: f.label,
        name: f.name,
        fieldDefinitionId: f.fieldDefinitionId,
      })),
      cardTypeName: payload.cardTypeName,
      cardTypeId: payload.cardTypeId,
      code: payload.code,
      v: payload.v,
    } as typeof payload;

    expect(hashHolderSnapshotPayload(shuffled)).toBe(hashHolderSnapshotPayload(payload));
  });
});

describe("absent vs empty", () => {
  it("a field present with null and a field absent produce the same payload", () => {
    const withNull = buildHolderSnapshotPayload(
      source({ fields: [field({ fieldDefinitionId: FD_A, value: null })] }),
    );
    const withUndefined = buildHolderSnapshotPayload(
      source({ fields: [field({ fieldDefinitionId: FD_A, value: undefined })] }),
    );

    expect(withNull).toEqual(withUndefined);
    expect(withNull.fields[0].value).toBeNull();
    expect(hashHolderSnapshotPayload(withNull)).toBe(hashHolderSnapshotPayload(withUndefined));
  });

  it("a null value and an empty string are different states", () => {
    const empty = buildHolderSnapshotPayload(
      source({ fields: [field({ fieldDefinitionId: FD_A, value: "" })] }),
    );
    const missing = buildHolderSnapshotPayload(
      source({ fields: [field({ fieldDefinitionId: FD_A, value: null })] }),
    );

    expect(hashHolderSnapshotPayload(empty)).not.toBe(hashHolderSnapshotPayload(missing));
  });
});

describe("value serialisation", () => {
  it("stores a photo's object key verbatim", () => {
    const key = "tenant-1/holders/holder-1/9f3a2b.webp";
    const payload = buildHolderSnapshotPayload(
      source({
        fields: [field({ fieldDefinitionId: FD_A, name: "foto", label: "Foto", type: "photo", value: key })],
      }),
    );

    expect(payload.fields[0].value).toBe(key);
    // Nothing resembling a URL or a signature may appear in a payload.
    expect(canonicalPayloadJson(payload)).not.toMatch(/https?:\/\//);
  });

  it("serialises a date as ISO 8601", () => {
    const payload = buildHolderSnapshotPayload(
      source({
        fields: [
          field({
            fieldDefinitionId: FD_A,
            name: "alta",
            label: "Alta",
            type: "date",
            value: new Date("2026-08-28T09:30:00.000Z"),
          }),
        ],
      }),
    );

    expect(payload.fields[0].value).toBe("2026-08-28T09:30:00.000Z");
  });

  it("hashes a Date and its ISO string identically", () => {
    const asDate = buildHolderSnapshotPayload(
      source({
        fields: [field({ fieldDefinitionId: FD_A, type: "date", value: new Date("2026-08-28T09:30:00.000Z") })],
      }),
    );
    const asString = buildHolderSnapshotPayload(
      source({
        fields: [field({ fieldDefinitionId: FD_A, type: "date", value: "2026-08-28T09:30:00.000Z" })],
      }),
    );

    expect(hashHolderSnapshotPayload(asDate)).toBe(hashHolderSnapshotPayload(asString));
  });

  it("keeps a non-finite number out of the payload rather than emitting invalid JSON", () => {
    const payload = buildHolderSnapshotPayload(
      source({ fields: [field({ fieldDefinitionId: FD_A, type: "number", value: Number.NaN })] }),
    );

    expect(payload.fields[0].value).toBeNull();
    expect(() => JSON.parse(canonicalPayloadJson(payload))).not.toThrow();
  });

  it("preserves boolean false rather than collapsing it to null", () => {
    const payload = buildHolderSnapshotPayload(
      source({ fields: [field({ fieldDefinitionId: FD_A, type: "boolean", value: false })] }),
    );

    expect(payload.fields[0].value).toBe(false);
    expect(hashHolderSnapshotPayload(payload)).not.toBe(
      hashHolderSnapshotPayload(
        buildHolderSnapshotPayload(
          source({ fields: [field({ fieldDefinitionId: FD_A, type: "boolean", value: null })] }),
        ),
      ),
    );
  });

  it("keeps system fields in the payload", () => {
    const payload = buildHolderSnapshotPayload(
      source({
        fields: [
          field({ fieldDefinitionId: FD_A, name: "__presence", label: "Presencia", type: "boolean", isSystem: true, value: true }),
        ],
      }),
    );

    expect(payload.fields).toHaveLength(1);
    expect(payload.fields[0].isSystem).toBe(true);
  });
});

describe("buildHolderSnapshot", () => {
  it("returns the payload alongside its own hash", () => {
    const { payload, contentHash } = buildHolderSnapshot(source());
    expect(contentHash).toBe(hashHolderSnapshotPayload(payload));
  });
});
