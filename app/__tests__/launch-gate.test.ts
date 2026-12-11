// Guards the launch switch: on the TASK-115 launch-flip branch secretarIA sales are
// open. The funnel branch keeps the opposite expectation (gate closed), and this
// branch is merged to main only at Plan 5 Step 5.

import { describe, expect, it } from "vitest";
import { isPurchaseGated, PRODUCT_LAUNCHED } from "../(site)/_lib/launch";

describe("launch gate", () => {
  it("secretarIA sales are open: the gate lets every offer through", () => {
    expect(PRODUCT_LAUNCHED).toBe(true);
    for (const id of [
      "precheck_start",
      "precheck_basic",
      "precheck_advanced",
      "secretaria_basico",
      "secretaria_anual",
      "complete_clinic_combo",
    ]) {
      expect(isPurchaseGated([id]), id).toBe(false);
    }
  });
});
