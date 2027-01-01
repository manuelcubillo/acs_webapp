/**
 * Holder return-origin tests
 *
 * Pure unit tests — no DB, no DOM.
 *
 * The loop this closes: a list builds `holderDetailHref`, the detail page reads
 * it back with `resolveHolderOrigin`, and the edit page carries `forwardQuery`
 * one step further. All three have to agree on the param names, so they are
 * exercised together rather than against hardcoded strings.
 */

import { describe, it, expect } from "vitest";
import { holderDetailHref, resolveHolderOrigin } from "../return-origin";

const TYPE_A = "11111111-1111-4111-8111-111111111111";

/** Read the origin params back out of a href the same way a page would. */
function originParamsOf(href: string) {
  const query = new URLSearchParams(href.slice(href.indexOf("?") + 1));
  return {
    from: query.get("from") ?? undefined,
    cq: query.get("cq") ?? undefined,
    hq: query.get("hq") ?? undefined,
  };
}

describe("holderDetailHref", () => {
  it("addresses the holder by code, never by id", () => {
    expect(holderDetailHref("444089", "holders", "")).toBe("/holders/444089?from=holders");
  });

  it("encodes a code with URL-significant characters", () => {
    expect(holderDetailHref("A/B 1", "holders", "")).toBe("/holders/A%2FB%201?from=holders");
  });

  it("carries the list query under the key its origin reads", () => {
    expect(originParamsOf(holderDetailHref("A1", "holders", "?q=A1"))).toEqual({
      from: "holders",
      cq: "?q=A1",
      hq: undefined,
    });
    expect(originParamsOf(holderDetailHref("A1", "history", "?code=A1"))).toEqual({
      from: "history",
      cq: undefined,
      hq: "?code=A1",
    });
  });
});

describe("resolveHolderOrigin", () => {
  it("returns to the exact list a row came from", () => {
    const href = holderDetailHref("A1", "holders", `?ct=${TYPE_A}&status=active&page=2`);
    const resolved = resolveHolderOrigin(originParamsOf(href));
    expect(resolved.origin).toBe("holders");
    expect(resolved.backHref).toBe(`/holders?ct=${TYPE_A}&status=active&page=2`);
  });

  it("returns to the exact history view a row came from", () => {
    const href = holderDetailHref("A1", "history", "?code=A1&scans=0");
    const resolved = resolveHolderOrigin(originParamsOf(href));
    expect(resolved.origin).toBe("history");
    expect(resolved.backHref).toBe("/history?code=A1&scans=0");
  });

  it("falls back to the dashboard for a holder opened directly", () => {
    expect(resolveHolderOrigin({})).toEqual({
      origin: "dashboard",
      backHref: "/dashboard",
      forwardQuery: "",
      holderListQuery: "",
    });
  });

  it("falls back to the dashboard for an unknown origin", () => {
    expect(resolveHolderOrigin({ from: "elsewhere", cq: "?q=A1" }).backHref).toBe(
      "/dashboard",
    );
  });

  it("sends the trash origin back to the trash, which has no view state", () => {
    const resolved = resolveHolderOrigin({ from: "archived" });
    expect(resolved.backHref).toBe("/archived");
    expect(resolved.holderListQuery).toBe("");
  });

  it("survives an edit page in the middle: forwardQuery resolves identically", () => {
    const first = resolveHolderOrigin(
      originParamsOf(holderDetailHref("A1", "holders", "?q=A1&view=profile")),
    );
    // What the edit page appends to the detail href, parsed back as if the
    // operator had cancelled out of the editor.
    const second = resolveHolderOrigin(
      originParamsOf(`/holders/A1${first.forwardQuery}`),
    );
    expect(second).toEqual(first);
  });

  it("does not carry a query the origin cannot use", () => {
    // An `hq` arriving with `from=holders` belongs to no back link here.
    const resolved = resolveHolderOrigin({ from: "holders", cq: "?q=A1", hq: "?code=X" });
    expect(resolved.backHref).toBe("/holders?q=A1");
    expect(resolved.forwardQuery).toBe(`?from=holders&cq=${encodeURIComponent("?q=A1")}`);
  });

  it("re-validates the blob, so a foreign one cannot reach the href", () => {
    expect(
      resolveHolderOrigin({ from: "holders", cq: "https://evil.example/steal" }).backHref,
    ).toBe("/holders");
    expect(
      resolveHolderOrigin({ from: "holders", cq: "?q=A1&redirect=/admin" }).backHref,
    ).toBe("/holders?q=A1");
  });

  it("exposes the list query alone, for a redirect that is not a back link", () => {
    // Archiving from the edit page lands on the list rather than returning.
    expect(resolveHolderOrigin({ from: "holders", cq: "?status=active" }).holderListQuery)
      .toBe("?status=active");
  });
});
