// Guards the launch switch against an accidental early flip: this branch must ship
// with secretarIA still behind the gate. The TASK-115 launch-flip commit is the
// only one allowed to change these expectations.

import { describe, expect, it } from "vitest";
import { isPurchaseGated, PRODUCT_LAUNCHED } from "../(site)/_lib/launch";

describe("launch gate", () => {
  it("secretarIA stays behind the gate until the TASK-115 launch-flip commit", () => {
    expect(PRODUCT_LAUNCHED).toBe(false);
    for (const id of ["secretaria_basico", "secretaria_anual", "complete_clinic_combo"]) {
      expect(isPurchaseGated([id]), id).toBe(true);
    }
    expect(isPurchaseGated(["precheck_basic"])).toBe(false);
  });
});
