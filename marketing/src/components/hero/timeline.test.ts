import { describe, expect, it } from "vitest";
import { advance, getFrame, SCENE_STEPS, STILL_POSITION } from "./timeline";

describe("hero timeline", () => {
  it("counts the resident who enters and never the guest who is denied", () => {
    const counts = SCENE_STEPS.map((_, step) => getFrame({ step, loop: 0 }).insideCount);
    expect(counts).toEqual([46, 46, 46, 47, 47, 47, 47, 47]);
  });

  it("starts the next loop with the count the previous one ended with", () => {
    const last = { step: SCENE_STEPS.length - 1, loop: 0 };
    expect(getFrame(advance(last)).insideCount).toBe(getFrame(last).insideCount);
  });

  it("shows a granted access in the still frame", () => {
    expect(getFrame(STILL_POSITION).result).toBe("granted");
  });
});
