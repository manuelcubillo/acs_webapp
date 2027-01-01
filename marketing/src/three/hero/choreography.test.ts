import { describe, expect, it } from "vitest";
import { SCENE_STEPS } from "@/components/hero/timeline";
import { guestPose, residentPose, RING, type Pose } from "./choreography";

const distance = (a: Pose, b: Pose) =>
  Math.hypot(...a.position.map((value, axis) => value - b.position[axis]));

describe("3D cover choreography", () => {
  it.each([
    ["resident", residentPose],
    ["guest", guestPose],
  ])("moves the %s without jumps between phases while visible", (_, pose) => {
    for (let step = 1; step < SCENE_STEPS.length; step++) {
      const before = pose(SCENE_STEPS[step - 1].phase, 1);
      const after = pose(SCENE_STEPS[step].phase, 0);
      if (before.scale > 0 && after.scale > 0) expect(distance(before, after)).toBeLessThan(0.01);
    }
  });

  it("leaves the resident in the ring and never lets the guest past the gate", () => {
    residentPose("enter", 1).position.forEach((value, axis) => expect(value).toBeCloseTo(RING[axis]));
    const gate = guestPose("denied", 0).position[2];
    for (const { phase } of SCENE_STEPS) {
      for (const t of [0, 0.25, 0.5, 0.75, 1]) {
        expect(guestPose(phase, t).position[2]).toBeGreaterThanOrEqual(gate);
      }
    }
  });
});
